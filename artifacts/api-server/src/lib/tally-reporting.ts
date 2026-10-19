import { addDays, torontoDate, weekStart } from "./tally-slack";
import { CALENDAR_HISTORY_START } from "./tally-calendar";
import type { TallySubmission } from "./tally-matching";

export type ReportingRange = "week" | "4weeks" | "12weeks" | "all";

/** Rolling ranges include today and never borrow dates from the latest submission. */
export function reportingWindow(range: ReportingRange, verifiedAt: string) {
  const end = addDays(torontoDate(verifiedAt), 1);
  const requestedStart = range === "all" ? CALENDAR_HISTORY_START
    : range === "week" ? weekStart(verifiedAt)
    : addDays(end, range === "4weeks" ? -28 : -84);
  return { start: requestedStart < CALENDAR_HISTORY_START ? CALENDAR_HISTORY_START : requestedStart, end };
}

/** Per-record boundaries matter when a rolling window begins mid-week. */
export function summarizeCompletedIntake(
  submissions: Pick<TallySubmission, "submittedAt" | "preference" | "assignment">[],
  start: string,
  end: string,
) {
  const result = {
    completedSubmissions: 0,
    preferences: {} as Record<string, number>,
    assignments: {} as Record<string, number>,
    days: [] as string[],
  };
  for (const submission of submissions) {
    const day = torontoDate(submission.submittedAt);
    if (day < start || day >= end) continue;
    result.completedSubmissions++;
    result.days.push(day);
    result.preferences[submission.preference] = (result.preferences[submission.preference] ?? 0) + 1;
    const assignment = submission.assignment ?? "Unassigned";
    result.assignments[assignment] = (result.assignments[assignment] ?? 0) + 1;
  }
  return result;
}
