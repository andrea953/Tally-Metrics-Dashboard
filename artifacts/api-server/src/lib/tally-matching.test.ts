import test from "node:test";
import assert from "node:assert/strict";
import {
  matchSubmissionBookings,
  matchSubmissions,
  normalizeClientEmail,
  type TallySubmission,
} from "./tally-matching";
import { parseSubmissionFields } from "./tally-slack";
import { summarizeCalendarEvents, type SourcedCalendarEvent } from "./tally-calendar";

const lead: TallySubmission = {
  id: "submission-1", submittedAt: "2026-10-06T12:00:00Z",
  weekStart: "2026-10-05", email: "client@example.invalid", preference: "Shay",
};
function appointment(changes: Partial<SourcedCalendarEvent["event"]> = {}): SourcedCalendarEvent {
  return {
    planner: "Andrea", calendarId: "andrea@moderncents.ca",
    event: {
      id: "appointment-1", iCalUID: "shared-1", status: "confirmed",
      summary: "Complimentary Consultation with Client",
      start: { dateTime: "2026-10-20T14:00:00Z" },
      organizer: { email: "andrea@moderncents.ca" },
      attendees: [
        { email: "andrea@moderncents.ca", organizer: true },
        { email: "CLIENT@example.invalid", responseStatus: "accepted" },
      ],
      ...changes,
    },
  };
}
function match(leads = [lead], events = [appointment()]) {
  return matchSubmissions(leads, events, "2026-10-05", "2026-10-12");
}

test("parses the verified Slack Email field without retaining names", () => {
  const fields = parseSubmissionFields({
    blocks: [{ text: { text: "*Email*\n<mailto:Client@Example.invalid|Client@Example.invalid>" } }],
  });
  assert.equal(normalizeClientEmail(fields.Email), lead.email);
  assert.equal(normalizeClientEmail(" client@example.invalid "), lead.email);
  for (const value of ["Client <client@example.invalid>", "bad", "a@b.invalid, c@d.invalid", "andrea@moderncents.ca", ""]) {
    assert.equal(normalizeClientEmail(value), null);
  }
  assert.equal(normalizeClientEmail("client+tag@example.invalid"), "client+tag@example.invalid");
});

test("matches later-week appointments once, by selected preference, not calendar planner", () => {
  const event = appointment();
  const copy = { ...event, planner: "Shay", calendarId: "shay@moderncents.ca" };
  const result = match([lead, lead], [event, copy, appointment({ id: "second", iCalUID: "second" })]);
  assert.equal(result.eligibleSubmissions, 1);
  assert.equal(result.matchedSubmissions, 1);
  assert.deepEqual(result.byPreference, { Shay: 1 });
  assert.equal(result.conversionRate, 100);
  assert.deepEqual(summarizeCalendarEvents([event, copy], "2026-10-05", "2026-10-12"), []);
  assert.deepEqual(summarizeCalendarEvents([event, copy], "2026-10-19", "2026-10-26")[0].byPlanner, { Andrea: 1 });
  const serialized = JSON.stringify(result);
  for (const identity of ["client@", "shared-1", "submission-1", "appointment-1", "Client"]) {
    assert(!serialized.includes(identity));
  }
});

test("matches branded scheduler introductions in both submission status and referral metrics", () => {
  const submission = { ...lead, submittedAt: "2026-10-21T00:33:35Z" };
  const event = appointment({
    summary: "Example Prospect with Vikki Brown at Modern Cents",
    description: "<p>Use this link to book your 30 minute introductory discussion.</p>",
    start: { dateTime: "2026-11-03T10:00:00+11:00" },
    end: { dateTime: "2026-11-03T10:30:00+11:00" },
    organizer: { email: "vikki@moderncents.ca" },
    attendees: [
      { email: "vikki@moderncents.ca", organizer: true },
      { email: lead.email!, responseStatus: "needsAction" },
    ],
  });
  event.planner = "Vikki";
  event.calendarId = "vikki@moderncents.ca";
  const status = matchSubmissionBookings([submission], [event]).get(submission.id);
  assert.equal(status?.bookingStatus, "verified_booked");
  assert.equal(status?.meetingPlanner, "Vikki");
  assert.equal(status?.meetingAt, "2026-11-02T23:00:00.000Z");
  const totals = matchSubmissions([submission], [event], "2026-10-01", "2026-11-01",
    new Map([[submission.id, "Referral"]]));
  assert.equal(totals.matchedSubmissions, 1);
  assert.deepEqual(totals.matchedByReferralSource, { Referral: 1 });
});

test("excludes repeated client emails across history and missing emails from the denominator", () => {
  const prior = { ...lead, id: "prior", submittedAt: "2026-10-01T12:00:00Z", weekStart: "2026-09-28" };
  const missing = { ...lead, id: "missing", email: null };
  const unique = { ...lead, id: "unique", email: "unique@example.invalid", preference: "No preference" };
  const result = match([lead, prior, missing, unique]);
  assert.equal(result.eligibleSubmissions, 1);
  assert.equal(result.excludedSubmissions, 2);
  assert.equal(result.matchedSubmissions, 0);
  assert.equal(result.conversionRate, 0);
  assert.equal(match([lead, prior, missing]).conversionRate, null);
});

test("never matches organizer, staff, resource, declined client or older appointments", () => {
  for (const event of [
    appointment({ organizer: { email: lead.email! }, attendees: [{ email: lead.email!, organizer: true }] }),
    appointment({ attendees: [{ email: lead.email!, resource: true }] }),
    appointment({ attendees: [{ email: lead.email!, responseStatus: "declined" }] }),
    appointment({ start: { dateTime: "2026-10-05T12:00:00Z" } }),
  ]) assert.notEqual(match([lead], [event]).matchedSubmissions, 1);
});

