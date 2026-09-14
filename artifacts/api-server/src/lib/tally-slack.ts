import { ReplitConnectors } from "@replit/connectors-sdk";

const TALLY_CHANNEL_ID = "C0C06GP7JSU";
const PERIOD_START = "2026-09-07T04:00:00.000Z";
const PERIOD_END = "2026-09-14T18:30:00.000Z";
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
};

export type TallySlackAggregate = {
  completedSubmissions: number;
  preferences: Record<string, number>;
  assignments: Record<string, number>;
  verifiedAt: string;
};

let cachedAggregate:
  | { expiresAt: number; value: TallySlackAggregate }
  | undefined;
let pendingAggregate: Promise<TallySlackAggregate> | undefined;

function normalizePlanner(value: string): string {
  const aliases: Record<string, string> = {
    "Andrea Thompson": "Andrea",
    "Jennifer Hughes": "Jennifer",
    "Shay Steacy": "Shay",
    "Vikki Brown": "Vikki",
  };

  return aliases[value] ?? value;
}

function parseSubmissionFields(message: SlackMessage): Record<string, string> {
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

async function fetchTallyAggregate(): Promise<TallySlackAggregate> {
  const oldest = Math.floor(new Date(PERIOD_START).getTime() / 1000);
  const latest = Math.floor(new Date(PERIOD_END).getTime() / 1000);
  const path =
    `/conversations.history?channel=${TALLY_CHANNEL_ID}` +
    `&oldest=${oldest}&latest=${latest}&inclusive=true&limit=200`;

  const connectors = new ReplitConnectors();
  const response = await connectors.proxy("slack", path, { method: "GET" });
  const body = (await response.json()) as SlackHistoryResponse;

  if (!response.ok || !body.ok) {
    throw new Error(
      `Slack history request failed (${response.status}): ${body.error ?? "unknown_error"}`,
    );
  }

  const submissions = (body.messages ?? []).filter(
    (message) => message.text === SUBMISSION_TEXT,
  );

  if (submissions.length === 0) {
    throw new Error("No Tally submissions were returned for the reporting window");
  }

  const preferences: Record<string, number> = {};
  const assignments: Record<string, number> = {};

  for (const message of submissions) {
    const fields = parseSubmissionFields(message);
    const preference = fields["Planner"];
    const assignment = fields["Target_Planner"];

    increment(
      preferences,
      preference ? normalizePlanner(preference) : "Missing preference",
    );
    increment(
      assignments,
      assignment ? normalizePlanner(assignment) : "Unassigned",
    );
  }

  return {
    completedSubmissions: submissions.length,
    preferences,
    assignments,
    verifiedAt: new Date().toISOString(),
  };
}

export async function getTallySlackAggregate(): Promise<TallySlackAggregate> {
  const now = Date.now();

  if (cachedAggregate && cachedAggregate.expiresAt > now) {
    return cachedAggregate.value;
  }

  if (!pendingAggregate) {
    pendingAggregate = fetchTallyAggregate()
      .then((value) => {
        cachedAggregate = {
          value,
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