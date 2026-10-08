import { ReplitConnectors } from "@replit/connectors-sdk";
import { normalizeClientEmail, type TallySubmission } from "./tally-matching";

const TALLY_CHANNEL_ID = "C0C06GP7JSU";
const HISTORY_START = "2026-08-01T04:00:00.000Z";
const DIGEST_END = "2026-09-14T14:11:55.005Z";
const CACHE_TTL_MS = 5 * 60 * 1000;
const SUBMISSION_TEXT = "New submission for Modern Cents Consultation Booking";

type SlackMessage = {
  ts?: string;
  text?: string;
  blocks?: Array<{
    text?: {
      text?: string;
    };
  }>;
};

type SlackHistoryResponse = {
  ok?: boolean;
  error?: string;
  messages?: SlackMessage[];
  response_metadata?: { next_cursor?: string };
};

export type TallySlackAggregate = {
  weekStart: string;
  completedSubmissions: number;
  preferences: Record<string, number>;
  assignments: Record<string, number>;
};

export type TallySlackHistory = {
  weeks: TallySlackAggregate[];
  submissions: TallySubmission[];
  latestSubmissionAt: string;
  verifiedAt: string;
};

let cachedAggregate:
  | { expiresAt: number; refreshToken?: string; value: TallySlackHistory }
  | undefined;
let pendingAggregate: Promise<TallySlackHistory> | undefined;

export function addDays(day: string, count: number): string {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}

export function torontoDate(timestamp: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(timestamp));
}

function weekStart(timestamp: string): string {
  const day = torontoDate(timestamp);
  const date = new Date(`${day}T12:00:00Z`);
  return addDays(day, -((date.getUTCDay() + 6) % 7));
}

function normalizePlanner(value: string): string {
  const aliases: Record<string, string> = {
    "Andrea Thompson": "Andrea",
    "Jennifer Hughes": "Jennifer",
    "Shay Steacy": "Shay",
    "Vikki Brown": "Vikki",
  };

  return aliases[value] ?? value;
}

export function parseSubmissionFields(message: SlackMessage): Record<string, string> {
  const fields: Record<string, string> = {};

  for (const block of message.blocks ?? []) {
    const text = block.text?.text;
    if (!text) continue;

    const match = text.match(/^\*([^*]+)\*\n([\s\S]*)$/);
    if (match) {
      fields[match[1].trim()] = match[2].trim();
    }
  }

  return fields;
}

function increment(counts: Record<string, number>, key: string): void {
  counts[key] = (counts[key] ?? 0) + 1;
}

async function fetchTallyAggregate(): Promise<TallySlackHistory> {
  const connectors = new ReplitConnectors();
  const messages: SlackMessage[] = [];
  let cursor = "";
  let pages = 0;
  do {
    const query = new URLSearchParams({
      channel: TALLY_CHANNEL_ID,
      oldest: String(Math.floor(Date.parse(HISTORY_START) / 1000)),
      limit: "200",
    });
    if (cursor) query.set("cursor", cursor);
    const response = await connectors.proxy(
      "slack", `/conversations.history?${query}`, { method: "GET" },
    );
    const body = (await response.json()) as SlackHistoryResponse;
    if (!response.ok || !body.ok || !Array.isArray(body.messages)) {
      throw new Error(`Slack history request failed (${response.status}): ${body.error ?? "invalid_response"}`);
    }
    messages.push(...body.messages);
    cursor = body.response_metadata?.next_cursor?.trim() ?? "";
    if (++pages >= 20 && cursor) {
      throw new Error("Slack history exceeded the safe page limit; refusing incomplete counts");
    }
  } while (cursor);

  const submissions = [...new Map(messages.filter(
    (message) => message.text === SUBMISSION_TEXT && Number(message.ts) > 0,
  ).map(message => [message.ts, message])).values()];

  if (submissions.length === 0) {
    throw new Error("No Tally submissions were returned for the reporting window");
  }

  const weeks = new Map<string, TallySlackAggregate>();
  const identities: TallySubmission[] = [];
  let latestSubmissionAt = "";
  for (const message of submissions) {
    const timestamp = new Date(Number(message.ts) * 1000).toISOString();
    if (timestamp > latestSubmissionAt) latestSubmissionAt = timestamp;
    // The supplied digest included Monday morning through its generation time.
    const key = timestamp >= "2026-09-07T04:00:00.000Z" && timestamp <= DIGEST_END
      ? "2026-09-07"
      : weekStart(timestamp);
    let aggregate = weeks.get(key);
    if (!aggregate) {
      aggregate = { weekStart: key, completedSubmissions: 0, preferences: {}, assignments: {} };
      weeks.set(key, aggregate);
    }
    aggregate.completedSubmissions++;
    const fields = parseSubmissionFields(message);
    const preference = fields["Planner"];
    const assignment = fields["Target_Planner"];
    identities.push({
      id: message.ts!,
      submittedAt: timestamp,
      weekStart: key,
      email: normalizeClientEmail(fields["Email"]),
      preference: preference ? normalizePlanner(preference) : "Missing preference",
    });

    increment(
      aggregate.preferences,
      preference ? normalizePlanner(preference) : "Missing preference",
    );
    increment(
      aggregate.assignments,
      assignment ? normalizePlanner(assignment) : "Unassigned",
    );
  }

  return {
    weeks: [...weeks.values()].sort((a, b) => a.weekStart.localeCompare(b.weekStart)),
    submissions: identities,
    latestSubmissionAt,
    verifiedAt: new Date().toISOString(),
  };
}

export async function getTallySlackAggregate(refreshToken?: string): Promise<TallySlackHistory> {
  const now = Date.now();

  if (cachedAggregate && cachedAggregate.expiresAt > now &&
      (!refreshToken || refreshToken === cachedAggregate.refreshToken)) {
    return cachedAggregate.value;
  }

  if (!pendingAggregate) {
    pendingAggregate = fetchTallyAggregate()
      .then((value) => {
        cachedAggregate = {
          value,
          refreshToken,
          expiresAt: Date.now() + CACHE_TTL_MS,
        };
        return value;
      })
      .finally(() => {
        pendingAggregate = undefined;
      });
  }

  return pendingAggregate;
}