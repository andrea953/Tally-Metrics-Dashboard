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

test("aggregates excluded consultation-like titles by safe reason without retaining private details", () => {
  const discovery = record("Andrea", {
    id: "private-event-id",
    iCalUID: "private-shared-uid",
    summary: "Discovery call with Private Client",
  });
  const discoveryCopy = record("Shay", {
    ...discovery.event,
    id: "private-event-copy",
    organizer: { email: "andrea@moderncents.ca" },
  });
  const planning = record("Jennifer", {
    id: "planning-event",
    iCalUID: "planning-event",
    summary: "Planning consultation",
    organizer: { email: "jennifer@moderncents.ca" },
  });
  const other = record("Vikki", {
    id: "other-consultation-event",
    iCalUID: "other-consultation-event",
    summary: "Consultation follow-up",
    organizer: { email: "vikki@moderncents.ca" },
  });
  const unrelated = record("Andrea", { id: "unrelated-event", iCalUID: "unrelated-event", summary: "Annual review" });
  const cancelled = record("Andrea", {
    id: "cancelled-discovery",
    iCalUID: "cancelled-discovery",
    summary: "Discovery appointment",
    status: "cancelled",
  });
  const ambiguous = record("Andrea", {
    id: "unattributed-discovery",
    iCalUID: "unattributed-discovery",
    summary: "Discovery session",
    organizer: { email: "scheduler@example.invalid" },
  });
  const ambiguousCopy = record("Shay", {
    ...ambiguous.event,
    id: "unattributed-discovery-copy",
  });
  const days = summarizeCalendarEvents(
    [discovery, discoveryCopy, planning, other, unrelated, cancelled, ambiguous, ambiguousCopy],
    "2026-08-01",
    "2026-10-12",
  );
  const history = { start: "2026-08-01", end: "2026-10-12", days, verifiedAt: "2026-10-08T00:00:00Z" };
  const totals = countCalendarBookings(history, "2026-10-05", "2026-10-12");
  assert.equal(totals.bookings, 0);
  assert.equal(totals.unattributed, 0);
  assert.deepEqual(totals.excludedByTitle, {
    Andrea: { discovery_title: 1, planning_consultation_title: 0, other_consultation_title: 0 },
    Jennifer: { discovery_title: 0, planning_consultation_title: 1, other_consultation_title: 0 },
    Vikki: { discovery_title: 0, planning_consultation_title: 0, other_consultation_title: 1 },
  });
  assert.deepEqual(totals.excludedByTitleUnattributed, {
    discovery_title: 1,
    planning_consultation_title: 0,
    other_consultation_title: 0,
  });
  const publicAggregate = JSON.stringify(totals);
  for (const privateValue of ["Private Client", "private-event-id", "private-shared-uid", "Discovery call"]) {
    assert(!publicAggregate.includes(privateValue));
  }
});

test("recognized unattributed bookings reconcile with total bookings separately from title exclusions", () => {
  const organizer = { email: "scheduler@example.invalid" };
  const discovery = record("Andrea", {
    id: "separate-discovery",
    iCalUID: "separate-discovery",
    summary: "Discovery call",
    organizer,
  });
  const discoveryCopy = record("Jennifer", {
    ...discovery.event,
    id: "separate-discovery-copy",
  });
  const days = summarizeCalendarEvents([
    record("Andrea", { organizer }),
    record("Jennifer", { organizer }),
    discovery,
    discoveryCopy,
  ], "2026-08-01", "2026-10-12");
  const totals = countCalendarBookings(
    { start: "2026-08-01", end: "2026-10-12", days, verifiedAt: "2026-10-08T00:00:00Z" },
    "2026-10-05",
    "2026-10-12",
  );
  assert.equal(totals.bookings, 1);
  assert.equal(totals.unattributed, 1);
  assert.equal(Object.values(totals.byPlanner).reduce((sum, count) => sum + count, 0) + totals.unattributed, totals.bookings);
  assert.equal(totals.excludedByTitleUnattributed.discovery_title, 1);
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
    assert(["consult", "consultation", "discovery", "introductory discussion", "ad hoc", "ad-hoc"].includes(url.searchParams.get("q") ?? ""));
    assert(url.searchParams.get("fields")?.includes("attendees("));
    if (path.includes("andrea%40") && !url.searchParams.has("pageToken")) {
      return Response.json({ items: [], nextPageToken: "next-page" });
    }
    return Response.json(path.includes("andrea%40") ? { items: [record("Andrea").event] } : {});
  });
  assert.equal(paths.length, 30);
  assert.equal(history.days[0].bookings, 1);
});

