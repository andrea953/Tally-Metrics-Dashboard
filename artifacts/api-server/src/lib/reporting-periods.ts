import { addDays, torontoDate, weekStart } from "./tally-slack";
import { ACTIVE_PLANNERS, CALENDAR_HISTORY_START } from "./tally-calendar";

export type CalendarInterval = "week" | "month" | "quarter" | "year";
export function validReportingPeriod(period: string, today: string) {
  const at = new Date(`${period}T12:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(period) && Number.isFinite(at.getTime()) &&
    at.toISOString().slice(0, 10) === period && period <= today;
}
export function calendarBounds(interval: CalendarInterval, day: string) {
  const year = Number(day.slice(0, 4));
  const month = Number(day.slice(5, 7)) - 1;
  const date = (y: number, m: number) => new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
  const start = interval === "week" ? weekStart(`${day}T12:00:00Z`)
    : interval === "year" ? date(year, 0)
    : date(year, interval === "quarter" ? Math.floor(month / 3) * 3 : month);
  const end = interval === "week" ? addDays(start, 7)
    : interval === "year" ? date(year + 1, 0)
    : date(year, Number(start.slice(5, 7)) - 1 + (interval === "quarter" ? 3 : 1));
  return { start, end };
}

export function periodLabel(interval: CalendarInterval, start: string) {
  return interval === "year" ? start.slice(0, 4)
    : interval === "quarter" ? `Q${Math.floor((Number(start.slice(5, 7)) - 1) / 3) + 1} ${start.slice(0, 4)}`
    : new Intl.DateTimeFormat("en-CA", {
      timeZone: "UTC", year: "numeric", month: "short", ...(interval === "week" ? { day: "numeric" } : {}),
    }).format(new Date(`${start}T12:00:00Z`));
}

/** Source-clipped calendar buckets; unknown months before coverage are never zero-filled. */
export function calendarBuckets(interval: CalendarInterval, start: string, end: string) {
  const result = [];
  for (let day = start; day < end;) {
    const bounds = calendarBounds(interval, day);
    const stop = bounds.end < end ? bounds.end : end;
    result.push({
      period: periodLabel(interval, bounds.start), startDate: day, endDate: addDays(stop, -1),
      partial: day !== bounds.start || stop !== bounds.end,
    });
    day = stop;
  }
  return result;
}

export function reportingContext(range: string, planner: string, verifiedAt: string, period?: string) {
  const coverageEnd = addDays(torontoDate(verifiedAt), 1);
  const interval = (["week", "month", "quarter", "year"].includes(range) ? range : "week") as CalendarInterval;
  const requested = calendarBounds(interval, period ?? torontoDate(verifiedAt));
  const periods = calendarBuckets(interval, CALENDAR_HISTORY_START, coverageEnd).reverse().map(bucket => ({
    value: calendarBounds(interval, bucket.startDate).start,
    label: `${bucket.period}${bucket.partial ? " · partial" : ""}`,
  }));
  return {
    range, planner, period: requested.start,
    startDate: requested.start < CALENDAR_HISTORY_START ? CALENDAR_HISTORY_START : requested.start,
    endDate: addDays(requested.end < coverageEnd ? requested.end : coverageEnd, -1),
    partial: requested.start < CALENDAR_HISTORY_START || requested.end > coverageEnd,
    coverageStart: CALENDAR_HISTORY_START, coverageEnd: addDays(coverageEnd, -1), periods,
  };
}

export function prospectPlanner(record: { assignment?: string; preference: string }): string | null {
  if (record.assignment === "Jennifer") return null;
  return record.assignment && ACTIVE_PLANNERS.includes(record.assignment as typeof ACTIVE_PLANNERS[number]) ? record.assignment
    : ACTIVE_PLANNERS.includes(record.preference as typeof ACTIVE_PLANNERS[number]) ? record.preference : null;
}
