import type { SourcedCalendarEvent } from "./tally-calendar";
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
  missingIdentityEvents: number;
  ambiguousIdentityEvents: number;
};

export function matchSubmissions(
  allSubmissions: TallySubmission[],
  records: SourcedCalendarEvent[],
  start: string,
  end: string,
): SubmissionMatching {
  const submissions = [...new Map(allSubmissions.map(s => [s.id, s])).values()];
  const emailCounts = new Map<string, number>();
  for (const s of submissions) if (s.email) emailCounts.set(s.email, (emailCounts.get(s.email) ?? 0) + 1);
  const selected = submissions.filter(s => s.weekStart < end && s.weekStart >= start);
  const eligible = selected.filter(s => s.email && emailCounts.get(s.email) === 1);
  const eligibleByPreference: Record<string, number> = {};
  for (const s of eligible) eligibleByPreference[s.preference] = (eligibleByPreference[s.preference] ?? 0) + 1;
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
  let matchedSubmissions = 0;
  for (const s of eligible) {
    if ((eventsByEmail.get(s.email!) ?? []).some(t => t >= Date.parse(s.submittedAt))) {
      matchedSubmissions++;
      byPreference[s.preference] = (byPreference[s.preference] ?? 0) + 1;
    }
  }
  // No client attendee coverage is not evidence that every lead failed to book.
  const available = eligible.length > 0 && (eventsByEmail.size > 0 || consultations.length === 0);
  return {
    eligibleSubmissions: eligible.length,
    excludedSubmissions: selected.length - eligible.length,
    matchedSubmissions: available ? matchedSubmissions : null,
    withoutVerifiedMatch: available ? eligible.length - matchedSubmissions : null,
    conversionRate: available ? Number((100 * matchedSubmissions / eligible.length).toFixed(1)) : null,
    byPreference: available ? byPreference : null,
    eligibleByPreference,
    missingIdentityEvents,
    ambiguousIdentityEvents,
  };
}
