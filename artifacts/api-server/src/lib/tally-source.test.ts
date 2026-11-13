import test from "node:test";
import assert from "node:assert/strict";
import { countTallyRecords, fetchTallySource, verifySubmissionPages } from "./tally-source";

const now = "2026-10-08T16:00:00.000Z";
const start = "2026-08-01T04:00:00.000Z";
const complete = {
  id: "complete", isCompleted: true, submittedAt: "2026-10-05T05:00:00.000Z",
  responses: [
    { questionId: "email", answer: "client@example.com" },
    { questionId: "planner", answer: ["Andrea Thompson "] },
    { questionId: "calculated", answer: { Target_Planner: "Vikki Brown" } },
    { questionId: "reference", answer: "A submitted link: https://example.com/private-document" },
    { questionId: "referral", answer: "https://aop.ca/" },
  ],
};
const partial = {
  id: "partial", isCompleted: false, submittedAt: "2026-10-07T03:00:00.000Z",
  responses: [],
};
const questions = [
  { id: "email", title: "Email" }, { id: "planner", title: "Planner" },
  { id: "calculated", title: null }, { id: "reference", title: "Reference" },
  { id: "referral", title: "Referral source" },
];
const page = {
  page: 1, hasMore: false, questions, submissions: [complete, partial],
  totalNumberOfSubmissionsPerFilter: { all: 2, completed: 1, partial: 1 },
};

test("deduplicates by source ID, not email, and rejects conflicting duplicates", () => {
  const result = verifySubmissionPages([{ ...page, submissions: [complete, partial, complete] }], start, now);
  assert.equal(result.submissions.length, 2);
  assert.throws(() => verifySubmissionPages([{
    ...page, submissions: [complete, partial, { ...complete, isCompleted: false }],
  }], start, now), /changed/);
  const sameEmail = { ...complete, id: "repeat" };
  assert.equal(verifySubmissionPages([{
    ...page, submissions: [complete, partial, sameEmail],
    totalNumberOfSubmissionsPerFilter: { all: 3, completed: 2, partial: 1 },
  }], start, now).submissions.length, 3);
});

test("refuses truncated pagination, unreconciled totals and invalid records", () => {
  assert.throws(() => verifySubmissionPages([{ ...page, hasMore: true }], start, now), /pagination/);
  assert.throws(() => verifySubmissionPages([{
    ...page, totalNumberOfSubmissionsPerFilter: { all: 3, completed: 1, partial: 2 },
  }], start, now), /reconcile/);
  for (const changes of [
    { submittedAt: "" }, { submittedAt: "2026-07-31T23:00:00Z" },
    { submittedAt: "2026-10-09T23:00:00Z" }, { id: "" }, { id: "x".repeat(101) },
    { isCompleted: undefined }, { responses: undefined },
  ]) {
    assert.throws(() => verifySubmissionPages([{
      ...page, submissions: [{ ...complete, ...changes }, partial],
    } as typeof page], start, now), /invalid submission/);
  }
});

test("fetches every page and joins answers without leaking partials into completed matching", async () => {
  const requested: string[] = [];
  const history = await fetchTallySource(async path => {
    requested.push(path);
    const pageNumber = Number(new URL(path, "https://api.tally.so").searchParams.get("page"));
    return Response.json({
      ...page, page: pageNumber, hasMore: pageNumber === 1,
      submissions: pageNumber === 1 ? [complete] : [partial],
    });
  }, now);
  assert.equal(requested.length, 2);
  assert(requested.every(path => path.includes("filter=all") && path.includes("endDate=")));
  assert.equal(history.submissions.length, 1);
  assert.equal(history.submissions[0].id, "complete");
  assert.equal(history.records[0].referralSource, "AOP.ca");
  assert.equal(history.records[0].answers.find(answer => answer.question === "Referral source")?.answer, "[link omitted]");
  assert.equal(history.submissions[0].preference, "Andrea");
  assert.equal(history.weeks[0].assignments.Vikki, 1);
  assert.deepEqual(history.records.find((record) => record.id === "complete")?.answers, [
    { question: "Email", answer: "client@example.com" },
    { question: "Planner", answer: "Andrea Thompson" },
    { question: "Reference", answer: "A submitted link: [link omitted]" },
    { question: "Referral source", answer: "[link omitted]" },
  ]);
  assert.equal(history.records.find((record) => record.id === "partial")?.answers.length, 0);
  assert.deepEqual(countTallyRecords(history, "2026-10-05", "2026-10-09")?.total, 2);
  assert.equal(countTallyRecords(history, "2026-10-05", "2026-10-09")?.partial, 1);
  assert.equal(countTallyRecords(history, "2026-07-31", "2026-10-09"), null);
  assert.equal(countTallyRecords(history, "2026-10-05", "2026-10-12"), null);
  // 03:00 UTC on Oct 7 is Oct 6 in Toronto.
  assert.equal(countTallyRecords(history, "2026-10-06", "2026-10-07")?.partial, 1);
  assert.equal(countTallyRecords(history, "2026-10-07", "2026-10-08")?.partial, 0);
});

