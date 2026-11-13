import test from "node:test";
import assert from "node:assert/strict";
import {
  applyReferralCategoryCorrections,
  categorizeReferralSource,
  reportingWindow,
  sanitizeReferralSourceForReview,
  summarizeCompletedIntake,
  summarizeReferralSourceReview,
  summarizeReferralSources,
  type ReferralSourceCategory,
  summarizeReferralSourceTrends,
} from "./tally-reporting";

const checkedAt = "2026-10-19T16:00:00.000Z";

test("last four weeks includes 28 calendar days even on a Monday", () => {
  assert.deepEqual(reportingWindow("4weeks", checkedAt), { start: "2026-09-22", end: "2026-10-20" });
});

test("longer rolling windows do not depend on the day of the week or DST", () => {
  for (const checked of ["2026-10-29T16:00:00Z", "2026-11-02T16:00:00Z"]) {
    for (const [range, days] of [["4weeks", 28], ["12weeks", 84]] as const) {
      const window = reportingWindow(range, checked);
      assert.equal((Date.parse(window.end) - Date.parse(window.start)) / 86_400_000, days);
    }
  }
});

test("current week follows the check date, even when there are no recent submissions", () => {
  assert.deepEqual(reportingWindow("week", checkedAt), { start: "2026-10-19", end: "2026-10-20" });
  assert.deepEqual(reportingWindow("week", "2026-10-19T02:00:00Z"), { start: "2026-10-12", end: "2026-10-19" });
});

test("available history is clipped to the verified August 1 start", () => {
  assert.deepEqual(reportingWindow("all", checkedAt), { start: "2026-08-01", end: "2026-10-20" });
  assert.deepEqual(reportingWindow("12weeks", checkedAt), { start: "2026-08-01", end: "2026-10-20" });
});

test("counts individual records at Toronto boundaries, not overlapping whole weeks", () => {
  const result = summarizeCompletedIntake([
    { submittedAt: "2026-09-22T03:59:59Z", preference: "Vikki", assignment: "Vikki" },
    { submittedAt: "2026-09-22T04:00:00Z", preference: "Andrea", assignment: "Vikki" },
    { submittedAt: "2026-10-20T03:59:59Z", preference: "Jennifer", assignment: "Jennifer" },
    { submittedAt: "2026-10-20T04:00:00Z", preference: "Vikki", assignment: "Vikki" },
  ], "2026-09-22", "2026-10-20");
  assert.equal(result.completedSubmissions, 2);
  assert.deepEqual(result.days, ["2026-09-22", "2026-10-19"]);
  assert.deepEqual(result.preferences, { Andrea: 1, Jennifer: 1 });
  assert.deepEqual(result.assignments, { Vikki: 1, Jennifer: 1 });
});

test("categorizes referral-source phrases without returning raw answers", () => {
  assert.equal(categorizeReferralSource("https://aop.ca/"), "AOP.ca");
  assert.equal(categorizeReferralSource("Reddit post"), "Reddit");
  assert.equal(categorizeReferralSource("Facebook group"), "Facebook (forum)");
  assert.equal(categorizeReferralSource("Friend recommended you"), "Referral");
  assert.equal(categorizeReferralSource("Google search"), "Google search/internet search");
  assert.equal(categorizeReferralSource("ChatGPT"), "AI");
  assert.equal(categorizeReferralSource("podcast article"), "Media");
  assert.equal(categorizeReferralSource("FPAC"), "FPAC");
  assert.equal(categorizeReferralSource("https://another-website.example"), "Other website redirect");
  assert.equal(categorizeReferralSource("A person not in the category rules"), "Needs review");
  assert.equal(categorizeReferralSource("Google and Facebook"), "Multiple sources");
  assert.equal(categorizeReferralSource("Other"), "Other");
  assert.equal(categorizeReferralSource("  "), "Not specified");
});

test("review text removes contact details and keeps URLs non-clickable", () => {
  assert.equal(
    sanitizeReferralSourceForReview("Found us at https://example.com/private?token=secret; jane@example.com; 416-555-0199"),
    "Found us at example.com; [email omitted]; [phone omitted]",
  );
});

test("online and Wealthy Barber aliases follow the user-approved categories", () => {
  for (const answer of ["Online", "Online search", "found you online", "  ONLINE SEARCH  "]) {
    assert.equal(categorizeReferralSource(answer), "Google search/internet search");
  }
  for (const answer of ["The Wealthy Barber", "The wealthy barber/pod", "wealthy barber podcast", "Wealthy Barber online"]) {
    assert.equal(categorizeReferralSource(answer), "Media");
  }
  assert.equal(categorizeReferralSource("Facebook online"), "Facebook (forum)");
  assert.equal(categorizeReferralSource("online directory"), "Other website redirect");
  assert.equal(categorizeReferralSource("Google and The Wealthy Barber"), "Multiple sources");
});

