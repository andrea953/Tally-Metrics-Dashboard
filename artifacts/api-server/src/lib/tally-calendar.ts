import { ReplitConnectors } from "@replit/connectors-sdk";
import { torontoDate } from "./tally-slack";

export const CALENDAR_HISTORY_START = "2026-08-01";
export const ACTIVE_PLANNERS = ["Andrea", "Vikki", "Shay"] as const;
/** Preserve historical reporting through Nov 20, but never sync future bookings. */
export const RETIRED_PLANNER_CUTOFFS: Readonly<Record<string, string>> = {
  Jennifer: "2026-11-21",
};
export const RETIRED_PLANNERS = Object.keys(RETIRED_PLANNER_CUTOFFS);
export const PLANNER_CALENDARS = [
  { planner: "Andrea", id: "andrea@moderncents.ca" },
  { planner: "Jennifer", id: "jennifer@moderncents.ca" },
  { planner: "Vikki", id: "vikki@moderncents.ca" },
  { planner: "Shay", id: "shay@moderncents.ca" },
] as const;

const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_EVENTS_PER_CALENDAR = 500;
const MAX_PAGES_PER_CALENDAR = 4;
const CONSULTATION_SEARCH_TERMS = ["consult", "consultation", "discovery", "introductory discussion", "ad hoc", "ad-hoc"] as const;
export type CalendarConsultationKind = "complimentary" | "ad_hoc";

export type CalendarEvent = {
  id?: string;
  iCalUID?: string;
  status?: string;
  summary?: string;
  /** Private scheduler evidence; never returned by API routes or persisted. */
  description?: string;
  end?: { dateTime?: string; date?: string };
  start?: { dateTime?: string; date?: string };
  organizer?: { email?: string };
  recurringEventId?: string;
  originalStartTime?: { dateTime?: string; date?: string };
  updated?: string;
  attendeesOmitted?: boolean;
  attendees?: Array<{
    email?: string;
    organizer?: boolean;
    resource?: boolean;
    responseStatus?: string;
  }>;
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
  excludedByTitle: Record<string, Record<ConsultationLikeTitleReason, number>>;
  excludedByTitleUnattributed: Record<ConsultationLikeTitleReason, number>;
};

export const CONSULTATION_LIKE_TITLE_REASONS = [
  "discovery_title",
  "planning_consultation_title",
  "other_consultation_title",
] as const;
export type ConsultationLikeTitleReason = typeof CONSULTATION_LIKE_TITLE_REASONS[number];

