import { canonicalConsultations, PLANNER_CALENDARS, type SourcedCalendarEvent } from "./tally-calendar";
import { matchSubmissionBookings } from "./tally-matching";
import { torontoDate } from "./tally-slack";
import type { TallySourceHistory } from "./tally-source";

export function summarizeAdHoc(
  history: Pick<TallySourceHistory, "records" | "submissions">,
  calendarRecords: SourcedCalendarEvent[] | undefined,
  start: string,
  end: string,
  planner = "all",
) {
  // Ad hoc requests have no intake planner. Attribute matches only to the
  // verified meeting host; request and unmatched totals remain planner-neutral.
  const matches = matchSubmissionBookings(history.submissions, calendarRecords, "ad_hoc");
  const selected = history.records.filter(record => record.consultationType === "ad_hoc" &&
    torontoDate(record.submittedAt) >= start && torontoDate(record.submittedAt) < end);
  const completed = selected.filter(record => record.completed);
  const eligible = completed.filter(record =>
    ["verified_booked", "no_verified_match"].includes(matches.get(record.id)?.bookingStatus ?? ""));
  const matched = completed.filter(record => matches.get(record.id)?.bookingStatus === "verified_booked" &&
    (planner === "all" || matches.get(record.id)?.meetingPlanner === planner));
  const withoutMatch = eligible.filter(record => matches.get(record.id)?.bookingStatus === "no_verified_match");
  const appointments = calendarRecords === undefined ? undefined
    : canonicalConsultations(calendarRecords, "ad_hoc").filter(({ event, planner: host }) => {
        const instant = event.start?.dateTime ?? event.start?.date;
        const day = instant ? (instant.includes("T") ? torontoDate(instant) : instant) : "";
        return day >= start && day < end && (planner === "all" || host === planner);
      });
  return {
    intakeSubmissions: selected.length,
    completedSubmissions: completed.length,
    eligibleSubmissions: calendarRecords === undefined ? null : eligible.length,
    matchedSubmissions: calendarRecords === undefined ? null : matched.length,
    withoutVerifiedMatch: calendarRecords === undefined ? null : withoutMatch.length,
    notVerifiableSubmissions: calendarRecords === undefined ? null : completed.length - eligible.length,
    calendarBookings: appointments?.length ?? null,
    unattributedCalendarBookings: appointments?.filter(event => event.planner === null).length ?? null,
    byPlanner: PLANNER_CALENDARS.filter(p => planner === "all" || p.planner === planner).map(p => ({
      planner: p.planner,
      matchedSubmissions: calendarRecords === undefined ? null
        : matched.filter(record => matches.get(record.id)?.meetingPlanner === p.planner).length,
      calendarBookings: appointments?.filter(event => event.planner === p.planner).length ?? null,
    })),
  };
}