test("retired planner calendar is limited to pre-retirement history", async () => {
  const requests: Array<{ calendar: string; timeMax: string }> = [];
  await fetchCalendarHistory("2027-01-01", async path => {
    const url = new URL(path, "https://www.googleapis.com");
    const calendar = decodeURIComponent(path.split("/calendars/")[1].split("/")[0]);
    requests.push({ calendar, timeMax: url.searchParams.get("timeMax")! });
    return Response.json({ items: [] });
  });
  assert.ok(requests.length > 0);
  assert.ok(requests.filter(request => request.calendar === "jennifer@moderncents.ca")
    .every(request => request.timeMax === "2026-11-21T05:00:00.000Z"));
  assert.ok(requests.filter(request => request.calendar !== "jennifer@moderncents.ca")
    .every(request => request.timeMax === "2027-01-01T05:00:00.000Z"));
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

test("searches consultation title cues but retains matching records only for approved titles", async () => {
  const history = await fetchCalendarHistory("2026-10-12", async (path) => {
    const url = new URL(path, "https://www.googleapis.com");
    if (path.includes("andrea%40")) {
      const term = url.searchParams.get("q");
      const items = [
        ...(term === "consult" || term === "consultation" ? [record("Andrea").event] : []),
        ...(term === "consult" || term === "discovery"
          ? [record("Andrea", { id: "discovery-private", iCalUID: "discovery-private", summary: "Discovery call" }).event]
          : []),
      ];
      return Response.json({
        items,
      });
    }
    return Response.json({});
  });
  assert.equal(history.days[0].bookings, 1);
  assert.equal(history.days[0].excludedByTitle.Andrea.discovery_title, 1);
  assert.equal(history.records?.length, 1);
  assert.equal(history.records?.[0].event.summary, "Complimentary Consultation with Andrea");
});

test("fails explicitly for malformed consultation records", () => {
  assert.throws(() => summarizeCalendarEvents([record("Andrea", { start: {} })], "2026-08-01", "2026-10-12"), /start date/);
  assert.throws(() => summarizeCalendarEvents([record("Andrea", { id: undefined })], "2026-08-01", "2026-10-12"), /identity/);
});

test("recognizes branded scheduler introductions only with matching owner and 30-minute intake evidence", () => {
  const intro = record("Vikki", {
    summary: "Example Prospect with Vikki Brown at Modern Cents",
    description: "<p>Use this link to book your 30 minute introductory discussion.</p>",
    start: { dateTime: "2026-11-03T10:00:00+11:00" },
    end: { dateTime: "2026-11-03T10:30:00+11:00" },
  });
  const days = summarizeCalendarEvents([intro, intro], "2026-08-01", "2026-11-14");
  assert.equal(days[0].bookings, 1);
  assert.equal(days[0].day, "2026-11-02");
  assert.deepEqual(days[0].byPlanner, { Vikki: 1 });
  for (const changes of [
    { description: undefined },
    { description: "A planning meeting" },
    { end: { dateTime: "2026-11-03T11:00:00+11:00" } },
    { organizer: { email: "andrea@moderncents.ca" } },
    { summary: "Example Prospect with Vikki Brown at Another Company" },
    { summary: "Discovery with Vikki Brown at Modern Cents" },
    { summary: "Planning consultation with Vikki Brown at Modern Cents" },
    { summary: "Annual review with Vikki Brown at Modern Cents" },
    { status: "cancelled" },
    { status: "tentative" },
  ]) {
    const rejected = summarizeCalendarEvents([{ ...intro, event: { ...intro.event, ...changes } }], "2026-08-01", "2026-11-14");
    assert.equal(rejected.reduce((sum, day) => sum + day.bookings, 0), 0);
  }
});

test("fetches alternate scheduler introductions using the bounded description cue", async () => {
  const history = await fetchCalendarHistory("2026-11-14", async path => {
    const url = new URL(path, "https://www.googleapis.com");
    assert(url.searchParams.get("fields")?.includes("description"));
    return Response.json({
      items: path.includes("vikki%40") && url.searchParams.get("q") === "introductory discussion"
        ? [record("Vikki", {
            summary: "Example Prospect with Vikki Brown at Modern Cents",
            description: "Use this link to book your 30 minute introductory discussion.",
            end: { dateTime: "2026-10-05T10:30:00-04:00" },
          }).event] : [],
    });
  });
  assert.equal(history.records?.length, 1);
  assert.equal(history.days[0].byPlanner.Vikki, 1);
});
