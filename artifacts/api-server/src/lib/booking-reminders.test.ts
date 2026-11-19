import test, { after, afterEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { db, pool, bookingRemindersTable as reminders } from "@workspace/db";
import { TALLY_FORM_ID } from "./tally-source";
import {
  editReminder, getReminder, listReminders, reconcileReminder, reminderSettings,
  reviewReminder, sendReminder, type ReminderSnapshot,
} from "./booking-reminders";

if (process.env.NODE_ENV === "production") throw new Error("These tests only run against the development database");
const ids: string[] = [];
afterEach(async () => {
  if (ids.length) await db.delete(reminders).where(and(eq(reminders.formId, TALLY_FORM_ID), inArray(reminders.submissionId, ids.splice(0))));
});
after(async () => { await pool.end(); });

async function fixture() {
  await reminderSettings();
  const id = `test-reminder-${randomUUID()}`;
  ids.push(id);
  const at = new Date(Date.now() - 48 * 60 * 60_000);
  const [row] = await db.insert(reminders).values({
    formId: TALLY_FORM_ID, submissionId: id, submittedAt: at, planner: "Andrea",
    recipient: "test@example.invalid", subject: "Test consultation",
    body: "Test only. Sincerely, Modern Cents", messageToken: randomUUID(), status: "draft", updatedAt: new Date(),
  }).returning();
  const snapshot: ReminderSnapshot = {
    history: {
      records: [{ id, submittedAt: at.toISOString(), completed: true, preference: "Andrea", assignment: "Andrea", referralSource: "Other", answers: [] }],
      submissions: [{ id, submittedAt: at.toISOString(), weekStart: at.toISOString().slice(0, 10), email: row.recipient, preference: "Andrea", assignment: "Andrea" }],
    },
    matches: new Map([[id, { bookingStatus: "no_verified_match", meetingAt: null, meetingPlanner: null }]]),
  };
  return { row, snapshot, dependencies: { snapshot: async () => snapshot } };
}

test("list summaries exclude contact/message content; optimistic edits reject stale versions", async () => {
  const { row } = await fixture();
  const page = await listReminders(1, "all", false);
  const summary = page.records.find(item => item.id === row.submissionId)!;
  assert.ok(summary);
  assert.equal("recipient" in summary, false);
  assert.equal("subject" in summary, false);
  assert.equal("body" in summary, false);
  const updated = await editReminder(row.submissionId, { subject: "Changed", body: "Changed safely", updatedAt: row.updatedAt.toISOString() });
  assert.equal(updated.subject, "Changed");
  await assert.rejects(editReminder(row.submissionId, { subject: "Stale", body: "Stale", updatedAt: row.updatedAt.toISOString() }), { status: 409 });
  assert.equal((await getReminder(row.submissionId)).subject, "Changed");
});

test("concurrent approval sends once; confirmed sent messages cannot be sent again", async () => {
  const { row, dependencies } = await fixture();
  let calls = 0;
  const deps = { ...dependencies, deliver: async () => { calls++; return { status: "sent" as const, gmailMessageId: "fake-confirmed-id" }; } };
  const outcomes = await Promise.allSettled([
    sendReminder(row.submissionId, row.updatedAt.toISOString(), deps),
    sendReminder(row.submissionId, row.updatedAt.toISOString(), deps),
  ]);
  assert.equal(outcomes.filter(outcome => outcome.status === "fulfilled").length, 1);
  assert.equal(calls, 1);
  const sent = await getReminder(row.submissionId);
  assert.equal(sent.status, "sent");
  assert.ok(sent.sentAt);
  await assert.rejects(sendReminder(row.submissionId, sent.updatedAt.toISOString(), deps), { status: 409 });
  assert.equal(calls, 1);
});

test("a booking found in the final recheck blocks the draft without contacting Gmail", async () => {
  const { row, snapshot, dependencies } = await fixture();
  snapshot.matches.set(row.submissionId, { bookingStatus: "verified_booked", meetingAt: new Date().toISOString(), meetingPlanner: "Andrea" });
  let calls = 0;
  await assert.rejects(sendReminder(row.submissionId, row.updatedAt.toISOString(), {
    ...dependencies, deliver: async () => { calls++; return { status: "sent", gmailMessageId: "fake" }; },
  }), { status: 409 });
  assert.equal(calls, 0);
  assert.equal((await getReminder(row.submissionId)).status, "blocked");
});

test("source failure prevents sending and does not turn unknown booking status into no booking", async () => {
  const { row } = await fixture();
  let calls = 0;
  await assert.rejects(sendReminder(row.submissionId, row.updatedAt.toISOString(), {
    snapshot: async () => { throw new Error("calendar unavailable"); },
    deliver: async () => { calls++; return { status: "sent", gmailMessageId: "fake" }; },
  }));
  assert.equal(calls, 0);
  assert.equal((await getReminder(row.submissionId)).status, "draft");
});

test("uncertain responses cannot be retried or restored; read-only reconciliation can confirm sent", async () => {
  const { row, dependencies } = await fixture();
  let calls = 0;
  const deps = { ...dependencies, deliver: async () => { calls++; return { status: "uncertain" as const }; } };
  const unknown = await sendReminder(row.submissionId, row.updatedAt.toISOString(), deps);
  assert.equal(unknown.status, "uncertain");
  assert.equal(unknown.sentAt, null);
  await assert.rejects(sendReminder(row.submissionId, unknown.updatedAt.toISOString(), deps), { status: 409 });
  await assert.rejects(reviewReminder(row.submissionId, { action: "restore", updatedAt: unknown.updatedAt.toISOString() }), { status: 409 });
  const unresolved = await reconcileReminder(row.submissionId, async () => null);
  assert.equal(unresolved.status, "uncertain");
  const settled = await reconcileReminder(row.submissionId, async () => ({ gmailMessageId: "fake-reconciled", sentAt: new Date() }));
  assert.equal(settled.status, "sent");
  assert.equal(calls, 1);
});

test("Gmail rejection remains unsent and rapid repeated approval is limited", async () => {
  const { row, dependencies } = await fixture();
  let calls = 0;
  const reason = "Gmail denied permission to send. Check the integration's send permission and Google Workspace restrictions.";
  const deps = { ...dependencies, deliver: async () => { calls++; return { status: "rejected" as const, reason }; } };
  const rejected = await sendReminder(row.submissionId, row.updatedAt.toISOString(), deps);
  assert.equal(rejected.status, "draft");
  assert.equal(rejected.sentAt, null);
  assert.equal(rejected.attemptCount, 1);
  assert.equal(rejected.reason, reason);
  await assert.rejects(sendReminder(row.submissionId, rejected.updatedAt.toISOString(), deps), { status: 429 });
  assert.equal(calls, 1);
});

test("three failed attempts lock a reminder without another Gmail request or claiming disconnection", async () => {
  const { row, dependencies } = await fixture();
  await db.update(reminders).set({
    attemptCount: 3, attemptedAt: new Date(Date.now() - 120_000),
  }).where(eq(reminders.submissionId, row.submissionId));
  let calls = 0;
  await assert.rejects(sendReminder(row.submissionId, row.updatedAt.toISOString(), {
    ...dependencies, deliver: async () => { calls++; return { status: "rejected" as const }; },
  }), (error: unknown) => {
    assert.ok(error instanceof Error);
    assert.match(error.message, /app safety limit, not evidence that Gmail disconnected/);
    return true;
  });
  assert.equal(calls, 0);
});
