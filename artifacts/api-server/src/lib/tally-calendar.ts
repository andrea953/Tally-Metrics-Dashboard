import { ReplitConnectors } from "@replit/connectors-sdk";
import { apiCacheTable, db } from "@workspace/db";
import { eq } from "drizzle-orm";
import { torontoDate } from "./tally-slack";

export const CALENDAR_HISTORY_START = "2026-08-01";
export const PLANNER_CALENDARS = [
  { planner: "Andrea", id: "andrea@moderncents.ca" },
  { planner: "Jennifer", id: "jennifer@moderncents.ca" },
  { planner: "Vikki", id: "vikki@moderncents.ca" },
  { planner: "Shay", id: "shay@moderncents.ca" },
] as const;

const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_EVENTS_PER_CALENDAR = 500;
const MAX_PAGES_PER_CALENDAR = 4;

export type CalendarEvent = {
  id?: string;
  iCalUID?: string;
  status?: string;
  summary?: string;
  start?: { dateTime?: string; date?: string };
  organizer?: { email?: string };
  recurringEventId?: string;
  originalStartTime?: { dateTime?: string; date?: string };
  updated?: string;
};

export type SourcedCalendarEvent = {
  planner: string;
  calendarId: string;
  event: CalendarEvent;
};

export type CalendarDayBookings = {
  day: string;
  bookings: number;
  byPlanner: Record<string, number>;
  unattributed: number;
};

export type TallyCalendarHistory = {
  start: string;
  end: string;
  verifiedAt: string;
  days: CalendarDayBookings[];
};