test("stores sanitized referral text only for mixed or uncategorized answers", async () => {
  const mixed = {
    ...complete,
    responses: [
      ...complete.responses.filter(response => response.questionId !== "referral"),
      { questionId: "referral", answer: "Google and Facebook; jane@example.com; 416-555-0199" },
    ],
  };
  const history = await fetchTallySource(async () => Response.json({
    ...page,
    totalNumberOfSubmissionsPerFilter: { all: 1, completed: 1, partial: 0 },
    submissions: [mixed],
  }), now);
  assert.equal(history.records[0].referralSource, "Multiple sources");
  assert.equal(history.records[0].referralSourceAnswer, "Google and Facebook; [email omitted]; [phone omitted]");
  const specific = await fetchTallySource(async () => Response.json({
    ...page,
    totalNumberOfSubmissionsPerFilter: { all: 1, completed: 1, partial: 0 },
    submissions: [complete],
  }), now);
  assert.equal(specific.records[0].referralSource, "AOP.ca");
  assert.equal(specific.records[0].referralSourceAnswer, undefined);
});

test("zero partials are valid only after full verification; empty and partial-only weeks work", async () => {
  const completedOnly = await fetchTallySource(async () => Response.json({
    ...page, submissions: [complete],
    totalNumberOfSubmissionsPerFilter: { all: 1, completed: 1, partial: 0 },
  }), now);
  assert.equal(countTallyRecords(completedOnly, "2026-10-05", "2026-10-09")?.partial, 0);
  const empty = await fetchTallySource(async () => Response.json({
    ...page, submissions: [],
    totalNumberOfSubmissionsPerFilter: { all: 0, completed: 0, partial: 0 },
  }), now);
  assert.equal(countTallyRecords(empty, "2026-10-05", "2026-10-09")?.total, 0);
  const partialOnly = await fetchTallySource(async () => Response.json({
    ...page, submissions: [partial],
    totalNumberOfSubmissionsPerFilter: { all: 1, completed: 0, partial: 1 },
  }), now);
  assert.equal(partialOnly.weeks[0].weekStart, "2026-10-05");
  assert.equal(partialOnly.weeks[0].completedSubmissions, 0);
  assert.equal(countTallyRecords(partialOnly, "2026-10-05", "2026-10-09")?.partial, 1);
});

test("source errors, missing pagination and changing totals fail explicitly", async () => {
  await assert.rejects(fetchTallySource(async () => new Response("Unauthorized", { status: 401 }), now), /401/);
  await assert.rejects(fetchTallySource(async () => Response.json({ submissions: [] }), now), /metadata/);
  await assert.rejects(fetchTallySource(async path => {
    const first = new URL(path, "https://api.tally.so").searchParams.get("page") === "1";
    return Response.json({
      ...page, page: first ? 1 : 2, hasMore: first,
      submissions: first ? [complete] : [partial],
      totalNumberOfSubmissionsPerFilter: first ? page.totalNumberOfSubmissionsPerFilter : { all: 3, completed: 1, partial: 2 },
    });
  }, now), /changed/);
});
