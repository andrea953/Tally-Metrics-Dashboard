import test from "node:test";
import assert from "node:assert/strict";
import { reportingWindow, summarizeCompletedIntake } from "./tally-reporting";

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