/** Toronto midnight as an instant, including dates on either side of DST. */
export function torontoMidnight(day: string): string {
  const target = Date.parse(`${day}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(target)) {
    throw new Error("Invalid calendar boundary");
  }
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Toronto", timeZoneName: "longOffset",
  });
  let instant = target;
  for (let iteration = 0; iteration < 3; iteration++) {
    const zone = formatter.formatToParts(new Date(instant))
      .find((part) => part.type === "timeZoneName")?.value;
    const offset = zone?.match(/^GMT([+-])(\d{2}):(\d{2})$/);
    if (!offset) throw new Error("Could not resolve Toronto calendar boundary");
    const minutes = (Number(offset[2]) * 60 + Number(offset[3])) * (offset[1] === "+" ? 1 : -1);
    instant = target - minutes * 60_000;
  }
  return new Date(instant).toISOString();
}

function eventDay(event: CalendarEvent): string {
  if (event.start?.dateTime && Number.isFinite(Date.parse(event.start.dateTime))) {
    return torontoDate(event.start.dateTime);
  }
  if (event.start?.date && /^\d{4}-\d{2}-\d{2}$/.test(event.start.date)) {
    return event.start.date;
  }
  throw new Error("A consultation event is missing a valid start date; refusing incomplete totals");
}

function instanceIdentity(event: CalendarEvent): string {
  const original = event.originalStartTime?.dateTime ?? event.originalStartTime?.date;
  if (original) {
    return original.includes("T") ? new Date(original).toISOString() : original;
  }
  if (event.recurringEventId) {
    const start = event.start?.dateTime ?? event.start?.date;
    if (!start) throw new Error("A recurring consultation has no instance date");
    return start.includes("T") ? new Date(start).toISOString() : start;
  }
  return "";
}

/** Retain no client names, emails, descriptions, event IDs, or titles in the aggregate. */
export function summarizeCalendarEvents(
  records: SourcedCalendarEvent[],
  start: string,
  end: string,
): CalendarDayBookings[] {
  const unique = new Map<string, SourcedCalendarEvent[]>();
  for (const record of records) {
    const event = record.event;
    if (event.status !== "confirmed" ||
        !/^Complimentary\s+Consultation\s+with\s+\S/i.test((event.summary ?? "").trim())) continue;
    if (!event.id) throw new Error("A consultation event has no identity");
    const identity = event.iCalUID
      ? `uid:${event.iCalUID}|${instanceIdentity(event)}`
      : `calendar:${record.calendarId}|${event.id}`;
    const copies = unique.get(identity) ?? [];
    copies.push(record);
    unique.set(identity, copies);
  }

  const days = new Map<string, CalendarDayBookings>();
  for (const copies of unique.values()) {
    const organizers = new Set(copies.flatMap(({ event }) => {
      const owner = PLANNER_CALENDARS.find((calendar) =>
        calendar.id === event.organizer?.email?.toLowerCase());
      return owner ? [owner.planner] : [];
    }));
    const calendars = new Set(copies.map((record) => record.planner));
    const planner = organizers.size === 1 ? [...organizers][0]
      : organizers.size === 0 && calendars.size === 1 ? [...calendars][0]
      : null;
    const preferredCopies = planner
      ? copies.filter((copy) => copy.planner === planner) : copies;
    const authoritative = [...(preferredCopies.length ? preferredCopies : copies)]
      .sort((a, b) => (b.event.updated ?? "").localeCompare(a.event.updated ?? ""))[0];
    const day = eventDay(authoritative.event);
    if (day < start || day >= end) continue;
    const aggregate = days.get(day) ?? { day, bookings: 0, byPlanner: {}, unattributed: 0 };
    aggregate.bookings++;
    if (planner) aggregate.byPlanner[planner] = (aggregate.byPlanner[planner] ?? 0) + 1;
    else aggregate.unattributed++;
    days.set(day, aggregate);
  }
  return [...days.values()].sort((a, b) => a.day.localeCompare(b.day));
}

export function countCalendarBookings(
  history: TallyCalendarHistory,
  start: string,
  end: string,
) {
  const totals = { bookings: 0, byPlanner: {} as Record<string, number>, unattributed: 0 };
  for (const day of history.days) {
    if (day.day < start || day.day >= end) continue;
    totals.bookings += day.bookings;
    totals.unattributed += day.unattributed;
    for (const [planner, count] of Object.entries(day.byPlanner)) {
      totals.byPlanner[planner] = (totals.byPlanner[planner] ?? 0) + count;
    }
  }
  return totals;
}

export async function fetchCalendarHistory(
  end: string,
  request: (path: string) => Promise<Response>,
): Promise<TallyCalendarHistory> {
  const records = await Promise.all(PLANNER_CALENDARS.map(async (calendar) => {
    const events: SourcedCalendarEvent[] = [];
    let pageToken: string | undefined;
    let inspected = 0;
    let pages = 0;
    do {
      const query = new URLSearchParams({
        timeMin: torontoMidnight(CALENDAR_HISTORY_START),
        timeMax: torontoMidnight(end),
        timeZone: "America/Toronto",
        q: "Complimentary Consultation",
        singleEvents: "true",
        orderBy: "startTime",
        showDeleted: "false",
        maxResults: String(Math.min(250, MAX_EVENTS_PER_CALENDAR - inspected)),
        fields: "nextPageToken,items(id,iCalUID,status,summary,start,organizer,recurringEventId,originalStartTime,updated)",
      });
      if (pageToken) query.set("pageToken", pageToken);
      const response = await request(`/calendar/v3/calendars/${encodeURIComponent(calendar.id)}/events?${query}`);
      if (!response.ok) throw new Error(`${calendar.planner} calendar sync failed (${response.status}); no partial totals shown`);
      const body = await response.json() as { items?: CalendarEvent[]; nextPageToken?: string };
      if (body.items !== undefined && !Array.isArray(body.items)) throw new Error(`${calendar.planner} calendar returned invalid event data`);
      const pageItems = body.items ?? [];
      inspected += pageItems.length;
      pages++;
      events.push(...pageItems.map((event) => ({
        planner: calendar.planner, calendarId: calendar.id, event,
      })));
      pageToken = body.nextPageToken;
      if (pageToken && (inspected >= MAX_EVENTS_PER_CALENDAR || pages >= MAX_PAGES_PER_CALENDAR)) {
        throw new Error(`${calendar.planner} calendar history exceeds the sync limit; refusing incomplete totals`);
      }
    } while (pageToken);
    return events;
  }));
  return {
    start: CALENDAR_HISTORY_START,
    end,
    verifiedAt: new Date().toISOString(),
    days: summarizeCalendarEvents(records.flat(), CALENDAR_HISTORY_START, end),
  };
}

type CachedCalendarHistory = { refreshToken?: string; value: TallyCalendarHistory };
const pending = new Map<string, Promise<TallyCalendarHistory>>();

export function getTallyCalendarHistory(end: string, refreshToken?: string): Promise<TallyCalendarHistory> {
  const key = `tally-consultation-calendar:v1:${end}`;
  const running = pending.get(key);
  if (running) return running;
  const job = (async () => {
    const [cached] = await db.select().from(apiCacheTable).where(eq(apiCacheTable.cacheKey, key));
    if (cached && Date.now() - cached.cachedAt.getTime() < CACHE_TTL_MS) {
      const data = cached.responseData as CachedCalendarHistory;
      if (!refreshToken || data.refreshToken === refreshToken) return data.value;
    }
    const connectors = new ReplitConnectors();
    const value = await fetchCalendarHistory(
      end, (path) => connectors.proxy("google-calendar", path, { method: "GET" }),
    );
    // Persist only daily aggregate counts, never event-level private records.
    await db.insert(apiCacheTable).values({
      cacheKey: key,
      responseData: { value, refreshToken },
      cachedAt: new Date(),
    }).onConflictDoUpdate({
      target: apiCacheTable.cacheKey,
      set: { responseData: { value, refreshToken }, cachedAt: new Date() },
    });
    return value;
  })().finally(() => pending.delete(key));
  pending.set(key, job);
  return job;
}
