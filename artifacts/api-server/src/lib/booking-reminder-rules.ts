import { torontoDate } from "./tally-slack";
import type { TallySourceHistory } from "./tally-source";
import type { SubmissionBooking } from "./tally-matching";
import { consultationTypeFromRelationship } from "./consultation-types";

export const REMINDER_SENDER = "ea@moderncents.ca";
export function canApproveReminder(email: unknown): boolean {
  return typeof email === "string" && ["ea@moderncents.ca", "andrea@moderncents.ca"].includes(email.toLowerCase());
}
export const PLANNER_BOOKING_LINKS: Record<string, string> = {
  Andrea: "https://meeting.superadvisor.ai/scheduler-page/?configId=7e0ac457-5539-4dfe-9619-941c40c99984",
  Jennifer: "https://meeting.superadvisor.ai/scheduler-page/?configId=131a65d4-7e78-4c07-b087-558bba183bbf",
  Vikki: "https://meeting.superadvisor.ai/scheduler-page/?configId=24b08edc-2c02-49c8-9696-a74923a74466",
  Shay: "https://meeting.superadvisor.ai/scheduler-page/?configId=ad2f7956-883e-4840-a644-f34c6d709728",
};

/** One calendar month, clamping month ends, in Toronto calendar dates. */
export function initialReminderScope(now: Date): string {
  const [year, month, day] = torontoDate(now.toISOString()).split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, month - 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 2, Math.min(day, lastDay))).toISOString().slice(0, 10);
}

export function buildReminderCandidate(
  history: Pick<TallySourceHistory, "records" | "submissions">,
  id: string,
  matches: Map<string, SubmissionBooking>,
  scopeStart: string,
  now = new Date(),
) {
  const record = history.records.find(record => record.id === id);
  if (!record || !record.completed) return null;
  // Ad hoc scheduling requires different links and is not authorized for this
  // complimentary-reminder workflow, including already-prepared draft sends.
  if (record.consultationType === "ad_hoc" || record.answers.some(answer =>
    answer.question === "Relationship" &&
    consultationTypeFromRelationship(answer.answer) === "ad_hoc")) return null;
  const timestamp = Date.parse(record.submittedAt);
  if (torontoDate(record.submittedAt) < scopeStart || !Number.isFinite(timestamp) ||
      now.getTime() - timestamp < 24 * 60 * 60 * 1000) return null;
  if (matches.get(id)?.bookingStatus !== "no_verified_match") return null;
  const identity = history.submissions.find(submission => submission.id === id);
  const recipient = identity?.email;
  // Header-safe, single external identity. Matching excludes repeated source emails.
  if (!recipient || recipient.length > 254 || /[\u0000-\u0020\u007f<>]/.test(recipient) ||
      recipient.toLowerCase().endsWith("@moderncents.ca") ||
      !/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(recipient)) return null;
  const planner = PLANNER_BOOKING_LINKS[record.assignment] ? record.assignment
    : PLANNER_BOOKING_LINKS[record.preference] ? record.preference : null;
  if (!planner) return null;
  const firstName = record.answers.find(answer => answer.question === "Name")?.answer
    .normalize("NFKC").replace(/[\u0000-\u001f\u007f]/g, " ").trim().split(/\s+/)[0]?.slice(0, 50);
  return {
    submittedAt: new Date(record.submittedAt),
    planner, recipient,
    subject: "Your Modern Cents consultation",
    body: `${firstName ? `Hi ${firstName},` : "Hello,"}

Thank you for reaching out to Modern Cents. If you haven’t booked your complimentary consultation yet, you can choose a time with ${planner} here:

${PLANNER_BOOKING_LINKS[planner]}

If you’ve already booked, no further action is needed. If you need help booking or no longer wish to arrange a consultation, just reply to this email.

Sincerely,
The Modern Cents team`,
  };
}
