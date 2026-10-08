import test from "node:test";
import assert from "node:assert/strict";
import { loadLiveIntake, LiveIntakeUnavailableError } from "./tally-intake";
import type { TallySourceHistory } from "./tally-source";

const history: TallySourceHistory = {
  weeks: [{ weekStart: "2026-10-05", completedSubmissions: 2, preferences: { Jennifer: 2 }, assignments: { Jennifer: 2 } }],
  submissions: [],
  latestSubmissionAt: "2026-10-07T12:00:00.000Z",
  verifiedAt: "2026-10-08T12:00:00.000Z",
  records: [],
  coverageStart: "2026-08-01T04:00:00.000Z",
  coverageEnd: "2026-10-08T12:00:00.000Z",
};

test("prefers verified live Tally data and forwards manual refresh", async () => {
  let slackCalls = 0;
  const result = await loadLiveIntake("refresh-test", {
    tally: async token => { assert.equal(token, "refresh-test"); return history; },
    slack: async () => { slackCalls++; return history; },
  });
  assert.equal(result.history, history);
  assert.equal(result.tallyHistory, history);
  assert.equal(slackCalls, 0);
});

test("uses live Slack completed records when full Tally coverage fails", async () => {
  const result = await loadLiveIntake(undefined, {
    tally: async () => { throw new Error("Tally unavailable"); },
    slack: async () => history,
  });
  assert.equal(result.history, history);
  assert.equal(result.tallyHistory, undefined);
  assert.equal(result.history.weeks[0].weekStart, "2026-10-05");
});

test("both source failures explicitly reject instead of supplying September totals", async () => {
  const failures: string[] = [];
  await assert.rejects(loadLiveIntake(undefined, {
    tally: async () => { throw new Error("Tally unavailable"); },
    slack: async () => { throw new Error("Slack unavailable"); },
  }, source => failures.push(source)), error => {
    assert.ok(error instanceof LiveIntakeUnavailableError);
    assert.match(error.message, /No historical data has been substituted/);
    return true;
  });
  assert.deepEqual(failures, ["Tally", "Slack"]);
});