export type TallyCalendarHistory = {
  start: string;
  end: string;
  verifiedAt: string;
  days: CalendarDayBookings[];
  /** Private server-only source snapshot; never returned by a route or persisted. */
  records?: SourcedCalendarEvent[];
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

function isApprovedConsultationTitle(summary?: string): boolean {
  return /^Complimentary\s+Consultation\s+with\s+\S/i.test((summary ?? "").trim());
}

function isAdHocConsultation(event: CalendarEvent): boolean {
  const title = (event.summary ?? "").trim();
  return /^Ad[\s-]+Hoc\b/i.test(title) &&
    /\b(?:consultation|meeting)\b/i.test(title) &&
    !/\bdiscovery\b/i.test(title);
}

/** Recognize the alternate scheduler template only with explicit intake evidence. */
function isApprovedConsultation(event: CalendarEvent): boolean {
  if (isApprovedConsultationTitle(event.summary)) return true;
  const title = (event.summary ?? "").trim();
  const template = title.match(/^.{1,200}\s+with\s+(Andrea|Jennifer|Vikki|Shay)\s+[^\r\n]{1,100}\s+at\s+Modern\s+Cents$/i);
  if (!template || /\b(?:discovery|planning|review|follow[- ]?up)\b/i.test(title)) return false;
  const planner = PLANNER_CALENDARS.find(c => c.planner.toLowerCase() === template[1].toLowerCase());
  if (event.organizer?.email?.trim().toLowerCase() !== planner?.id) return false;
  // Treat provider text as untrusted: inspect plain strings only; never execute
  // HTML, follow embedded URLs, log descriptions, or expose them in API payloads.
  const description = typeof event.description === "string"
    ? event.description.replace(/<[^>]*>/g, " ").replace(/&nbsp;/gi, " ") : "";
  const duration = Date.parse(event.end?.dateTime ?? "") - Date.parse(event.start?.dateTime ?? "");
  return /\b30[\s-]+minute\s+introductory\s+discussion\b/i.test(description) &&
    duration === 30 * 60_000;
}

function consultationLikeTitleReason(summary?: string): ConsultationLikeTitleReason | null {
  const title = (summary ?? "").trim();
  if (isApprovedConsultationTitle(title)) return null;
  if (/\bdiscovery\b/i.test(title)) return "discovery_title";
  if (/\bconsult(?:ation)?\b/i.test(title)) {
    return /\bplanning\b/i.test(title)
      ? "planning_consultation_title"
      : "other_consultation_title";
  }
  return null;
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

export function canonicalConsultations(records: SourcedCalendarEvent[], kind: CalendarConsultationKind = "complimentary"): Array<{
  event: CalendarEvent; planner: string | null; identitySupported: boolean;
}> {
  const unique = new Map<string, SourcedCalendarEvent[]>();
  for (const record of records) {
    const event = record.event;
    if (!(kind === "ad_hoc" ? isAdHocConsultation(event) : isApprovedConsultation(event))) continue;
    if (!event.id) throw new Error("A consultation event has no identity");
    const identity = event.iCalUID
      ? `uid:${event.iCalUID}|${instanceIdentity(event)}`
      : `calendar:${record.calendarId}|${event.id}`;
    const copies = unique.get(identity) ?? [];
    copies.push(record);
    unique.set(identity, copies);
  }

  const result: Array<{ event: CalendarEvent; planner: string | null; identitySupported: boolean }> = [];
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
      .sort((a, b) => (b.event.updated ?? "").localeCompare(a.event.updated ?? "") ||
        Number(b.event.status === "cancelled") - Number(a.event.status === "cancelled"))[0];
    if (authoritative.event.status !== "confirmed" ||
        !(kind === "ad_hoc" ? isAdHocConsultation(authoritative.event) : isApprovedConsultation(authoritative.event))) continue;
    const owner = authoritative.event.organizer?.email?.trim().toLowerCase();
    // Guest copies alone cannot establish an owner's current cancellation state.
    const knownOwner = PLANNER_CALENDARS.some(c => c.id === owner);
    result.push({
      event: authoritative.event, planner,
      identitySupported: !knownOwner || copies.some(c => c.calendarId === owner),
    });
  }
  return result;
}

function canonicalConsultationLikeEvents(records: SourcedCalendarEvent[]): Array<{
  event: CalendarEvent; planner: string | null;
}> {
  const unique = new Map<string, SourcedCalendarEvent[]>();
  for (const record of records) {
    const event = record.event;
    if (!isApprovedConsultation(event) &&
        consultationLikeTitleReason(event.summary) === null) continue;
    if (!event.id) throw new Error("A consultation-like event has no identity");
    const identity = event.iCalUID
      ? `uid:${event.iCalUID}|${instanceIdentity(event)}`
      : `calendar:${record.calendarId}|${event.id}`;
    const copies = unique.get(identity) ?? [];
    copies.push(record);
    unique.set(identity, copies);
  }

  const result: Array<{ event: CalendarEvent; planner: string | null }> = [];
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
      .sort((a, b) => (b.event.updated ?? "").localeCompare(a.event.updated ?? "") ||
        Number(b.event.status === "cancelled") - Number(a.event.status === "cancelled"))[0];
    const event = authoritative.event;
    if (event.status !== "confirmed" ||
        (!isApprovedConsultation(event) &&
          consultationLikeTitleReason(event.summary) === null)) continue;
    result.push({ event, planner });
  }
  return result;
}

/** Retain no client names, emails, descriptions, event IDs, or titles in the aggregate. */
export function summarizeCalendarEvents(
  records: SourcedCalendarEvent[],
  start: string,
  end: string,
): CalendarDayBookings[] {
  const days = new Map<string, CalendarDayBookings>();
  const initializeDay = (day: string): CalendarDayBookings => ({
    day, bookings: 0, byPlanner: {}, unattributed: 0,
    excludedByTitle: {},
    excludedByTitleUnattributed: {
      discovery_title: 0,
      planning_consultation_title: 0,
      other_consultation_title: 0,
    },
  });
  for (const { event, planner } of canonicalConsultations(records)) {
    const day = eventDay(event);
    if (day < start || day >= end) continue;
    const aggregate = days.get(day) ?? initializeDay(day);
    aggregate.bookings++;
    if (planner) aggregate.byPlanner[planner] = (aggregate.byPlanner[planner] ?? 0) + 1;
    else aggregate.unattributed++;
    days.set(day, aggregate);
  }
  for (const { event, planner } of canonicalConsultationLikeEvents(records)) {
    const reason = consultationLikeTitleReason(event.summary);
    if (!reason) continue;
    const day = eventDay(event);
    if (day < start || day >= end) continue;
    const aggregate = days.get(day) ?? initializeDay(day);
    if (planner) {
      const plannerCounts = aggregate.excludedByTitle[planner] ?? {
        discovery_title: 0,
        planning_consultation_title: 0,
        other_consultation_title: 0,
      };
      plannerCounts[reason]++;
      aggregate.excludedByTitle[planner] = plannerCounts;
    } else {
      aggregate.excludedByTitleUnattributed[reason]++;
    }
    days.set(day, aggregate);
  }
  return [...days.values()].sort((a, b) => a.day.localeCompare(b.day));
}

