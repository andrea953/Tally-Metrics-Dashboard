import test from "node:test";
import assert from "node:assert/strict";
import { calendarBounds, calendarBuckets, prospectPlanner, reportingContext, validReportingPeriod } from "./reporting-periods";
import { reportingWindow, summarizeReferralSourceTrends } from "./tally-reporting";
import { matchSubmissions, type TallySubmission } from "./tally-matching";
import { canApproveReminder } from "./booking-reminder-rules";
import { GetTallyTrendsQueryParams } from "@workspace/api-zod";

const verifiedAt = "2026-11-13T20:00:00Z";
test("calendar reporting windows are week/month/quarter/year to date, not rolling ranges", () => {
  assert.deepEqual(reportingWindow("week", verifiedAt), { start: "2026-11-09", end: "2026-11-14" });
  assert.deepEqual(reportingWindow("month", verifiedAt), { start: "2026-11-01", end: "2026-11-14" });
  assert.deepEqual(reportingWindow("quarter", verifiedAt), { start: "2026-10-01", end: "2026-11-14" });
  assert.deepEqual(reportingWindow("year", verifiedAt), { start: "2026-08-01", end: "2026-11-14" });
  assert.deepEqual(reportingWindow("month", verifiedAt, "2026-09-15"), { start: "2026-09-01", end: "2026-10-01" });
  assert.deepEqual(reportingWindow("quarter", verifiedAt, "2026-07-01"), { start: "2026-08-01", end: "2026-10-01" });
});

test("calendar boundaries handle leap years, quarter/year transitions and DST weeks", () => {
  assert.deepEqual(calendarBounds("month", "2024-02-29"), { start: "2024-02-01", end: "2024-03-01" });
  assert.deepEqual(calendarBounds("quarter", "2026-12-31"), { start: "2026-10-01", end: "2027-01-01" });
  assert.deepEqual(calendarBounds("year", "2026-12-31"), { start: "2026-01-01", end: "2027-01-01" });
  assert.deepEqual(calendarBounds("week", "2026-11-01"), { start: "2026-10-26", end: "2026-11-02" });
});

test("trend buckets cover all verified history and flag incomplete first/current periods", () => {
  const monthly = calendarBuckets("month", "2026-08-01", "2026-11-14");
  assert.deepEqual(monthly.map(bucket => bucket.partial), [false, false, false, true]);
  assert.deepEqual(monthly.map(bucket => bucket.period), ["Aug 2026", "Sep 2026", "Oct 2026", "Nov 2026"]);
  const quarterly = calendarBuckets("quarter", "2026-08-01", "2026-11-14");
  assert.deepEqual(quarterly.map(bucket => bucket.partial), [true, true]);
  assert.deepEqual(quarterly.map(bucket => bucket.period), ["Q3 2026", "Q4 2026"]);
  const annual = calendarBuckets("year", "2026-08-01", "2026-11-14");
  assert.equal(annual.length, 1);
  assert.equal(annual[0].partial, true);
  assert.equal(annual[0].startDate, "2026-08-01");
});

test("past-period options remain available even when current KPI window is one week", () => {
  const context = reportingContext("month", "Andrea", verifiedAt, "2026-09-01");
  assert.equal(context.period, "2026-09-01");
  assert.equal(context.partial, false);
  assert.equal(context.planner, "Andrea");
  assert.deepEqual(context.periods.map(period => period.value), ["2026-11-01", "2026-10-01", "2026-09-01", "2026-08-01"]);
  assert.ok(reportingContext("year", "all", verifiedAt).partial);
});

test("invalid dates, future dates, planner names and query injection fail validation", () => {
  for (const day of ["2026-02-30", "2026-13-01", "2027-01-01", "2026-11-14", "bad", "2026-01-01' OR 1=1"]) {
    assert.equal(validReportingPeriod(day, "2026-11-13"), false);
  }
  assert.ok(validReportingPeriod("2026-11-13", "2026-11-13"));
  assert.equal(GetTallyTrendsQueryParams.safeParse({ range: "nonsense" }).success, false);
  assert.equal(GetTallyTrendsQueryParams.safeParse({ planner: "Jennifer" }).success, false);
  assert.equal(GetTallyTrendsQueryParams.safeParse({ planner: "Andrea' OR 1=1" }).success, false);
  assert.equal(GetTallyTrendsQueryParams.safeParse({ interval: "weekly" }).success, false);
});

test("planner cohort attribution uses assignment first, then preference, without guessing", () => {
  assert.equal(prospectPlanner({ assignment: "Andrea", preference: "Vikki" }), "Andrea");
  assert.equal(prospectPlanner({ assignment: "Unassigned", preference: "Vikki" }), "Vikki");
  assert.equal(prospectPlanner({ assignment: "Jennifer", preference: "Vikki" }), null);
  assert.equal(prospectPlanner({ assignment: "Jennifer", preference: "Jennifer" }), null);
  assert.equal(prospectPlanner({ preference: "No preference" }), null);
});

test("planner-scoped matching still excludes repeated email identities across all planners", () => {
  const submissions: TallySubmission[] = [
    { id: "one", email: "repeat@example.invalid", preference: "Andrea", assignment: "Andrea", submittedAt: "2026-11-10T16:00:00Z", weekStart: "2026-11-09" },
    { id: "two", email: "repeat@example.invalid", preference: "Vikki", assignment: "Vikki", submittedAt: "2026-11-11T16:00:00Z", weekStart: "2026-11-09" },
    { id: "three", email: "unique@example.invalid", preference: "Andrea", assignment: "Andrea", submittedAt: "2026-11-12T16:00:00Z", weekStart: "2026-11-09" },
  ];
  const ids = new Set(submissions.filter(record => prospectPlanner(record) === "Andrea").map(record => record.id));
  const matching = matchSubmissions(submissions, [], "2026-11-09", "2026-11-14", undefined, ids);
  assert.equal(matching.eligibleSubmissions, 1);
  assert.equal(matching.excludedSubmissions, 1);
  assert.equal(matching.matchedSubmissions, 0);
});

test("quarterly and annual referrals reconcile distinct submissions at Toronto quarter boundaries", () => {
  const records = [
    { id: "one", submittedAt: "2026-10-01T03:59:59Z", referralSource: "Media" as const },
    { id: "two", submittedAt: "2026-10-01T04:00:00Z", referralSource: "Referral" as const },
    { id: "two", submittedAt: "2026-10-01T04:00:00Z", referralSource: "Referral" as const },
  ];
  const trends = summarizeReferralSourceTrends(records, "2026-08-01", "2026-11-14");
  assert.deepEqual(trends.quarterly[0].sources, [{ category: "Media", submissions: 1 }]);
  assert.deepEqual(trends.quarterly[1].sources, [{ category: "Referral", submissions: 1 }]);
  assert.equal(trends.annual[0].sources.reduce((sum, source) => sum + source.submissions, 0), 2);
});

test("EA and Andrea can approve case-insensitively; no other account is granted sending access", () => {
  for (const email of ["EA@moderncents.ca", "ea@moderncents.ca", "Andrea@moderncents.ca"]) assert.ok(canApproveReminder(email));
  for (const email of [undefined, null, "jennifer@moderncents.ca", "andrea@example.invalid", "ea@moderncents.ca.evil.invalid"]) {
    assert.equal(canApproveReminder(email), false);
  }
});
