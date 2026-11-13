import { addDays, torontoDate, weekStart } from "./tally-slack";
import { CALENDAR_HISTORY_START } from "./tally-calendar";
import type { TallySubmission } from "./tally-matching";

export type ReportingRange = "week" | "4weeks" | "12weeks" | "all";

export const REFERRAL_SOURCE_CATEGORIES = [
  "Personal referral",
  "Professional referral",
  "Existing client",
  "Online search",
  "Social media",
  "Website / online content",
  "Podcast / media",
  "Event / webinar",
  "Multiple sources",
  "Referral (unspecified)",
  "Other",
  "Not specified",
] as const;

export type ReferralSourceCategory = typeof REFERRAL_SOURCE_CATEGORIES[number];
export type ReferralSourceMetric = {
  category: ReferralSourceCategory;
  submissions: number;
};

const REFERRAL_SOURCE_RULES: Array<[Exclude<ReferralSourceCategory,
  "Multiple sources" | "Referral (unspecified)" | "Other" | "Not specified">, RegExp]> = [
  ["Existing client", /\b(?:existing|current|former|previous|returning|already)\s+client\b/],
  ["Professional referral", /\b(?:financial advisor|financial adviser|financial planner|accountant|cpa|lawyer|attorney|mortgage broker|insurance broker|tax preparer|bookkeeper|estate planner)\b/],
  ["Personal referral", /\b(?:friend|family|word of mouth|word-of-mouth|colleague|coworker|co-worker|client referral|referred by (?:my )?(?:friend|family|colleague|client))\b/],
  ["Online search", /\b(?:google|bing|search engine|online search|web search)\b/],
  ["Social media", /\b(?:social media|instagram|facebook|linkedin|tik ?tok|twitter|youtube)\b/],
  ["Website / online content", /\b(?:website|web site|blog|article|online directory|internet|url|https?)\b|\[link omitted\]/],
  ["Podcast / media", /\b(?:podcast|radio|press|news|magazine|media)\b/],
  ["Event / webinar", /\b(?:event|webinar|conference|seminar|workshop)\b/],
];

/** Categorize free-text answers without retaining or returning the source text. */
export function categorizeReferralSource(value: unknown): ReferralSourceCategory {
  if (typeof value !== "string") return "Not specified";
  const normalized = value
    .normalize("NFKC")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .slice(0, 1000)
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
  if (!normalized) return "Not specified";

  const matched = [...new Set(
    REFERRAL_SOURCE_RULES
      .filter(([, pattern]) => pattern.test(normalized))
      .map(([category]) => category),
  )];
  if (matched.length > 1) return "Multiple sources";
  if (matched.length === 1) return matched[0];
  if (/\b(?:referral|referred)\b/.test(normalized)) return "Referral (unspecified)";
  return "Other";
}

/** Aggregate distinct Tally submissions for the exact free-text form field. */
export function summarizeReferralSources(
  records: Array<{ id: string; answers: Array<{ question: string; answer: string }> }>,
): ReferralSourceMetric[] {
  const seen = new Set<string>();
  const counts = new Map<ReferralSourceCategory, number>();
  for (const record of records) {
    if (seen.has(record.id)) continue;
    seen.add(record.id);
    const response = record.answers.find(
      answer => answer.question.trim().toLowerCase() === "referral source",
    );
    const category = categorizeReferralSource(response?.answer);
    counts.set(category, (counts.get(category) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([category, submissions]) => ({ category, submissions }))
    .sort((a, b) => b.submissions - a.submissions ||
      REFERRAL_SOURCE_CATEGORIES.indexOf(a.category) - REFERRAL_SOURCE_CATEGORIES.indexOf(b.category));
}

/** Rolling ranges include today and never borrow dates from the latest submission. */
export function reportingWindow(range: ReportingRange, verifiedAt: string) {
  const end = addDays(torontoDate(verifiedAt), 1);
  const requestedStart = range === "all" ? CALENDAR_HISTORY_START
    : range === "week" ? weekStart(verifiedAt)
    : addDays(end, range === "4weeks" ? -28 : -84);
  return { start: requestedStart < CALENDAR_HISTORY_START ? CALENDAR_HISTORY_START : requestedStart, end };
}

/** Per-record boundaries matter when a rolling window begins mid-week. */
export function summarizeCompletedIntake(
  submissions: Pick<TallySubmission, "submittedAt" | "preference" | "assignment">[],
  start: string,
  end: string,
) {
  const result = {
    completedSubmissions: 0,
    preferences: {} as Record<string, number>,
    assignments: {} as Record<string, number>,
    days: [] as string[],
  };
  for (const submission of submissions) {
    const day = torontoDate(submission.submittedAt);
    if (day < start || day >= end) continue;
    result.completedSubmissions++;
    result.days.push(day);
    result.preferences[submission.preference] = (result.preferences[submission.preference] ?? 0) + 1;
    const assignment = submission.assignment ?? "Unassigned";
    result.assignments[assignment] = (result.assignments[assignment] ?? 0) + 1;
  }
  return result;
}
