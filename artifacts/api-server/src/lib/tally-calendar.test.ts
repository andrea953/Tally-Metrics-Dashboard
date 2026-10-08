import test from "node:test";
import assert from "node:assert/strict";
import {
  countCalendarBookings,
  fetchCalendarHistory,
  summarizeCalendarEvents,
  torontoMidnight,
  type CalendarEvent,
  type SourcedCalendarEvent,
} from "./tally-calendar";

function record(planner: string, changes: Partial<CalendarEvent> = {}): SourcedCalendarEvent {
  return {
    planner,
    calendarId: `${planner.toLowerCase()}@moderncents.ca`,
    event: {
      id: "event-fixture",
      iCalUID: "uid-fixture",
      summary: `Complimentary Consultation with ${planner}`,
      status: "confirmed",
      start: { dateTime: "2026-10-05T10:00:00-04:00" },
      organizer: { email: `${planner.toLowerCase()}@moderncents.ca` },
      ...changes,
    },
  };
}

test("counts only confirmed events with the requested title prefix", () => {
  const events = [
    record("Andrea"),
    record("Andrea", { id: "cancelled", iCalUID: "cancelled", status: "cancelled" }),
    record("Andrea", { id: "tentative", iCalUID: "tentative", status: "tentative" }),
    record("Andrea", { id: "review", iCalUID: "review", summary: "Annual review" }),
    record("Andrea", { id: "embedded", iCalUID: "embedded", summary: "Meeting about Complimentary Consultation with Andrea" }),
    record("Andrea", { id: "case", iCalUID: "case", summary: "  complimentary   consultation with Andrea  " }),
  ];
  const days = summarizeCalendarEvents(events, "2026-08-01", "2026-10-12");
  assert.equal(days[0].bookings, 2);
  assert.equal(days[0].byPlanner.Andrea, 2);
  assert(!JSON.stringify(days).includes("uid-fixture"), "Aggregates must not retain private event records");
});

test("deduplicates shared consultations and credits the organizer, not the invitee", () => {
  const source = record("Andrea");
  const guest = record("Shay", { id: "guest-copy", organizer: { email: "andrea@moderncents.ca" } });
  const days = summarizeCalendarEvents([source, guest, source], "2026-08-01", "2026-10-12");
  assert.equal(days[0].bookings, 1);
  assert.deepEqual(days[0].byPlanner, { Andrea: 1 });
});

test("counts recurring instances separately, while a rescheduled shared instance counts once", () => {
  const first = record("Andrea", {
    recurringEventId: "series",
    originalStartTime: { dateTime: "2026-10-05T10:00:00-04:00" },
    start: { dateTime: "2026-10-07T10:00:00-04:00" },
  });
  const copy = record("Shay", { ...first.event, id: "shared-instance" });
  const second = record("Andrea", {
    id: "second-instance",
    recurringEventId: "series",
    originalStartTime: { dateTime: "2026-10-06T10:00:00-04:00" },
    start: { dateTime: "2026-10-06T10:00:00-04:00" },
  });
  const days = summarizeCalendarEvents([first, copy, second], "2026-08-01", "2026-10-12");
  assert.deepEqual(days.map((day) => [day.day, day.bookings]), [["2026-10-06", 1], ["2026-10-07", 1]]);
});

test("does not merge unrelated events merely because event IDs are identical", () => {
  const days = summarizeCalendarEvents([
    record("Andrea"),
    record("Jennifer", { iCalUID: "different-uid" }),
  ], "2026-08-01", "2026-10-12");
  assert.equal(days[0].bookings, 2);
});

test("reports ambiguous shared planner attribution rather than guessing", () => {
  const organizer = { email: "scheduler@example.invalid" };
  const days = summarizeCalendarEvents([
    record("Andrea", { organizer }),
    record("Jennifer", { organizer }),
  ], "2026-08-01", "2026-10-12");
  assert.equal(days[0].bookings, 1);
  assert.equal(days[0].unattributed, 1);
  assert.deepEqual(days[0].byPlanner, {});
});

test("uses Toronto dates and inclusive-start/exclusive-end boundaries", () => {
  const days = summarizeCalendarEvents([
    record("Andrea", { id: "before", iCalUID: "before", start: { dateTime: "2026-10-05T01:00:00Z" } }),
    record("Vikki", { id: "hobartrule", iCalUID: "hobartrule", start: { dateTime: "2026-10-06T00:30:00+11:00" } }),
    record("Jennifer", { id: "end", iCalUID: "end", start: { dateTime: "2026-10-12T00:00:00-04:00" } }),
    record("Andrea", { id: "firstday", iCalUID: "firstday", start: { date: "2026-08-01" } }),
  ], "2026-08-01", "2026-10-12");
  const history = { start: "2026-08-01", end: "2026-10-12", days, verifiedAt: "2026-10-08T00:00:00Z" };
  assert.equal(countCalendarBookings(history, "2026-08-01", "2026-08-03").bookings, 1);
  const latest = countCalendarBookings(history, "2026-10-05", "2026-10-12");
  assert.equal(latest.bookings, 1);
  assert.deepEqual(latest.byPlanner, { Vikki: 1 });
});

test("resolves Toronto midnight correctly around both DST transitions", () => {
  assert.equal(torontoMidnight("2026-03-08"), "2026-03-08T05:00:00.000Z");
  assert.equal(torontoMidnight("2026-03-09"), "2026-03-09T04:00:00.000Z");
  assert.equal(torontoMidnight("2026-11-01"), "2026-11-01T04:00:00.000Z");
  assert.equal(torontoMidnight("2026-11-02"), "2026-11-02T05:00:00.000Z");
});

test("follows pagination even after an empty page and scopes every request", async () => {
  const paths: string[] = [];
  const history = await fetchCalendarHistory("2026-10-12", async (path) => {
    paths.push(path);
    const url = new URL(path, "https://www.googleapis.com");
    assert.equal(url.searchParams.get("timeMin"), "2026-08-01T04:00:00.000Z");
    assert.equal(url.searchParams.get("timeMax"), "2026-10-12T04:00:00.000Z");
    assert.equal(url.searchParams.get("showDeleted"), "true");
    assert(url.searchParams.get("fields")?.includes("attendees("));
    if (path.includes("andrea%40") && !url.searchParams.has("pageToken")) {
      return Response.json({ items: [], nextPageToken: "next-page" });
    }
    return Response.json(path.includes("andrea%40") ? { items: [record("Andrea").event] } : {});
  });
  assert.equal(paths.length, 5);
  assert.equal(history.days[0].bookings, 1);
});

test("refuses totals when any planner calendar is inaccessible", async () => {
  await assert.rejects(fetchCalendarHistory("2026-10-12", async (path) =>
    path.includes("jennifer%40") ? new Response("", { status: 403 }) : Response.json({ items: [] }),
  ), /Jennifer calendar sync failed/);
});

test("refuses truncated totals when pagination exceeds its safe budget", async () => {
  await assert.rejects(fetchCalendarHistory("2026-10-12", async () =>
    Response.json({ items: [], nextPageToken: "always-more" }),
  ), /sync limit/);
});

test("fails explicitly for malformed consultation records", () => {
  assert.throws(() => summarizeCalendarEvents([record("Andrea", { start: {} })], "2026-08-01", "2026-10-12"), /start date/);
  assert.throws(() => summarizeCalendarEvents([record("Andrea", { id: undefined })], "2026-08-01", "2026-10-12"), /identity/);
});
