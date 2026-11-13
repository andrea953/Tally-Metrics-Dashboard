import { addDays, torontoDate, weekStart } from "./tally-slack";
import { CALENDAR_HISTORY_START } from "./tally-calendar";
import type { TallySubmission } from "./tally-matching";
import { calendarBounds, calendarBuckets, type CalendarInterval } from "./reporting-periods";

export type ReportingRange = "week" | "month" | "quarter" | "year" | "4weeks" | "12weeks" | "all";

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
  category: ReferralSourceCategory;
  reviewed: boolean;
  answer: string;
};
export type ReferralSourceTrendPeriod = {
  period: string;
  startDate: string;
  endDate: string;
  sources: ReferralSourceMetric[];
  partial: boolean;
};

const REFERRAL_SOURCE_RULES: Array<[Exclude<ReferralSourceCategory,
  "Multiple sources" | "Needs review" | "Other" | "Not specified">, RegExp]> = [
  ["AOP.ca", /\baop(?:\.ca)?\b/],
  ["Reddit", /\breddit\b/],
  ["Facebook (forum)", /\bfacebook\b/],
  ["Google search/internet search", /\b(?:google|bing|internet|online|search engine|internet search|web search|search online|searched online)\b/],
  ["AI", /\b(?:ai|artificial intelligence|chatgpt|openai|claude|gemini|perplexity|copilot|grok|deepseek|mistral)\b/],
  ["Media", /\b(?:media|podcast|pod|wealthy barber|article|blog|magazine|newspaper|news|radio|press|publication|interview|television|tv|video|youtube|webinar)\b/],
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
  // "Online" is generic when an explicit non-search source is also named.
  // Keep genuinely mixed answers such as "Google and Facebook" for review.
  if (matched.length > 1 && !/\b(?:google|bing|internet|search)\b/.test(normalized)) {
    const genericOnline = matched.indexOf("Google search/internet search");
    if (genericOnline >= 0) matched.splice(genericOnline, 1);
  }
  if (matched.length === 1 && matched[0] === "Google search/internet search" &&
      /\bonline directory\b/.test(normalized) && !/\b(?:google|bing|internet|search)\b/.test(normalized)) {
    return "Other website redirect";
  }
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
    referralSourceReviewed?: boolean;
  }>,
  limit = 20,
) {
  const visible = records
    .filter((record): record is typeof record & { referralSourceAnswer: string } =>
      typeof record.referralSourceAnswer === "string" && record.referralSourceAnswer.length > 0)
    .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
  const reviewRecords = visible.filter(record => !record.referralSourceReviewed &&
    (record.referralSource === "Multiple sources" || record.referralSource === "Needs review"));
  const reviewedRecords = visible.filter(record => record.referralSourceReviewed);
  const toItem = (record: typeof visible[number]): ReferralSourceReviewItem => ({
    id: record.id,
    submittedAt: record.submittedAt,
    completed: record.completed,
    preference: record.preference,
    assignment: record.assignment,
    category: record.referralSource,
    answer: record.referralSourceAnswer,
    reviewed: !!record.referralSourceReviewed,
  });
  return {
    total: reviewRecords.length,
    truncated: reviewRecords.length > limit,
    records: reviewRecords.slice(0, limit).map(toItem),
    reviewedTotal: reviewedRecords.length,
    reviewedTruncated: reviewedRecords.length > limit,
    reviewedRecords: reviewedRecords.slice(0, limit).map(toItem),
  };
}

/** Copy records so corrections never mutate the cached source snapshot. */
export function applyReferralCategoryCorrections<T extends { id: string; referralSource: ReferralSourceCategory }>(
  records: T[],
  corrections: ReadonlyMap<string, ReferralSourceCategory>,
): Array<T & { referralSourceReviewed: boolean }> {
  return records.map(record => {
    const category = corrections.get(record.id);
    return {
      ...record,
      referralSource: category ?? record.referralSource,
      referralSourceReviewed: category !== undefined,
    };
  });
}

