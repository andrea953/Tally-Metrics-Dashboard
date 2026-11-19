import { randomUUID } from "node:crypto";
import { and, count, desc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { db, bookingRemindersTable as reminders, bookingReminderSettingsTable as settings, type BookingReminderRow } from "@workspace/db";
import { addDays, torontoDate } from "./tally-slack";
import { getTallySourceHistory, TALLY_FORM_ID, type TallySourceHistory } from "./tally-source";
import { getTallyCalendarHistory } from "./tally-calendar";
import { matchSubmissionBookings, type SubmissionBooking } from "./tally-matching";
import { buildFollowUpCandidate, countSubmissionEmails, initialReminderScope, REMINDER_SENDER } from "./booking-reminder-rules";
import { encodeReminderEmail, findSentReminder, sendReminderEmail } from "./booking-reminder-gmail";
import { logger } from "./logger";

export class ReminderActionError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
const key = (id: string) => and(eq(reminders.formId, TALLY_FORM_ID), eq(reminders.submissionId, id));

export async function reminderSettings() {
  await db.insert(settings).values({ id: "default", scopeStart: initialReminderScope(new Date()) }).onConflictDoNothing();
  const [row] = await db.select().from(settings).where(eq(settings.id, "default"));
  return row;
}

export type ReminderSnapshot = {
  history: Pick<TallySourceHistory, "records" | "submissions">;
  matches: Map<string, SubmissionBooking>;
};
async function sourceSnapshot(fresh = false): Promise<ReminderSnapshot> {
  const token = fresh ? String(Date.now()) : undefined;
  const history = await getTallySourceHistory(token);
  const calendar = await getTallyCalendarHistory(addDays(torontoDate(new Date().toISOString()), 90), token);
  return { history, matches: matchSubmissionBookings(history.submissions, calendar.records) };
}

export async function getReminder(id: string) {
  const [row] = await db.select().from(reminders).where(key(id));
  if (!row) throw new ReminderActionError(404, "Reminder not found. Prepare eligible drafts first.");
  return row;
}

export function reminderSummary(row: BookingReminderRow) {
  return {
    id: row.submissionId, submittedAt: row.submittedAt.toISOString(), planner: row.planner,
    kind: row.kind,
    status: row.status, updatedAt: row.updatedAt.toISOString(),
    sentAt: row.sentAt?.toISOString() ?? null, reason: row.reason,
  };
}
export function reminderDetails(row: BookingReminderRow, canApprove: boolean) {
  return {
    ...reminderSummary(row), recipient: row.recipient, sender: REMINDER_SENDER,
    subject: row.subject, body: row.body, canApprove,
  };
}

export async function listReminders(page: number, status: string, canApprove: boolean) {
  const config = await reminderSettings();
  const counts = await db.select({ status: reminders.status, total: count() }).from(reminders)
    .where(eq(reminders.formId, TALLY_FORM_ID)).groupBy(reminders.status);
  const totals = new Map(counts.map(row => [row.status, row.total]));
  const condition = and(eq(reminders.formId, TALLY_FORM_ID),
    status === "all" ? undefined : status === "uncertain"
      ? inArray(reminders.status, ["uncertain", "sending"]) : eq(reminders.status, status));
  const [total] = await db.select({ count: count() }).from(reminders).where(condition);
  const rows = await db.select().from(reminders).where(condition)
    .orderBy(desc(reminders.submittedAt), desc(reminders.submissionId)).limit(20).offset((page - 1) * 20);
  return {
    records: rows.map(reminderSummary), total: total.count, page, pageSize: 20,
    scopeStart: config.scopeStart, draftCount: totals.get("draft") ?? 0, sentCount: totals.get("sent") ?? 0,
    uncertainCount: (totals.get("uncertain") ?? 0) + (totals.get("sending") ?? 0),
    lastPreparedAt: config.lastPreparedAt?.toISOString() ?? null,
    preparationUnavailable: config.preparationUnavailable, canApprove,
  };
}

let preparing: Promise<{ prepared: number }> | undefined;
export function prepareReminders(): Promise<{ prepared: number }> {
  if (preparing) return preparing;
  preparing = prepare().finally(() => { preparing = undefined; });
  return preparing;
}

async function prepare() {
  const config = await reminderSettings();
  try {
    const { history, matches } = await sourceSnapshot();
    const emailCounts = countSubmissionEmails(history.records);
    const checkedAt = new Date();
    const existing = await db.select().from(reminders).where(eq(reminders.formId, TALLY_FORM_ID));
    const existingIds = new Set(existing.map(row => row.submissionId));
    // Revoke stale drafts, but never modify an in-flight or confirmed sent email.
    for (const row of existing.filter(row => row.status === "draft")) {
      const candidate = buildFollowUpCandidate(history, row.submissionId, matches, config.scopeStart, checkedAt, emailCounts);
      if (!candidate || candidate.kind !== row.kind || candidate.recipient !== row.recipient || candidate.planner !== row.planner) {
        await db.update(reminders).set({
          status: "blocked", reason: "Booking, identity, or planner changed. Restore only after checking eligibility.", updatedAt: new Date(),
        }).where(and(key(row.submissionId), eq(reminders.status, "draft"), eq(reminders.updatedAt, row.updatedAt)));
      }
    }
    let prepared = 0;
    for (const record of history.records) {
      if (existingIds.has(record.id)) continue;
      const candidate = buildFollowUpCandidate(history, record.id, matches, config.scopeStart, checkedAt, emailCounts);
      if (!candidate) continue;
      const rows = await db.insert(reminders).values({
        formId: TALLY_FORM_ID, submissionId: record.id, ...candidate,
        messageToken: randomUUID(), status: "draft", updatedAt: new Date(),
      }).onConflictDoNothing().returning({ id: reminders.submissionId });
      prepared += rows.length;
      if (prepared >= 200) break;
    }
    // A crashed in-flight send is uncertain, never automatically retried.
    await db.update(reminders).set({ status: "uncertain", reason: "Sending was interrupted. Check Sent before taking further action.", updatedAt: new Date() })
      .where(and(eq(reminders.status, "sending"), lt(reminders.attemptedAt, new Date(Date.now() - 5 * 60_000))));
    // Minimize retained email content. Keep status/counts and source ID for audit.
    const expired = await db.select({ id: reminders.submissionId, status: reminders.status }).from(reminders)
      .where(and(eq(reminders.formId, TALLY_FORM_ID), lt(reminders.updatedAt, new Date(Date.now() - 90 * 86_400_000))));
    for (const row of expired) {
      await db.update(reminders).set({
        recipient: null, subject: null, body: null,
        status: row.status === "draft" ? "dismissed" : row.status,
        reason: "Email content removed after 90 days.", updatedAt: new Date(),
      }).where(key(row.id));
    }
    await db.update(settings).set({ lastPreparedAt: new Date(), preparationUnavailable: false }).where(eq(settings.id, "default"));
    return { prepared };
  } catch (error) {
    await db.update(settings).set({ preparationUnavailable: true }).where(eq(settings.id, "default"));
    throw error;
  }
}

export async function editReminder(id: string, input: { subject: string; body: string; updatedAt: string }) {
  if (/[\u0000-\u001f\u007f]/.test(input.subject) || !input.subject.trim() || !input.body.trim()) {
    throw new ReminderActionError(400, "Enter a subject and message without header control characters.");
  }
  const [row] = await db.update(reminders).set({
    subject: input.subject, body: input.body, updatedAt: new Date(),
  }).where(and(key(id), eq(reminders.status, "draft"), eq(reminders.updatedAt, new Date(input.updatedAt)))).returning();
  if (!row) throw new ReminderActionError(409, "This draft changed. Refresh it before editing or sending.");
  return row;
}

export async function reviewReminder(id: string, input: { action: "dismiss" | "restore"; updatedAt: string }) {
  const current = await getReminder(id);
  if (!["draft", "blocked", "dismissed"].includes(current.status)) {
    throw new ReminderActionError(409, "A sent or uncertain reminder cannot be restored or dismissed.");
  }
  let values: Partial<BookingReminderRow> = { status: "dismissed", reason: "Dismissed by the team.", updatedAt: new Date() };
  if (input.action === "restore") {
    const config = await reminderSettings();
    const { history, matches } = await sourceSnapshot(true);
    const candidate = buildFollowUpCandidate(history, id, matches, config.scopeStart);
    if (!candidate) throw new ReminderActionError(409, "This submission is no longer eligible for a follow-up.");
    values = { ...candidate, status: "draft", reason: null, updatedAt: new Date() };
  }
  const [row] = await db.update(reminders).set(values).where(and(key(id),
    eq(reminders.status, current.status), eq(reminders.updatedAt, new Date(input.updatedAt)))).returning();
  if (!row) throw new ReminderActionError(409, "This reminder changed. Refresh before reviewing.");
  return row;
}

export async function sendReminder(id: string, updatedAt: string, dependencies: {
  snapshot?: typeof sourceSnapshot;
  deliver?: typeof sendReminderEmail;
} = {}) {
  const current = await getReminder(id);
  if (current.status !== "draft" || current.updatedAt.toISOString() !== updatedAt) {
    throw new ReminderActionError(409, "This draft changed or has already been processed. Refresh before sending.");
  }
  const config = await reminderSettings();
  const { history, matches } = await (dependencies.snapshot ?? sourceSnapshot)(true);
  const candidate = buildFollowUpCandidate(history, id, matches, config.scopeStart);
  if (!candidate || candidate.kind !== current.kind || candidate.recipient !== current.recipient || candidate.planner !== current.planner) {
    await db.update(reminders).set({ status: "blocked", reason: "Eligibility changed. No message sent.", updatedAt: new Date() })
      .where(and(key(id), eq(reminders.status, "draft"), eq(reminders.updatedAt, current.updatedAt)));
    throw new ReminderActionError(409, "Booking or submission details changed. No email was sent.");
  }
  if (!current.recipient || !current.subject || !current.body) throw new ReminderActionError(409, "Draft content is unavailable.");
  if (current.attemptCount >= 3) throw new ReminderActionError(429,
    "This reminder is locked after three send attempts, including unsuccessful attempts. This is an app safety limit, not evidence that Gmail disconnected. No new send request was made. Ask the app administrator to review the earlier failures before any reset.");
  if (current.attemptedAt && Date.now() - current.attemptedAt.getTime() < 60_000) {
    throw new ReminderActionError(429, "Wait a minute before approving another attempt.");
  }
  encodeReminderEmail({ recipient: current.recipient, subject: current.subject, body: current.body, messageToken: current.messageToken });
  const claimed = await db.transaction(async tx => {
    await tx.execute(sql`select pg_advisory_xact_lock(71429061)`);
    const [recent] = await tx.select({ count: count() }).from(reminders)
      .where(gte(reminders.attemptedAt, new Date(Date.now() - 24 * 60 * 60_000)));
    if (recent.count >= 50) throw new ReminderActionError(429, "The limit of 50 reminders per 24 hours has been reached.");
    const [row] = await tx.update(reminders).set({ status: "sending", attemptedAt: new Date(), attemptCount: sql`${reminders.attemptCount} + 1`, updatedAt: new Date(), reason: null })
      .where(and(key(id), eq(reminders.status, "draft"), eq(reminders.updatedAt, current.updatedAt))).returning();
    return row;
  });
  if (!claimed) throw new ReminderActionError(409, "This draft is already being processed.");
  const result = await (dependencies.deliver ?? sendReminderEmail)({
    recipient: current.recipient, subject: current.subject, body: current.body, messageToken: current.messageToken,
  });
  const values = result.status === "sent"
    ? { status: "sent", gmailMessageId: result.gmailMessageId, sentAt: new Date(), reason: null }
    : result.status === "rejected"
      ? { status: "draft", reason: result.reason ?? "The email request was rejected. Check the diagnostic logs before approving again." }
      : { status: "uncertain", reason: result.reason ?? "Gmail may have sent this message. Check Sent; do not retry." };
  const [row] = await db.update(reminders).set({ ...values, updatedAt: new Date() })
    .where(and(key(id), eq(reminders.status, "sending"))).returning();
  // A failed DB write after Gmail acceptance leaves 'sending', which is reconciled, never retried.
  if (!row) throw new ReminderActionError(503, "Send status could not be confirmed. Do not retry; check Sent.");
  return row;
}

export async function reconcileReminder(id: string, find = findSentReminder) {
  const current = await getReminder(id);
  if (current.status !== "uncertain" && current.status !== "sending") return current;
  const found = await find(current.messageToken);
  if (!found) return current;
  const [row] = await db.update(reminders).set({
    ...found, status: "sent", reason: null, updatedAt: new Date(),
  }).where(and(key(id), inArray(reminders.status, ["uncertain", "sending"]))).returning();
  return row ?? getReminder(id);
}

export async function sentReminderCount(start: string, end: string, planner = "all") {
  const rows = await db.select({ sentAt: reminders.sentAt }).from(reminders)
    .where(and(eq(reminders.formId, TALLY_FORM_ID), eq(reminders.status, "sent"),
      planner === "all" ? undefined : eq(reminders.planner, planner)));
  return rows.filter(row => row.sentAt && torontoDate(row.sentAt.toISOString()) >= start && torontoDate(row.sentAt.toISOString()) < end).length;
}

export function startReminderPreparation() {
  const run = () => { void prepareReminders().then(result => {
    logger.info({ prepared: result.prepared }, "Booking reminder draft preparation finished");
  }).catch(error => {
    logger.warn({ code: error instanceof Error ? error.name : "UnknownError" }, "Booking reminder preparation unavailable; no emails sent");
  }); };
  setTimeout(run, 5000).unref();
  setInterval(run, 15 * 60_000).unref();
}
