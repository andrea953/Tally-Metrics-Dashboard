import type { CalendarConsultationKind, SourcedCalendarEvent } from "./tally-calendar";
import { canonicalConsultations } from "./tally-calendar";

/** Private, server-only identity records. Never serialize these to an API or disk. */
export type TallySubmission = {
  id: string;
  submittedAt: string;
  weekStart: string;
  email: string | null;
  preference: string;
  assignment?: string;
};

export function normalizeClientEmail(value?: string): string | null {
  const text = (value ?? "").trim();
  const link = text.match(/^<mailto:([^|>]+)(?:\|[^>]+)?>$/i);
  const email = (link?.[1] ?? text).trim().toLowerCase();
  // No name extraction, plus-tag stripping, or provider-specific alias guessing.
  if (!/^[^\s<>@,;]+@[^\s<>@,;]+\.[^\s<>@,;]+$/.test(email)) return null;
  if (email.endsWith("@moderncents.ca")) return null;
  return email;
}

export type SubmissionMatching = {
  eligibleSubmissions: number;
  excludedSubmissions: number;
  matchedSubmissions: number | null;
  withoutVerifiedMatch: number | null;
  conversionRate: number | null;
  byPreference: Record<string, number> | null;
  eligibleByPreference: Record<string, number>;
  matchedByReferralSource: Record<string, number> | null;
  eligibleByReferralSource: Record<string, number>;
  missingIdentityEvents: number;
  ambiguousIdentityEvents: number;
};

const torontoDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export type SubmissionBookingStatus =
  | "verified_booked"
  | "no_verified_match"
  | "not_verifiable"
  | "calendar_unavailable"
  | "partial_submission";

export type SubmissionBooking = {
  bookingStatus: SubmissionBookingStatus;
  meetingAt: string | null;
  meetingPlanner: string | null;
};

/**
 * Return only verified booking metadata keyed by submission ID. Client emails,
 * calendar event IDs, and event titles remain server-side.
 */
export function matchSubmissionBookings(
  submissions: TallySubmission[],
  records?: SourcedCalendarEvent[],
  kind: CalendarConsultationKind = "complimentary",
): Map<string, SubmissionBooking> {
  const results = new Map<string, SubmissionBooking>();
  if (!records) {
    for (const submission of submissions) {
      results.set(submission.id, {
        bookingStatus: "calendar_unavailable",
        meetingAt: null,
        meetingPlanner: null,
      });
    }
    return results;
  }

  const emailCounts = new Map<string, number>();
  for (const submission of submissions) {
    if (submission.email) {
      emailCounts.set(submission.email, (emailCounts.get(submission.email) ?? 0) + 1);
    }
  }

  const eventsByEmail = new Map<string, Array<{ at: number; planner: string | null }>>();
  for (const { event, planner, identitySupported } of canonicalConsultations(records, kind)) {
    if (!identitySupported || event.attendeesOmitted || !event.attendees?.length ||
        event.attendees.some(attendee => !attendee.organizer && !attendee.resource &&
          (!attendee.email || (!attendee.email.trim().toLowerCase().endsWith("@moderncents.ca") &&
            attendee.email.trim().toLowerCase() !== event.organizer?.email?.trim().toLowerCase() &&
            !normalizeClientEmail(attendee.email))))) {
      continue;
    }
    const clients = new Set(event.attendees
      .filter(attendee => !attendee.organizer &&
        !attendee.resource &&
        attendee.email?.trim().toLowerCase() !== event.organizer?.email?.trim().toLowerCase())
      .map(attendee => normalizeClientEmail(attendee.email))
      .filter((email): email is string => !!email));
    if (clients.size !== 1) continue;
    const email = [...clients][0];
    if (event.attendees.some(attendee =>
      normalizeClientEmail(attendee.email) === email && attendee.responseStatus === "declined")) {
      continue;
    }
    const at = Date.parse(event.start?.dateTime ?? "");
    if (!Number.isFinite(at)) continue;
    const events = eventsByEmail.get(email) ?? [];
    events.push({ at, planner });
    eventsByEmail.set(email, events);
  }

  for (const submission of submissions) {
    const uniqueEmail = submission.email && emailCounts.get(submission.email) === 1;
    if (!uniqueEmail) {
      results.set(submission.id, {
        bookingStatus: "not_verifiable",
        meetingAt: null,
        meetingPlanner: null,
      });
      continue;
    }
    const submittedAt = Date.parse(submission.submittedAt);
    const meeting = (eventsByEmail.get(submission.email!) ?? [])
      .filter(event => event.at >= submittedAt)
      .sort((a, b) => a.at - b.at)[0];
    results.set(submission.id, meeting
      ? {
          bookingStatus: "verified_booked",
          meetingAt: new Date(meeting.at).toISOString(),
          meetingPlanner: meeting.planner,
        }
      : {
          bookingStatus: "no_verified_match",
          meetingAt: null,
          meetingPlanner: null,
        });
  }
  return results;
}

