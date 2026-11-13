import { ReplitConnectors } from "@replit/connectors-sdk";
import { normalizeClientEmail } from "./tally-matching";
import { consultationTypeFromRelationship, type ConsultationType } from "./consultation-types";
import {
  categorizeReferralSource,
  sanitizeReferralSourceForReview,
  type ReferralSourceCategory,
} from "./tally-reporting";
import { addDays, torontoDate, normalizePlanner, weekStart, type TallySlackHistory } from "./tally-slack";

export const TALLY_FORM_ID = "b5kVve";
export const TALLY_HISTORY_START = "2026-08-01T04:00:00.000Z";
const CACHE_TTL_MS = 5 * 60 * 1000;

type Question = { id: string; title: string | null };
type Submission = {
  id: string;
  isCompleted: boolean;
  submittedAt: string;
  responses: Array<{ questionId: string; answer: unknown }>;
};
type Counts = { all: number; completed: number; partial: number };
type SubmissionPage = {
  page: number;
  hasMore: boolean;
  totalNumberOfSubmissionsPerFilter: Counts;
  questions: Question[];
  submissions: Submission[];
};

export type TallySourceHistory = TallySlackHistory & {
  records: Array<{
    id: string;
    submittedAt: string;
    completed: boolean;
    consultationType?: ConsultationType;
    preference: string;
    assignment: string;
    referralSource: ReferralSourceCategory;
    referralSourceAnswer?: string;
    answers: Array<{ question: string; answer: string }>;
  }>;
  coverageStart: string;
  coverageEnd: string;
};

// Accept only a fully paginated, internally consistent snapshot. Raw responses,
// client identities and signed preview URLs never enter the dashboard payload.
export function verifySubmissionPages(pages: SubmissionPage[], start: string, end: string) {
  const unique = new Map<string, Submission>();
  const questions = new Map<string, Question>();
  const expected = pages[0]?.totalNumberOfSubmissionsPerFilter;
  if (!expected || !Object.values(expected).every(n => Number.isSafeInteger(n) && n >= 0) ||
      expected.all !== expected.completed + expected.partial || pages.length === 0) {
    throw new Error("Tally returned invalid submission totals");
  }
  for (const [index, page] of pages.entries()) {
    if (page.page !== index + 1 || page.hasMore !== (index < pages.length - 1) ||
        !Array.isArray(page.questions) || !Array.isArray(page.submissions) ||
        (page.hasMore && page.submissions.length === 0) ||
        !page.totalNumberOfSubmissionsPerFilter ||
        (["all", "completed", "partial"] as const).some(
          key => page.totalNumberOfSubmissionsPerFilter[key] !== expected[key],
        )) {
      throw new Error("Tally pagination or totals changed; refusing incomplete counts");
    }
    for (const q of page.questions) questions.set(q.id, q);
    for (const s of page.submissions) {
      const timestamp = Date.parse(s.submittedAt);
      if (typeof s.id !== "string" || !s.id || s.id.length > 100 || typeof s.isCompleted !== "boolean" ||
          !Number.isFinite(timestamp) || timestamp < Date.parse(start) ||
          timestamp > Date.parse(end) || !Array.isArray(s.responses)) {
        throw new Error("Tally returned an undated or invalid submission");
      }
      const previous = unique.get(s.id);
      if (previous && (previous.isCompleted !== s.isCompleted || previous.submittedAt !== s.submittedAt ||
          JSON.stringify(previous.responses) !== JSON.stringify(s.responses))) {
        throw new Error("Tally submission changed during pagination; retry the sync");
      }
      unique.set(s.id, s);
    }
  }
  const submissions = [...unique.values()];
  const completed = submissions.filter(s => s.isCompleted).length;
  if (submissions.length !== expected.all || completed !== expected.completed ||
      submissions.length - completed !== expected.partial) {
    throw new Error("Tally records do not reconcile with source totals");
  }
  return { submissions, questions };
}

function answerText(answer: unknown): string | undefined {
  if (typeof answer === "string") return answer.trim() || undefined;
  if (Array.isArray(answer) && answer.length === 1) return answerText(answer[0]);
  return undefined;
}

function displayAnswer(answer: unknown, depth = 0): string | undefined {
  if (depth > 4 || answer == null) return undefined;
  if (typeof answer === "string") {
    const text = answer
      .trim()
      .replace(/https?:\/\/\S+/gi, "[link omitted]")
      .slice(0, 4000);
    return text || undefined;
  }
  if (typeof answer === "number" || typeof answer === "boolean") {
    return String(answer);
  }
  if (Array.isArray(answer)) {
    const values = answer
      .map((value) => displayAnswer(value, depth + 1))
      .filter((value): value is string => !!value);
    return values.length ? values.join(", ").slice(0, 4000) : undefined;
  }
  if (typeof answer === "object") {
    const values = Object.entries(answer as Record<string, unknown>)
      .filter(([key]) => !/^(?:id|.*url|.*token|.*signature|.*file|.*attachment)$/i.test(key))
      .map(([key, value]) => {
        const text = displayAnswer(value, depth + 1);
        return text ? `${key}: ${text}` : undefined;
      })
      .filter((value): value is string => !!value);
    return values.length ? values.join("; ").slice(0, 4000) : undefined;
  }
  return undefined;
}

