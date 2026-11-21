import test from "node:test";
import assert from "node:assert/strict";
import { buildFollowUpCandidate, buildPartialFollowUpCandidate, buildReminderCandidate, initialReminderScope, PLANNER_BOOKING_LINKS } from "./booking-reminder-rules";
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

test("retired planner assignments cannot receive new booking reminders or routing fallback", () => {
  const { history, matches } = fixture();
  history.records[0].assignment = "Jennifer";
  history.records[0].preference = "Andrea";
  assert.equal(buildReminderCandidate(history, "test", matches, "2026-10-13", now), null);
  assert.equal(PLANNER_BOOKING_LINKS.Jennifer, undefined);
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

test("partial submissions get a distinct planner-neutral message after 24 hours", () => {
  const { history, matches } = fixture();
  history.records.push({
    id: "partial", submittedAt: "2026-11-11T16:00:00Z", completed: false,
    preference: "Missing preference", assignment: "Unassigned", referralSource: "Other" as const,
    answers: [{ question: "Email", answer: "partial@example.invalid" }],
  });
  const draft = buildPartialFollowUpCandidate(history, "partial", "2026-10-13", now);
  assert.ok(draft);
  assert.equal(draft.kind, "partial");
  assert.equal(draft.planner, "Unassigned");
  assert.equal(draft.recipient, "partial@example.invalid");
  assert.match(draft.body, /did not get to the stage of being assigned a planner/);
  assert.match(draft.body, /Please reply if you would like to be matched/);
  assert.ok(draft.body.includes("Sincerely,"));
  assert.ok(!draft.body.includes("meeting.superadvisor.ai"));
  assert.equal(buildFollowUpCandidate(history, "partial", matches, "2026-10-13", now)?.kind, "partial");
});

test("partial follow-ups require an aged, unique, valid email and no assigned planner", () => {
  const { history } = fixture();
  const partial = {
    id: "partial", submittedAt: "2026-11-11T16:00:00Z", completed: false,
    preference: "Missing preference", assignment: "Unassigned", referralSource: "Other" as const,
    answers: [{ question: "Email", answer: "partial@example.invalid" }],
  };
  history.records.push(partial);
  assert.ok(buildPartialFollowUpCandidate(history, "partial", "2026-10-13", now));
  partial.submittedAt = "2026-11-12T16:00:01Z";
  assert.equal(buildPartialFollowUpCandidate(history, "partial", "2026-10-13", now), null);
  partial.submittedAt = "2026-11-11T16:00:00Z";
  partial.answers[0].answer = "invalid";
  assert.equal(buildPartialFollowUpCandidate(history, "partial", "2026-10-13", now), null);
  partial.answers[0].answer = "partial@example.invalid";
  partial.assignment = "Andrea";
  assert.equal(buildPartialFollowUpCandidate(history, "partial", "2026-10-13", now), null);
  partial.assignment = "Unassigned";
  partial.submittedAt = "2026-10-12T16:00:00Z";
  assert.equal(buildPartialFollowUpCandidate(history, "partial", "2026-10-13", now), null);
  partial.submittedAt = "2026-11-11T16:00:00Z";
  history.records.push({
    ...partial, id: "duplicate", completed: true,
  });
  assert.equal(buildPartialFollowUpCandidate(history, "partial", "2026-10-13", now), null);
});

test("partial ad hoc requests do not receive planner-matching follow-ups", () => {
  const { history } = fixture();
  history.records.push({
    id: "partial-ad-hoc", submittedAt: "2026-11-11T16:00:00Z", completed: false,
    preference: "Missing preference", assignment: "Unassigned", referralSource: "Other",
    consultationType: "ad_hoc",
    answers: [{ question: "Email", answer: "adhoc@example.invalid" }],
  });
  assert.equal(buildPartialFollowUpCandidate(history, "partial-ad-hoc", "2026-10-13", now), null);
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
  const result = await sendReminderEmail(mail, call);
  assert.equal(result.status, "rejected");
  assert.ok("reason" in result && result.reason?.includes("not ea@moderncents.ca"));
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
