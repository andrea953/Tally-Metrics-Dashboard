import { Router, type IRouter, type Request } from "express";
import {
  GetTallyFollowUpsResponse,
  GetTallyPlannersResponse,
  GetTallySummaryResponse,
  GetTallyTrendsResponse,
} from "@workspace/api-zod";
import {
  getTallySlackAggregate,
  addDays,
  torontoDate,
  type TallySlackAggregate,
} from "../lib/tally-slack";
import {
  CALENDAR_HISTORY_START,
  countCalendarBookings,
  getTallyCalendarHistory,
  type TallyCalendarHistory,
} from "../lib/tally-calendar";
import { matchSubmissions, type TallySubmission } from "../lib/tally-matching";
import { countTallyRecords, getTallySourceHistory, type TallySourceHistory } from "../lib/tally-source";

const router: IRouter = Router();
type ReportingRange = "week" | "4weeks" | "12weeks" | "all";

const followUps: unknown[] = [];
const verifiedHistoricalDigest = {
  periodLabel: "Sep 7–14, 2026",
  submissions: 19,
  completedSubmissions: 14,
  partialSubmissions: 5,
  calendarBookings: 6,
  conversionRate: 31.6,
  unmatchedSubmissions: 13,
  pendingFollowUps: 7,
  followUpsAssigned: 3,
  assignmentCalendarMismatches: 1,
  preferences: [
    { preference: "Missing preference", leads: 9, completed: 5, partial: 4, booked: 0 },
    { preference: "No preference", leads: 6, completed: 5, partial: 1, booked: 4 },
    { preference: "Shay", leads: 2, completed: 2, partial: 0, booked: 0 },
    { preference: "Andrea", leads: 1, completed: 1, partial: 0, booked: 1 },
    { preference: "Jennifer", leads: 0, completed: 0, partial: 0, booked: 0 },
    { preference: "Vikki", leads: 1, completed: 1, partial: 0, booked: 1 },
  ],
  assignments: [
    { planner: "Andrea", assigned: 3, bookings: 3 },
    { planner: "Jennifer", assigned: 6, bookings: 2 },
    { planner: "Vikki", assigned: 0, bookings: 1 },
    { planner: "Shay", assigned: 1, bookings: 0 },
    { planner: "Unassigned", assigned: 9, bookings: null },
  ],
  themes: [
    "Retirement and decumulation planning",
    "Tax efficiency and registered accounts",
    "Cross-border and foreign assets or tax",
    "DIY investing and portfolio guidance",
    "Estate planning",
  ],
};

const fallbackSlackAggregate: TallySlackAggregate = {
  weekStart: "2026-09-07",
  completedSubmissions: 14,
  preferences: {
    "Missing preference": 5,
    "No preference": 5,
    Shay: 2,
    Andrea: 1,
    Vikki: 1,
  },
  assignments: {
    Unassigned: 5,
    Jennifer: 5,
    Andrea: 3,
    Shay: 1,
  },
};

function dateLabel(day: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC", month: "short", day: "numeric",
  }).format(new Date(`${day}T12:00:00Z`));
}

