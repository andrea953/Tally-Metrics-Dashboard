import { addDays, torontoDate, weekStart } from "./tally-slack";
import { CALENDAR_HISTORY_START } from "./tally-calendar";
import type { TallySubmission } from "./tally-matching";

export type ReportingRange = "week" | "4weeks" | "12weeks" | "all";

export const REFERRAL_SOURCE_CATEGORIES = [
  "AOP.ca",
  "Reddit",
  "Facebook (forum)",
  "Referral",
  "Google search/internet search",
  "AI",
  "Media",
  "FPAC",
  "Other website redirect",
  "Multiple sources",
  "Needs review",
  "Other",
  "Not specified",
] as const;

export type ReferralSourceCategory = typeof REFERRAL_SOURCE_CATEGORIES[number];
export type ReferralSourceReviewCategory = Extract<ReferralSourceCategory, "Multiple sources" | "Needs review">;
export type ReferralSourceMetric = {
  category: ReferralSourceCategory;
  submissions: number;
};
export type ReferralSourceReviewItem = {
  id: string;
  submittedAt: string;
  completed: boolean;
  preference: string;
  assignment: string;
  category: ReferralSourceReviewCategory;
  answer: string;
};

const REFERRAL_SOURCE_RULES: Array<[Exclude<ReferralSourceCategory,
  "Multiple sources" | "Needs review" | "Other" | "Not specified">, RegExp]> = [
  ["AOP.ca", /\baop(?:\.ca)?\b/],
  ["Reddit", /\breddit\b/],
  ["Facebook (forum)", /\bfacebook\b/],
  ["Google search/internet search", /\b(?:google|bing|internet|search engine|internet search|web search|search online|searched online)\b/],
  ["AI", /\b(?:ai|artificial intelligence|chatgpt|openai|claude|gemini|perplexity|copilot|grok|deepseek|mistral)\b/],
  ["Media", /\b(?:media|podcast|article|blog|magazine|newspaper|news|radio|press|publication|interview|television|tv|video|youtube|webinar)\b/],
  ["FPAC", /\bfpac\b/],
  ["Referral", /\b(?:referral|referred|friend|family|colleague|coworker|word of mouth|word-of-mouth|advisor|adviser|accountant|lawyer|attorney|client)\b/],
];
const OTHER_WEBSITE_REDIRECT_RULE = /\b(?:website|web site|webpage|web page|other site|online directory|link|redirect(?:ed|ion)?)\b|\[link omitted\]|https?:\/\//;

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

  const matched = REFERRAL_SOURCE_RULES
    .filter(([, pattern]) => pattern.test(normalized))
    .map(([category]) => category);
  if (matched.length > 1) return "Multiple sources";
  if (matched.length === 1) return matched[0];
  if (OTHER_WEBSITE_REDIRECT_RULE.test(normalized)) return "Other website redirect";
  if (/^(?:other(?: source)?|something else)[.!]?$/i.test(normalized)) return "Other";
  return "Needs review";
}

/** Prepare only referral text for the authenticated review list; never create links or retain contact details. */
export function sanitizeReferralSourceForReview(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const safe = value
    .normalize("NFKC")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/https?:\/\/[^\s,;]+/gi, (match) => {
      try {
        return new URL(match).hostname || "[link omitted]";
      } catch {
        return "[link omitted]";
      }
    })
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[email omitted]")
    .replace(/\+?\d[\d().\s-]{7,}\d/g, "[phone omitted]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 400);
  return safe || undefined;
}

/** Aggregate distinct Tally submissions for the exact free-text form field. */
export function summarizeReferralSources(
  records: Array<{ id: string; referralSource: ReferralSourceCategory }>,
): ReferralSourceMetric[] {
  const seen = new Set<string>();
  const counts = new Map<ReferralSourceCategory, number>();
  for (const record of records) {
    if (seen.has(record.id)) continue;
    seen.add(record.id);
    const category = record.referralSource;
    counts.set(category, (counts.get(category) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([category, submissions]) => ({ category, submissions }))
    .sort((a, b) => b.submissions - a.submissions ||
      REFERRAL_SOURCE_CATEGORIES.indexOf(a.category) - REFERRAL_SOURCE_CATEGORIES.indexOf(b.category));
}

/** Return a bounded, newest-first list of only mixed or uncategorized source answers. */
export function summarizeReferralSourceReview(
  records: Array<{
    id: string;
    submittedAt: string;
    completed: boolean;
    preference: string;
    assignment: string;
    referralSource: ReferralSourceCategory;
    referralSourceAnswer?: string;
  }>,
  limit = 20,
) {
  const reviewRecords = records
    .filter((record): record is typeof record & {
      referralSource: ReferralSourceReviewCategory;
      referralSourceAnswer: string;
    } =>
      (record.referralSource === "Multiple sources" || record.referralSource === "Needs review") &&
      typeof record.referralSourceAnswer === "string" &&
      record.referralSourceAnswer.length > 0,
    )
    .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
  return {
    total: reviewRecords.length,
    truncated: reviewRecords.length > limit,
    records: reviewRecords.slice(0, limit).map((record): ReferralSourceReviewItem => ({
      id: record.id,
      submittedAt: record.submittedAt,
      completed: record.completed,
      preference: record.preference,
      assignment: record.assignment,
      category: record.referralSource,
      answer: record.referralSourceAnswer,
    })),
  };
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
