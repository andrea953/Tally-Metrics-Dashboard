import test from "node:test";
import assert from "node:assert/strict";
import { buildReminderCandidate, initialReminderScope, PLANNER_BOOKING_LINKS } from "./booking-reminder-rules";
import { matchSubmissionBookings, type SubmissionBooking } from "./tally-matching";
import type { TallySourceHistory } from "./tally-source";
import { encodeReminderEmail, findSentReminder, reminderMessageId, sendReminderEmail, type GmailRequest } from "./booking-reminder-gmail";

const now = new Date("2026-11-13T16:00:00Z");
const token = "00000000-0000-4000-a000-000000000001";
function fixture() {
  const history: Pick<TallySourceHistory, "records" | "submissions"> = {
    records: [{
      id: "test", submittedAt: "2026-11-11T16:00:00Z", completed: true,
      preference: "Vikki", assignment: "Andrea", referralSource: "Referral",
      answers: [{ question: "Name", answer: "Sample Person" }],
    }],
    submissions: [{
      id: "test", submittedAt: "2026-11-11T16:00:00Z", weekStart: "2026-11-09",
      email: "sample@example.invalid", preference: "Vikki", assignment: "Andrea",
    }],
  };
  const matches = new Map<string, SubmissionBooking>([["test", {
    bookingStatus: "no_verified_match", meetingAt: null, meetingPlanner: null,
  }]]);
  return { history, matches };
}
const mail = { recipient: "sample@example.invalid", subject: "Your consultation", body: "Hello,\n\nSincerely,\nThe Modern Cents team", messageToken: token };

test("historical scope is one Toronto calendar month, including month-end clamping", () => {
  assert.equal(initialReminderScope(now), "2026-10-13");
  assert.equal(initialReminderScope(new Date("2026-03-31T15:00:00Z")), "2026-02-28");
  assert.equal(initialReminderScope(new Date("2024-03-31T15:00:00Z")), "2024-02-29");
  assert.equal(initialReminderScope(new Date("2026-01-15T15:00:00Z")), "2025-12-15");
  assert.equal(initialReminderScope(new Date("2026-11-01T02:00:00Z")), "2026-09-30");
});

test("assigned planner wins; preference is fallback; unknown planners are not guessed", () => {
  const { history, matches } = fixture();
  const draft = buildReminderCandidate(history, "test", matches, "2026-10-13", now)!;
  assert.equal(draft.planner, "Andrea");
  assert.ok(draft.body.includes(PLANNER_BOOKING_LINKS.Andrea));
  assert.ok(draft.body.includes("Hi Sample,"));
  assert.ok(draft.body.includes("Sincerely,"));
  assert.ok(!draft.body.includes("Best,"));
  history.records[0].assignment = "Unassigned";
  assert.equal(buildReminderCandidate(history, "test", matches, "2026-10-13", now)?.planner, "Vikki");
  history.records[0].preference = "No preference";
  assert.equal(buildReminderCandidate(history, "test", matches, "2026-10-13", now), null);
});

test("24-hour threshold, completed status, scope and verified identity are mandatory", () => {
  const { history, matches } = fixture();
  history.records[0].submittedAt = "2026-11-12T16:00:01Z";
  assert.equal(buildReminderCandidate(history, "test", matches, "2026-10-13", now), null);
  history.records[0].submittedAt = "2026-11-12T16:00:00Z";
  assert.ok(buildReminderCandidate(history, "test", matches, "2026-10-13", now));
  history.records[0].completed = false;
  assert.equal(buildReminderCandidate(history, "test", matches, "2026-10-13", now), null);
  history.records[0].completed = true;
  assert.equal(buildReminderCandidate(history, "test", matches, "2026-11-13", now), null);
  for (const email of [null, "bad", "a@example.invalid\r\nBcc: injected@example.invalid", "ea@moderncents.ca", "a\u0000b@example.invalid"]) {
    history.submissions[0].email = email;
    assert.equal(buildReminderCandidate(history, "test", matches, "2026-10-13", now), null);
  }
});