export function countCalendarBookings(
  history: TallyCalendarHistory,
  start: string,
  end: string,
) {
  const totals = {
    bookings: 0,
    byPlanner: {} as Record<string, number>,
    unattributed: 0,
    excludedByTitle: {} as Record<string, Record<ConsultationLikeTitleReason, number>>,
    excludedByTitleUnattributed: {
      discovery_title: 0,
      planning_consultation_title: 0,
      other_consultation_title: 0,
    },
  };
  for (const day of history.days) {
    if (day.day < start || day.day >= end) continue;
    totals.bookings += day.bookings;
    totals.unattributed += day.unattributed;
    for (const [planner, count] of Object.entries(day.byPlanner)) {
      totals.byPlanner[planner] = (totals.byPlanner[planner] ?? 0) + count;
    }
    for (const [planner, counts] of Object.entries(day.excludedByTitle)) {
      const plannerTotals = totals.excludedByTitle[planner] ?? {
        discovery_title: 0,
        planning_consultation_title: 0,
        other_consultation_title: 0,
      };
      for (const reason of CONSULTATION_LIKE_TITLE_REASONS) {
        plannerTotals[reason] += counts[reason] ?? 0;
      }
      totals.excludedByTitle[planner] = plannerTotals;
    }
    for (const reason of CONSULTATION_LIKE_TITLE_REASONS) {
      totals.excludedByTitleUnattributed[reason] += day.excludedByTitleUnattributed[reason] ?? 0;
    }
  }
  const attributedBookings = Object.values(totals.byPlanner).reduce((sum, count) => sum + count, 0);
  if (attributedBookings + totals.unattributed !== totals.bookings) {
    throw new Error("Calendar booking diagnostics do not reconcile with the recognized total");
  }
  return totals;
}

export async function fetchCalendarHistory(
  end: string,
  request: (path: string) => Promise<Response>,
): Promise<TallyCalendarHistory> {
  const records: SourcedCalendarEvent[][] = [];
  for (const calendar of PLANNER_CALENDARS) {
    const events: SourcedCalendarEvent[] = [];
    for (const searchTerm of CONSULTATION_SEARCH_TERMS) {
      let pageToken: string | undefined;
      let inspected = 0;
      let pages = 0;
      do {
        const retiredCutoff = RETIRED_PLANNER_CUTOFFS[calendar.planner];
        const calendarEnd = retiredCutoff && retiredCutoff < end ? retiredCutoff : end;
        const query = new URLSearchParams({
          timeMin: torontoMidnight(CALENDAR_HISTORY_START),
          timeMax: torontoMidnight(calendarEnd),
          timeZone: "America/Toronto",
          q: searchTerm,
          singleEvents: "true",
          orderBy: "startTime",
          showDeleted: "true",
          maxResults: String(Math.min(250, MAX_EVENTS_PER_CALENDAR - inspected)),
          fields: "nextPageToken,items(id,iCalUID,status,summary,description,start,end,organizer,recurringEventId,originalStartTime,updated,attendees(email,organizer,resource,responseStatus),attendeesOmitted)",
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
    }
    records.push(events);
  }
  const allRecords = records.flat();
  const approvedRecords = new Map<string, SourcedCalendarEvent>();
  for (const record of allRecords) {
    if (!isApprovedConsultation(record.event) && !isAdHocConsultation(record.event)) continue;
    const key = `${record.calendarId}|${record.event.id}`;
    const previous = approvedRecords.get(key);
    if (!previous || (record.event.updated ?? "") > (previous.event.updated ?? "")) {
      approvedRecords.set(key, record);
    }
  }
  return {
    start: CALENDAR_HISTORY_START,
    end,
    verifiedAt: new Date().toISOString(),
    days: summarizeCalendarEvents(allRecords, CALENDAR_HISTORY_START, end),
    // Keep client identities only for approved consultation records used by matching.
    records: [...approvedRecords.values()],
  };
}

type CachedCalendarHistory = { refreshToken?: string; value: TallyCalendarHistory; expiresAt: number };
// Private identities stay only in short-lived process memory, never the database.
let cachedHistory: CachedCalendarHistory | undefined;
const pending = new Map<string, Promise<TallyCalendarHistory>>();

export function getTallyCalendarHistory(end: string, refreshToken?: string): Promise<TallyCalendarHistory> {
  const key = end;
  const running = pending.get(key);
  if (running) return running;
  const job = (async () => {
    if (cachedHistory && cachedHistory.value.end === end && cachedHistory.expiresAt > Date.now()) {
      if (!refreshToken || cachedHistory.refreshToken === refreshToken) return cachedHistory.value;
    }
    const connectors = new ReplitConnectors();
    const value = await fetchCalendarHistory(
      end, (path) => connectors.proxy("google-calendar", path, { method: "GET" }),
    );
    cachedHistory = { value, refreshToken, expiresAt: Date.now() + CACHE_TTL_MS };
    return value;
  })().finally(() => pending.delete(key));
  pending.set(key, job);
  return job;
}