export function matchSubmissions(
  allSubmissions: TallySubmission[],
  records: SourcedCalendarEvent[],
  start: string,
  end: string,
  referralSourceBySubmissionId?: ReadonlyMap<string, string>,
  selectedIds?: ReadonlySet<string>,
): SubmissionMatching {
  const submissions = [...new Map(allSubmissions.map(s => [s.id, s])).values()];
  const emailCounts = new Map<string, number>();
  for (const s of submissions) if (s.email) emailCounts.set(s.email, (emailCounts.get(s.email) ?? 0) + 1);
  const selected = submissions.filter(s => {
    const date = torontoDateFormatter.format(new Date(s.submittedAt));
    return date >= start && date < end && (!selectedIds || selectedIds.has(s.id));
  });
  const eligible = selected.filter(s => s.email && emailCounts.get(s.email) === 1);
  const eligibleByPreference: Record<string, number> = {};
  const eligibleByReferralSource: Record<string, number> = {};
  for (const s of eligible) {
    eligibleByPreference[s.preference] = (eligibleByPreference[s.preference] ?? 0) + 1;
    const category = referralSourceBySubmissionId?.get(s.id) ?? "Not specified";
    eligibleByReferralSource[category] = (eligibleByReferralSource[category] ?? 0) + 1;
  }
  const eventsByEmail = new Map<string, number[]>();
  let missingIdentityEvents = 0;
  let ambiguousIdentityEvents = 0;
  const consultations = canonicalConsultations(records);
  for (const { event, identitySupported } of consultations) {
    if (!identitySupported || event.attendeesOmitted || !event.attendees?.length ||
        event.attendees.some(a => !a.organizer && !a.resource &&
          (!a.email || (!a.email.trim().toLowerCase().endsWith("@moderncents.ca") &&
            a.email.trim().toLowerCase() !== event.organizer?.email?.trim().toLowerCase() &&
            !normalizeClientEmail(a.email))))) {
      missingIdentityEvents++;
      continue;
    }
    const clients = new Set(event.attendees
      .filter(a => !a.organizer && !a.resource &&
        a.email?.trim().toLowerCase() !== event.organizer?.email?.trim().toLowerCase())
      .map(a => normalizeClientEmail(a.email)).filter((email): email is string => !!email));
    if (clients.size !== 1) {
      if (clients.size > 1) ambiguousIdentityEvents++;
      else missingIdentityEvents++;
      continue;
    }
    const email = [...clients][0];
    // A declined client is not a verified active booking.
    if (event.attendees.some(a => normalizeClientEmail(a.email) === email && a.responseStatus === "declined")) continue;
    const instant = Date.parse(event.start?.dateTime ?? "");
    // Date-only appointments cannot establish ordering relative to submission time.
    if (!Number.isFinite(instant)) { missingIdentityEvents++; continue; }
    const starts = eventsByEmail.get(email) ?? [];
    starts.push(instant);
    eventsByEmail.set(email, starts);
  }
  const byPreference: Record<string, number> = {};
  const matchedByReferralSource: Record<string, number> = {};
  let matchedSubmissions = 0;
  for (const s of eligible) {
    if ((eventsByEmail.get(s.email!) ?? []).some(t => t >= Date.parse(s.submittedAt))) {
      matchedSubmissions++;
      byPreference[s.preference] = (byPreference[s.preference] ?? 0) + 1;
      const category = referralSourceBySubmissionId?.get(s.id) ?? "Not specified";
      matchedByReferralSource[category] = (matchedByReferralSource[category] ?? 0) + 1;
    }
  }
  // No client attendee coverage is not evidence that every lead failed to book.
  const available = eventsByEmail.size > 0 || consultations.length === 0;
  return {
    eligibleSubmissions: eligible.length,
    excludedSubmissions: selected.length - eligible.length,
    matchedSubmissions: available ? matchedSubmissions : null,
    withoutVerifiedMatch: available ? eligible.length - matchedSubmissions : null,
    conversionRate: available && eligible.length > 0 ? Number((100 * matchedSubmissions / eligible.length).toFixed(1)) : null,
    byPreference: available ? byPreference : null,
    eligibleByPreference,
    matchedByReferralSource: available ? matchedByReferralSource : null,
    eligibleByReferralSource,
    missingIdentityEvents,
    ambiguousIdentityEvents,
  };
}