test("booked, ambiguous, calendar-unavailable and repeated-email submissions never receive drafts", () => {
  const { history, matches } = fixture();
  for (const bookingStatus of ["verified_booked", "not_verifiable", "calendar_unavailable", "partial_submission"] as const) {
    matches.set("test", { bookingStatus, meetingAt: null, meetingPlanner: null });
    assert.equal(buildReminderCandidate(history, "test", matches, "2026-10-13", now), null);
  }
  history.submissions.push({ ...history.submissions[0], id: "duplicate" });
  assert.equal(buildReminderCandidate(history, "test", matchSubmissionBookings(history.submissions, []), "2026-10-13", now), null);
  assert.equal(buildReminderCandidate(history, "test", matchSubmissionBookings(history.submissions), "2026-10-13", now), null);
});

test("MIME is plain text, UTF-8, stable-ID and header-injection safe", () => {
  const raw = Buffer.from(encodeReminderEmail({ ...mail, subject: "Consultation — " + "é".repeat(90) }), "base64url").toString("utf8");
  assert.ok(raw.includes("From: ea@moderncents.ca\r\n"));
  assert.ok(raw.includes(`Message-ID: ${reminderMessageId(token)}\r\n`));
  assert.ok(raw.includes('Content-Type: text/plain; charset="UTF-8"'));
  assert.equal(Buffer.from(raw.split("\r\n\r\n")[1].replace(/\r\n/g, ""), "base64").toString("utf8"), mail.body.replace(/\n/g, "\r\n"));
  for (const change of [
    { recipient: "a@example.invalid\r\nBcc: bad@example.invalid" },
    { subject: "hello\r\nBcc: bad@example.invalid" },
    { subject: "\u0000bad" }, { messageToken: "not-a-uuid" }, { body: "" },
  ]) assert.throws(() => encodeReminderEmail({ ...mail, ...change }));
});

test("wrong mailbox never reaches the Gmail send endpoint", async () => {
  let posts = 0;
  const call: GmailRequest = async (_path, options) => {
    if (options?.method === "POST") posts++;
    return Response.json({ emailAddress: "wrong@example.invalid" });
  };
  assert.deepEqual(await sendReminderEmail(mail, call), { status: "rejected" });
  assert.equal(posts, 0);
});

test("Gmail acceptance, rejection and lost responses are distinct and never retried automatically", async () => {
  for (const outcome of ["ok", "400", "408", "500", "timeout", "missing-id"] as const) {
    let posts = 0;
    const call: GmailRequest = async (path) => {
      if (path.endsWith("/profile")) return Response.json({ emailAddress: "ea@moderncents.ca" });
      posts++;
      if (outcome === "timeout") throw new Error("response lost");
      if (outcome === "ok") return Response.json({ id: "mock-id" });
      if (outcome === "missing-id") return Response.json({});
      return Response.json({}, { status: Number(outcome) });
    };
    const result = await sendReminderEmail(mail, call);
    assert.equal(result.status, outcome === "ok" ? "sent" : outcome === "400" ? "rejected" : "uncertain");
    assert.equal(posts, 1);
  }
});

test("Sent reconciliation only reads; verifies exact message ID and SENT label", async () => {
  let reads = 0;
  const call: GmailRequest = async (path, options) => {
    assert.equal(options?.method, "GET");
    reads++;
    if (path.endsWith("/profile")) return Response.json({ emailAddress: "ea@moderncents.ca" });
    if (path.includes("messages?")) return Response.json({ messages: [{ id: "sent-id" }] });
    return Response.json({ labelIds: ["SENT"], internalDate: String(now.getTime()), payload: { headers: [
      { name: "Message-ID", value: reminderMessageId(token) },
    ] } });
  };
  assert.deepEqual(await findSentReminder(token, call), { gmailMessageId: "sent-id", sentAt: now });
  assert.equal(reads, 3);
});