async function getDataset(req: Request) {
  const requestedRange =
    typeof req.query["range"] === "string" ? req.query["range"] : "week";
  const reportingRange: ReportingRange = [
    "week",
    "4weeks",
    "12weeks",
    "all",
  ].includes(requestedRange)
    ? (requestedRange as ReportingRange)
    : "week";
  let weeks = [fallbackSlackAggregate];
  let verifiedAt = "2026-09-14T14:11:55.005Z";
  let latestSubmissionAt = verifiedAt;
  let sourceStatus: "live" | "fallback" = "live";
  let submissionsForMatching: TallySubmission[] = [];
  let tallyHistory: TallySourceHistory | undefined;

  try {
    tallyHistory = await getTallySourceHistory(
      typeof req.query["refresh"] === "string" ? req.query["refresh"] : undefined,
    );
  } catch (error) {
    req.log.warn({ err: error }, "Tally source sync failed; partial counts are unavailable");
  }
  try {
    const history = tallyHistory ?? await getTallySlackAggregate(
      typeof req.query["refresh"] === "string" ? req.query["refresh"] : undefined,
    );
    weeks = history.weeks;
    verifiedAt = history.verifiedAt;
    latestSubmissionAt = history.latestSubmissionAt;
    submissionsForMatching = history.submissions;
  } catch (error) {
    sourceStatus = "fallback";
    req.log.warn(
      { err: error },
      "Slack Tally retrieval failed; using verified digest snapshot",
    );
  }

  const latestWeek = weeks[weeks.length - 1].weekStart;
  const weekEnd = addDays(latestWeek, 7);
  const checkedDayEnd = addDays(torontoDate(verifiedAt), 1);
  const end = sourceStatus === "live" && checkedDayEnd < weekEnd ? checkedDayEnd : weekEnd;
  const rangeWeeks = reportingRange === "week" ? 1 : reportingRange === "4weeks" ? 4 : 12;
  const earliestWeek = sourceStatus === "fallback" ? weeks[0].weekStart : CALENDAR_HISTORY_START;
  const requestedStart = addDays(latestWeek, -(rangeWeeks - 1) * 7);
  const start = sourceStatus === "fallback" || reportingRange === "all"
    ? earliestWeek
    : requestedStart < earliestWeek ? earliestWeek : requestedStart;
  const selectedWeeks = weeks.filter((week) =>
    week.weekStart < end && addDays(week.weekStart, 7) > start);
  let calendarHistory: TallyCalendarHistory | undefined;
  const today = torontoDate(new Date().toISOString());
  const observationEnd = addDays(today > end ? today : end, 90);
  if (sourceStatus === "live") {
    try {
      calendarHistory = await getTallyCalendarHistory(
        observationEnd,
        typeof req.query["refresh"] === "string" ? req.query["refresh"] : undefined,
      );
    } catch (error) {
      req.log.warn({ err: error }, "Google Calendar consultation sync failed; no partial totals shown");
    }
  }
  const calendarTotals = calendarHistory ? countCalendarBookings(calendarHistory, start, end) : null;
  const matching = calendarHistory?.records
    ? matchSubmissions(submissionsForMatching, calendarHistory.records, start, end) : null;
  const slack = {
    completedSubmissions: 0,
    preferences: {} as Record<string, number>,
    assignments: {} as Record<string, number>,
  };
  for (const week of selectedWeeks) {
    slack.completedSubmissions += week.completedSubmissions;
    for (const category of ["preferences", "assignments"] as const) {
      for (const [name, count] of Object.entries(week[category])) {
        slack[category][name] = (slack[category][name] ?? 0) + count;
      }
    }
  }
  const tallyTotals = tallyHistory ? countTallyRecords(tallyHistory, start, end) : null;
  const partialSubmissions = tallyTotals?.partial ?? null;
  const submissions = tallyTotals?.total ?? null;
  const calendarConversions = matching?.matchedSubmissions ?? null;
  const calendarBookings = calendarTotals?.bookings ?? null;
  const partialPreferenceCounts: Record<string, number> = {};
  const partialAssignmentCounts: Record<string, number> = {};
  for (const record of tallyTotals?.records ?? []) {
    if (record.completed) continue;
    partialPreferenceCounts[record.preference] = (partialPreferenceCounts[record.preference] ?? 0) + 1;
    partialAssignmentCounts[record.assignment] = (partialAssignmentCounts[record.assignment] ?? 0) + 1;
  }
  const preferenceOrder = [...new Set([
    "Missing preference",
    "No preference",
    "Shay",
    "Andrea",
    "Jennifer",
    "Vikki",
    ...Object.keys(slack.preferences),
    ...Object.keys(partialPreferenceCounts),
  ])];
  const plannerOrder = ["Andrea", "Jennifer", "Vikki", "Shay"];
  const periodLabel = `${dateLabel(start)}–${dateLabel(end)}, ${end.slice(0, 4)}`;

  const preferenceBreakdown = preferenceOrder.map((preference) => {
    const completed = slack.preferences[preference] ?? 0;
    const partial = tallyTotals ? partialPreferenceCounts[preference] ?? 0 : null;
    return {
      preference,
      leads: partial === null ? null : completed + partial,
      completed,
      partial,
      matchEligible: matching ? matching.eligibleByPreference[preference] ?? 0 : null,
      booked: matching?.byPreference
        ? completed > 0 && !matching.eligibleByPreference[preference] ? null : matching.byPreference[preference] ?? 0
        : null,
    };
  });

  const planners = plannerOrder.map((planner) => {
    const preferred = slack.preferences[planner] ?? 0;
    const assigned =
      (slack.assignments[planner] ?? 0) +
      (partialAssignmentCounts[planner] ?? 0);
    const bookings = calendarTotals
      ? calendarTotals.byPlanner[planner] ?? 0
      : null;

    return {
      planner,
      preferred,
      assigned,
      bookings,
      conversionRate:
        null,
      shareOfBookings: bookings === null || calendarBookings === null ? null
        : calendarBookings > 0 ? Number(((bookings / calendarBookings) * 100).toFixed(1)) : 0,
    };
  });

  return {
    sourceStatus,
    summary: {
      periodLabel: sourceStatus === "fallback" ? `${periodLabel} · historical fallback` : periodLabel,
      generatedAt: new Date().toISOString(),
      sourceStatus,
      sourceVerifiedAt: verifiedAt,
      sourceDetail:
        sourceStatus === "live"
          ? `${tallyHistory ? "Tally API" : "Slack #tally"} checked through ${dateLabel(torontoDate(verifiedAt))}. Latest submission ${dateLabel(torontoDate(latestSubmissionAt))}. The Sep 7–14 historical digest is shown separately below.`
          : "Slack unavailable; showing the verified Sep 7–14 digest snapshot",
      submissionSourceStatus: tallyTotals ? "full" : sourceStatus === "live" ? "completed_only" : "historical",
      submissionSourceDetail: tallyTotals
        ? `Tally form “Modern Cents Consultation Booking”: all completed and partial records since Aug 1, 2026, paginated and reconciled with source totals; deduplicated by submission ID, not people or email. Dates use submittedAt in Toronto time. Current statuses as checked ${new Date(verifiedAt).toLocaleString("en-CA", { timeZone: "America/Toronto" })}; current-day counts are through this check, not future activity.`
        : "Full Tally coverage unavailable. Total and partial submissions are unavailable, not zero; historical digest counts are kept separately dated.",
      calendarSourceStatus: calendarHistory ? "live" : "unavailable",
      calendarSourceVerifiedAt: calendarHistory?.verifiedAt ?? null,
      calendarSourceDetail: calendarHistory
        ? `All four planner calendars synced for ${dateLabel(CALENDAR_HISTORY_START)}–${dateLabel(observationEnd)}, ${observationEnd.slice(0, 4)} (end exclusive). Only confirmed “Complimentary Consultation with …” events; shared events count once. Appointment totals still use the selected reporting window.`
        : "Live calendar sync unavailable; no partial or stale calendar totals are shown. Historical digest figures remain separately dated.",
      calendarUnattributedBookings: calendarTotals?.unattributed ?? null,
      submissions,
      completedSubmissions: slack.completedSubmissions,
      partialSubmissions,
      calendarConversions,
      unmatchedSubmissions: matching?.withoutVerifiedMatch ?? null,
      conversionRate: matching?.conversionRate ?? null,
      assignedBookings: calendarBookings,
      bookingRate: null,
      pendingFollowUps: null,
      followUpsAssigned: null,
      assignmentCalendarMismatches: null,
      matching: matching ? {
        eligibleSubmissions: matching.eligibleSubmissions,
        excludedSubmissions: matching.excludedSubmissions,
        matchedSubmissions: matching.matchedSubmissions,
        withoutVerifiedMatch: matching.withoutVerifiedMatch,
        missingIdentityEvents: matching.missingIdentityEvents,
        ambiguousIdentityEvents: matching.ambiguousIdentityEvents,
        observationEnd,
        detail: `Observed email-match rate, not all-lead conversion: denominator is completed submissions in this window with one valid client email appearing once in verified ${tallyHistory ? "Tally" : "Slack"} history since Aug 1. Missing emails and repeated emails are excluded; partial submissions ${tallyTotals ? "are shown in intake totals but excluded from this completed-submission match rate" : "are unavailable, not zero"}. Numerator counts each eligible submission once when exactly one non-staff, non-organizer, non-declined client attendee has that email and the confirmed appointment starts on or after the submission. Later appointments through the observation end are included; this association does not establish when the booking was made. No verified match does not mean no booking. Ambiguous or missing attendees are not inferred.`,
      } : null,
      coverage: `${tallyTotals ? "Completed and partial Tally submissions, deduplicated by submission ID, through the source check." : "Completed notifications only; total and partial-submission coverage unavailable."} ${calendarHistory ? "Confirmed calendar consultations use appointment start dates; matched completed submissions can include later appointments." : "Calendar coverage unavailable."} EA follow-up status and consultation themes require separate records.`,
      themes: [],
      preferenceBreakdown,
      historicalDigest: verifiedHistoricalDigest,
    },
    trends: (() => {
      const result = [];
      for (let day = start; day < end;) {
        const weekday = new Date(`${day}T12:00:00Z`).getUTCDay();
        const nextMonday = addDays(day, ((8 - weekday) % 7) || 7);
        const bucketEnd = nextMonday < end ? nextMonday : end;
        result.push({
          week: `${dateLabel(day)}–${dateLabel(bucketEnd)}`,
          submissions: weeks.filter((week) =>
            week.weekStart < bucketEnd && addDays(week.weekStart, 7) > day)
            .reduce((total, week) => total + week.completedSubmissions, 0),
          calendarConversions: calendarHistory?.records
            ? matchSubmissions(submissionsForMatching, calendarHistory.records, day, bucketEnd).matchedSubmissions
            : null,
          assignedBookings: calendarHistory
            ? countCalendarBookings(calendarHistory, day, bucketEnd).bookings
            : null,
        });
        day = bucketEnd;
      }
      return result;
    })(),
    planners,
  };
}

router.get("/tally/summary", async (req, res): Promise<void> => {
  const dataset = await getDataset(req);
  res.json(
    GetTallySummaryResponse.parse(dataset.summary),
  );
});

router.get("/tally/trends", async (req, res): Promise<void> => {
  const dataset = await getDataset(req);
  res.json(GetTallyTrendsResponse.parse(dataset.trends));
});

router.get("/tally/planners", async (req, res): Promise<void> => {
  const dataset = await getDataset(req);
  res.json(GetTallyPlannersResponse.parse(dataset.planners));
});

router.get("/tally/follow-ups", (_req, res) => {
  res.json(GetTallyFollowUpsResponse.parse(followUps));
});

export default router;