test("saved corrections update review, totals and trends without mutating the source", () => {
  const records = [{
    id: "review-one", submittedAt: "2026-11-13T12:00:00Z", completed: true,
    preference: "Andrea", assignment: "Andrea",
    referralSource: "Needs review" as ReferralSourceCategory, referralSourceAnswer: "Unclear answer",
  }];
  const corrected = applyReferralCategoryCorrections(records, new Map([["review-one", "Media"]]));
  assert.equal(records[0].referralSource, "Needs review");
  assert.equal(corrected[0].referralSource, "Media");
  const review = summarizeReferralSourceReview(corrected);
  assert.equal(review.total, 0);
  assert.equal(review.reviewedTotal, 1);
  assert.equal(review.reviewedRecords[0].reviewed, true);
  assert.deepEqual(summarizeReferralSources(corrected), [{ category: "Media", submissions: 1 }]);
  assert.deepEqual(summarizeReferralSourceTrends(corrected, "2026-11-09", "2026-11-14").weekly[0].sources,
    [{ category: "Media", submissions: 1 }]);
  const edited = applyReferralCategoryCorrections(records, new Map([["review-one", "Referral"]]));
  assert.equal(edited[0].referralSource, "Referral");
  const cleared = summarizeReferralSourceReview(applyReferralCategoryCorrections(records, new Map()));
  assert.equal(cleared.total, 1);
  assert.equal(cleared.reviewedTotal, 0);
});

test("counts one selected source category per unique submission", () => {
  const record = (id: string, referralSource: ReferralSourceCategory) => ({ id, referralSource });
  const result = summarizeReferralSources([
    record("one", "Referral"),
    record("one", "Google search/internet search"),
    record("two", "Google search/internet search"),
    record("three", "Not specified"),
    record("four", "Other"),
  ]);
  assert.deepEqual(result, [
    { category: "Referral", submissions: 1 },
    { category: "Google search/internet search", submissions: 1 },
    { category: "Other", submissions: 1 },
    { category: "Not specified", submissions: 1 },
  ]);
  assert.deepEqual(result.map(({ category }) => category), [
    "Referral", "Google search/internet search", "Other", "Not specified",
  ]);
});

test("review list includes only mixed or uncategorized submissions, newest first, and caps results", () => {
  const base = (id: string, index: number, category: ReferralSourceCategory) => ({
    id,
    submittedAt: new Date(Date.UTC(2026, 9, 1, index)).toISOString(),
    completed: index % 2 === 0,
    preference: "Andrea",
    assignment: "Vikki",
    referralSource: category,
    referralSourceAnswer: `Answer ${index}`,
  });
  const result = summarizeReferralSourceReview([
    base("old", 1, "Multiple sources"),
    base("current", 2, "Needs review"),
    base("ordinary", 3, "Referral"),
    ...Array.from({ length: 21 }, (_, index) => base(`extra-${index}`, index + 4, "Needs review")),
  ]);
  assert.equal(result.total, 23);
  assert.equal(result.truncated, true);
  assert.equal(result.records.length, 20);
  assert.equal(result.records[0].id, "extra-20");
  assert(!result.records.some(record => record.id === "ordinary"));
});

test("source trends group distinct submissions by Toronto week and month", () => {
  const record = (id: string, submittedAt: string, answer: string) => ({
    id,
    submittedAt,
    referralSource: categorizeReferralSource(answer),
  });
  const trends = summarizeReferralSourceTrends([
    record("before-window", "2026-08-03T03:59:59Z", "Instagram"),
    record("one", "2026-08-03T04:00:00Z", "Friend"),
    record("one", "2026-08-03T04:00:00Z", "Google"),
    record("two", "2026-08-03T05:00:00Z", "Google"),
    record("three", "2026-08-31T16:00:00Z", ""),
    record("outside", "2026-09-01T04:00:00Z", "Instagram"),
  ], "2026-08-03", "2026-09-01");

  assert.deepEqual(trends.weekly.map(({ period, startDate, endDate, sources }) => ({
    period, startDate, endDate, sources,
  })), [
    {
      period: "Aug 3–9, 2026",
      startDate: "2026-08-03",
      endDate: "2026-08-09",
      sources: [
        { category: "Referral", submissions: 1 },
        { category: "Google search/internet search", submissions: 1 },
      ],
    },
    {
      period: "Aug 10–16, 2026",
      startDate: "2026-08-10",
      endDate: "2026-08-16",
      sources: [],
    },
    {
      period: "Aug 17–23, 2026",
      startDate: "2026-08-17",
      endDate: "2026-08-23",
      sources: [],
    },
    {
      period: "Aug 24–30, 2026",
      startDate: "2026-08-24",
      endDate: "2026-08-30",
      sources: [],
    },
    {
      period: "Aug 31, 2026",
      startDate: "2026-08-31",
      endDate: "2026-08-31",
      sources: [{ category: "Not specified", submissions: 1 }],
    },
  ]);
  assert.deepEqual(trends.monthly.map(({ period, sources }) => ({ period, sources })), [
    {
      period: "Aug 2026",
      sources: [
        { category: "Referral", submissions: 1 },
        { category: "Google search/internet search", submissions: 1 },
        { category: "Not specified", submissions: 1 },
      ],
    },
  ]);
  assert.deepEqual(
    summarizeReferralSourceTrends([], "2026-08-31", "2026-09-02").monthly.map(period => period.period),
    ["Aug 2026", "Sep 2026"],
  );
});