/** Aggregate distinct verified Tally submissions into Toronto-local week and month buckets. */
export function summarizeReferralSourceTrends(
  records: Array<{ id: string; submittedAt: string; referralSource: ReferralSourceCategory }>,
  start: string,
  end: string,
) {
  type Bucket = {
    period: string;
    startDate: string;
    endDate: string;
    ids: Set<string>;
    counts: Map<ReferralSourceCategory, number>;
  };

  const buildPeriods = (granularity: "week" | "month"): ReferralSourceTrendPeriod[] => {
    const buckets = new Map<string, Bucket>();
    for (let day = start; day < end; day = addDays(day, 1)) {
      const bucketKey = granularity === "week"
        ? weekStart(`${day}T12:00:00.000Z`)
        : day.slice(0, 7);
      const bucket = buckets.get(bucketKey);
      if (bucket) {
        bucket.endDate = day;
        continue;
      }
      buckets.set(bucketKey, {
        period: "",
        startDate: day,
        endDate: day,
        ids: new Set(),
        counts: new Map(),
      });
    }

    for (const record of records) {
      const day = torontoDate(record.submittedAt);
      if (day < start || day >= end) continue;
      const bucketKey = granularity === "week"
        ? weekStart(record.submittedAt)
        : day.slice(0, 7);
      const bucket = buckets.get(bucketKey);
      if (!bucket || bucket.ids.has(record.id)) continue;
      bucket.ids.add(record.id);
      bucket.counts.set(record.referralSource, (bucket.counts.get(record.referralSource) ?? 0) + 1);
    }

    const formatDay = (day: string) => new Intl.DateTimeFormat("en-US", {
      timeZone: "UTC", month: "short", day: "numeric",
    }).format(new Date(`${day}T12:00:00Z`));

    return [...buckets.values()].map(bucket => {
      const sameMonth = bucket.startDate.slice(0, 7) === bucket.endDate.slice(0, 7);
      const period = granularity === "month"
        ? new Intl.DateTimeFormat("en-US", {
          timeZone: "UTC", month: "short", year: "numeric",
        }).format(new Date(`${bucket.startDate}T12:00:00Z`))
        : bucket.startDate === bucket.endDate
          ? `${formatDay(bucket.startDate)}, ${bucket.endDate.slice(0, 4)}`
          : `${sameMonth
            ? `${formatDay(bucket.startDate)}–${Number(bucket.endDate.slice(8))}`
            : `${formatDay(bucket.startDate)}–${formatDay(bucket.endDate)}`}, ${bucket.endDate.slice(0, 4)}`;
      return {
        period,
        startDate: bucket.startDate,
        endDate: bucket.endDate,
        partial: bucket.startDate !== calendarBounds(granularity, bucket.startDate).start ||
          addDays(bucket.endDate, 1) !== calendarBounds(granularity, bucket.startDate).end,
        sources: [...bucket.counts.entries()]
          .map(([category, submissions]) => ({ category, submissions }))
          .sort((a, b) =>
            REFERRAL_SOURCE_CATEGORIES.indexOf(a.category) -
            REFERRAL_SOURCE_CATEGORIES.indexOf(b.category)),
      };
    });
  };

  const aggregate = (interval: "quarter" | "year"): ReferralSourceTrendPeriod[] =>
    calendarBuckets(interval, start, end).map(bucket => ({
      ...bucket, sources: summarizeReferralSources(records.filter(record => {
        const day = torontoDate(record.submittedAt);
        return day >= bucket.startDate && day <= bucket.endDate;
      })),
    }));
  return { weekly: buildPeriods("week"), monthly: buildPeriods("month"), quarterly: aggregate("quarter"), annual: aggregate("year") };
}

/** Rolling ranges include today and never borrow dates from the latest submission. */
export function reportingWindow(range: ReportingRange, verifiedAt: string, period?: string) {
  let end = addDays(torontoDate(verifiedAt), 1);
  if (["week", "month", "quarter", "year"].includes(range)) {
    const bounds = calendarBounds(range as CalendarInterval, period ?? torontoDate(verifiedAt));
    end = bounds.end < end ? bounds.end : end;
    return { start: bounds.start < CALENDAR_HISTORY_START ? CALENDAR_HISTORY_START : bounds.start, end };
  }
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