test("ambiguous, omitted, date-only and missing attendee identities stay unavailable", () => {
  for (const event of [
    appointment({ attendees: [{ email: lead.email! }, { email: "other@example.invalid" }] }),
    appointment({ attendees: undefined }),
    appointment({ attendeesOmitted: true }),
    appointment({ attendees: [{ email: lead.email! }, {}] }),
    appointment({ attendees: [{ email: lead.email! }, { email: "unusable-email" }] }),
    appointment({ start: { date: "2026-10-20" } }),
  ]) {
    assert.equal(match([lead], [event]).matchedSubmissions, null);
    assert.equal(match([lead], [event]).byPreference, null);
  }
  const guestOnly = { ...appointment(), planner: "Shay", calendarId: "shay@moderncents.ca" };
  assert.equal(match([lead], [guestOnly]).matchedSubmissions, null);
});

test("confirmed empty calendars establish zero observed matches, not missing coverage", () => {
  assert.equal(match([lead], []).matchedSubmissions, 0);
});

test("cancelled owner overrides a stale guest copy, rescheduled consultations use current start", () => {
  const cancelled = appointment({ status: "cancelled", updated: "2026-10-08T00:00:00Z" });
  const guest = { ...appointment(), planner: "Shay", calendarId: "shay@moderncents.ca" };
  assert.equal(match([lead], [guest, cancelled]).matchedSubmissions, 0);
  assert.equal(summarizeCalendarEvents([guest, cancelled], "2026-10-19", "2026-10-26").length, 0);
  const old = appointment({ updated: "2026-10-07T00:00:00Z", start: { dateTime: "2026-10-04T12:00:00Z" } });
  const moved = appointment({ updated: "2026-10-08T00:00:00Z" });
  assert.equal(match([lead], [old, moved, guest]).matchedSubmissions, 1);
  assert.equal(summarizeCalendarEvents([old, moved, guest], "2026-10-19", "2026-10-26")[0].bookings, 1);
});

test("only selected submission cohorts enter the observed match rate", () => {
  const other = { ...lead, id: "outside", submittedAt: "2026-10-12T12:00:00Z", weekStart: "2026-10-12", email: "outside@example.invalid" };
  assert.equal(match([lead, other]).eligibleSubmissions, 1);
  const before = { ...lead, id: "before", submittedAt: "2026-10-04T12:00:00Z", weekStart: "2026-09-28", email: "before@example.invalid" };
  assert.equal(match([lead, before]).eligibleSubmissions, 1);
});

test("referral-category counts include only eligible completed submissions in the exact window", () => {
  const onlineSearch = {
    ...lead,
    id: "search",
    submittedAt: "2026-10-11T12:00:00Z",
    email: "search@example.invalid",
  };
  const beforeWindow = {
    ...lead,
    id: "before-window",
    submittedAt: "2026-10-04T12:00:00Z",
    email: "before@example.invalid",
  };
  const endBoundary = {
    ...lead,
    id: "end-boundary",
    submittedAt: "2026-10-12T04:00:00Z",
    email: "after@example.invalid",
  };
  const result = matchSubmissions(
    [lead, onlineSearch, beforeWindow, endBoundary],
    [appointment()],
    "2026-10-05",
    "2026-10-12",
    new Map([
      [lead.id, "Personal referral"],
      [onlineSearch.id, "Online search"],
      [beforeWindow.id, "Other"],
      [endBoundary.id, "Social media"],
    ]),
  );
  assert.equal(result.eligibleSubmissions, 2);
  assert.deepEqual(result.eligibleByReferralSource, {
    "Personal referral": 1,
    "Online search": 1,
  });
  assert.deepEqual(result.matchedByReferralSource, { "Personal referral": 1 });
  assert.equal(result.matchedSubmissions, 1);
});

test("returns only the earliest verified meeting after a uniquely identified submission", () => {
  const later = appointment({
    id: "later", iCalUID: "later",
    start: { dateTime: "2026-10-27T14:00:00Z" },
  });
  const results = matchSubmissionBookings([lead], [later, appointment()]);
  assert.deepEqual(results.get(lead.id), {
    bookingStatus: "verified_booked",
    meetingAt: "2026-10-20T14:00:00.000Z",
    meetingPlanner: "Andrea",
  });
  const serialized = JSON.stringify([...results.values()]);
  for (const privateValue of ["client@", "appointment-1", "shared-1", "Complimentary Consultation"]) {
    assert(!serialized.includes(privateValue));
  }
});

test("uses neutral statuses for missing, repeated, unmatched, and unavailable identities", () => {
  const missing = { ...lead, id: "missing", email: null };
  const duplicate = { ...lead, id: "duplicate" };
  const results = matchSubmissionBookings([lead, duplicate, missing], []);
  assert.equal(results.get(lead.id)?.bookingStatus, "not_verifiable");
  assert.equal(results.get(duplicate.id)?.bookingStatus, "not_verifiable");
  assert.equal(results.get(missing.id)?.bookingStatus, "not_verifiable");
  assert.equal(matchSubmissionBookings([lead], [])?.get(lead.id)?.bookingStatus, "no_verified_match");
  assert.equal(matchSubmissionBookings([lead])?.get(lead.id)?.bookingStatus, "calendar_unavailable");
});