export async function fetchTallySource(
  request: (path: string) => Promise<Response>,
  now = new Date().toISOString(),
): Promise<TallySourceHistory> {
  const pages: SubmissionPage[] = [];
  for (let page = 1; page <= 20; page++) {
    const query = new URLSearchParams({
      filter: "all", page: String(page), limit: "500",
      startDate: TALLY_HISTORY_START, endDate: now,
    });
    const response = await request(`/forms/${TALLY_FORM_ID}/submissions?${query}`);
    if (!response.ok) throw new Error(`Tally submission sync failed (${response.status})`);
    const body = await response.json() as SubmissionPage;
    if (typeof body.hasMore !== "boolean") throw new Error("Tally pagination metadata is missing");
    pages.push(body);
    if (!body.hasMore) break;
    if (page === 20) throw new Error("Tally exceeded the safe page limit; refusing incomplete counts");
  }
  const { submissions, questions } = verifySubmissionPages(pages, TALLY_HISTORY_START, now);
  const weeks = new Map<string, TallySlackHistory["weeks"][number]>();
  const identities: TallySlackHistory["submissions"] = [];
  const records: TallySourceHistory["records"] = [];
  let latestSubmissionAt = TALLY_HISTORY_START;
  for (const s of submissions) {
    const fields: Record<string, string> = {};
    for (const r of s.responses) {
      const title = questions.get(r.questionId)?.title;
      const value = answerText(r.answer);
      if (title && value) fields[title] = value;
      // Tally calculated-field groups carry multiple named values in an object.
      if (r.answer && typeof r.answer === "object" && !Array.isArray(r.answer)) {
        const target = answerText((r.answer as Record<string, unknown>)["Target_Planner"]);
        if (target) fields["Target_Planner"] = target;
      }
    }
    const timestamp = new Date(s.submittedAt).toISOString();
    const key = weekStart(timestamp);
    const preference = fields["Planner"] ? normalizePlanner(fields["Planner"]) : "Missing preference";
    const assignment = fields["Target_Planner"] ? normalizePlanner(fields["Target_Planner"]) : "Unassigned";
    const answers = s.responses.flatMap((response) => {
      const title = questions.get(response.questionId)?.title?.trim();
      if (!title) return [];
      const answer = displayAnswer(response.answer);
      return answer ? [{ question: title.slice(0, 200), answer }] : [];
    });
    const referralSource = categorizeReferralSource(fields["Referral source"]);
    const referralSourceAnswer = referralSource === "Multiple sources" || referralSource === "Needs review"
      ? sanitizeReferralSourceForReview(fields["Referral source"])
      : undefined;
    records.push({
      id: s.id,
      submittedAt: timestamp,
      completed: s.isCompleted,
      consultationType: consultationTypeFromRelationship(fields["Relationship"]),
      preference,
      assignment,
      referralSource,
      ...(referralSourceAnswer ? { referralSourceAnswer } : {}),
      answers,
    });
    if (timestamp > latestSubmissionAt) latestSubmissionAt = timestamp;
    if (!weeks.has(key)) weeks.set(key, { weekStart: key, completedSubmissions: 0, preferences: {}, assignments: {} });
    if (!s.isCompleted) continue;
    const aggregate = weeks.get(key)!;
    aggregate.completedSubmissions++;
    aggregate.preferences[preference] = (aggregate.preferences[preference] ?? 0) + 1;
    aggregate.assignments[assignment] = (aggregate.assignments[assignment] ?? 0) + 1;
    identities.push({
      id: s.id, submittedAt: timestamp, weekStart: key,
      email: normalizeClientEmail(fields["Email"]), preference, assignment,
    });
  }
  // A completely empty verified window is valid, not a failed sync.
  if (!weeks.size) weeks.set(weekStart(now), {
    weekStart: weekStart(now), completedSubmissions: 0, preferences: {}, assignments: {},
  });
  return {
    weeks: [...weeks.values()].sort((a, b) => a.weekStart.localeCompare(b.weekStart)),
    submissions: identities, records, latestSubmissionAt, verifiedAt: now,
    coverageStart: TALLY_HISTORY_START, coverageEnd: now,
  };
}

export function countTallyRecords(history: TallySourceHistory, start: string, end: string) {
  if (start < torontoDate(history.coverageStart) ||
      end > addDays(torontoDate(history.coverageEnd), 1)) {
    return null;
  }
  const records = history.records.filter(s => {
    const day = torontoDate(s.submittedAt);
    return day >= start && day < end;
  });
  return {
    total: records.length,
    partial: records.filter(s => !s.completed).length,
    records,
  };
}

let cached: { expiresAt: number; refreshToken?: string; value: TallySourceHistory } | undefined;
let pending: Promise<TallySourceHistory> | undefined;

export async function getTallySourceHistory(refreshToken?: string): Promise<TallySourceHistory> {
  if (cached && cached.expiresAt > Date.now() &&
      (!refreshToken || refreshToken === cached.refreshToken)) return cached.value;
  if (!pending) {
    const connectors = new ReplitConnectors();
    pending = fetchTallySource(path => connectors.proxy("tally", path, { method: "GET" }))
      .then(value => {
        cached = { expiresAt: Date.now() + CACHE_TTL_MS, refreshToken, value };
        return value;
      }).finally(() => { pending = undefined; });
  }
  return pending;
}
