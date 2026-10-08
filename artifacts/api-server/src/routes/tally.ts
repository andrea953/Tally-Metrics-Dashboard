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

  try {
    const history = await getTallySlackAggregate(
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
  const end = addDays(latestWeek, 7);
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
  const digestAvailable = start === "2026-09-07" && latestWeek === start;
  const useDigestMetrics = digestAvailable && !calendarHistory;
  const partialSubmissions = digestAvailable ? 5 : null;
  const submissions = digestAvailable ? 19 : null;
  const calendarConversions = matching ? matching.matchedSubmissions : useDigestMetrics ? 6 : null;
  const calendarBookings = calendarTotals?.bookings ?? (useDigestMetrics ? 6 : null);
  const bookingCounts: Record<string, number> = {
    Andrea: 3,
    Jennifer: 2,
    Vikki: 1,
    Shay: 0,
  };
  const partialPreferenceCounts: Record<string, number> = {
    "Missing preference": 4,
    "No preference": 1,
  };
  const partialAssignmentCounts: Record<string, number> = {
    Jennifer: 1,
  };
  const bookedByPreference: Record<string, number> = {
    "Missing preference": 0,
    "No preference": 4,
    Shay: 0,
    Andrea: 1,
    Vikki: 1,
  };
  const preferenceOrder = [...new Set([
    "Missing preference",
    "No preference",
    "Shay",
    "Andrea",
    "Jennifer",
    "Vikki",
    ...Object.keys(slack.preferences),
  ])];
  const plannerOrder = ["Andrea", "Jennifer", "Vikki", "Shay"];
  const periodLabel = `${dateLabel(start)}–${dateLabel(end)}, ${end.slice(0, 4)}`;

  const preferenceBreakdown = preferenceOrder.map((preference) => {
    const completed = slack.preferences[preference] ?? 0;
    const partial = digestAvailable ? partialPreferenceCounts[preference] ?? 0 : null;
    return {
      preference,
      leads: partial === null ? null : completed + partial,
      completed,
      partial,
      matchEligible: matching ? matching.eligibleByPreference[preference] ?? 0 : null,
      booked: matching?.byPreference
        ? completed > 0 && !matching.eligibleByPreference[preference] ? null : matching.byPreference[preference] ?? 0
        : useDigestMetrics ? bookedByPreference[preference] ?? 0 : null,
    };
  });

  const planners = plannerOrder.map((planner) => {
    const preferred = slack.preferences[planner] ?? 0;
    const assigned =
      (slack.assignments[planner] ?? 0) +
      (digestAvailable ? partialAssignmentCounts[planner] ?? 0 : 0);
    const bookings = calendarTotals
      ? calendarTotals.byPlanner[planner] ?? 0
      : useDigestMetrics ? bookingCounts[planner] ?? 0 : null;

    return {
      planner,
      preferred,
      assigned,
      bookings,
      conversionRate:
        calendarTotals || bookings === null ? null : assigned > 0 ? Number(((bookings / assigned) * 100).toFixed(1)) : 0,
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
          ? `Slack #tally checked for new submissions through ${dateLabel(torontoDate(latestSubmissionAt))}. ${digestAvailable ? "Matching verified digest available." : "No matching digest for this window; the Sep 7–14 historical digest is shown separately below."}`
          : "Slack unavailable; showing the verified Sep 7–14 digest snapshot",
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
      unmatchedSubmissions: matching ? matching.withoutVerifiedMatch : useDigestMetrics ? 13 : null,
      conversionRate: matching ? matching.conversionRate : useDigestMetrics ? 31.6 : null,
      assignedBookings: calendarBookings,
      bookingRate: useDigestMetrics ? 31.6 : null,
      pendingFollowUps: digestAvailable ? 7 : null,
      followUpsAssigned: digestAvailable ? 3 : null,
      assignmentCalendarMismatches: useDigestMetrics ? 1 : null,
      matching: matching ? {
        eligibleSubmissions: matching.eligibleSubmissions,
        excludedSubmissions: matching.excludedSubmissions,
        matchedSubmissions: matching.matchedSubmissions,
        withoutVerifiedMatch: matching.withoutVerifiedMatch,
        missingIdentityEvents: matching.missingIdentityEvents,
        ambiguousIdentityEvents: matching.ambiguousIdentityEvents,
        observationEnd,
        detail: "Observed email-match rate, not all-lead conversion: denominator is completed submissions in this window with one valid client email appearing once in verified Slack history. Missing emails and repeated emails are excluded; partial submissions are unavailable, not zero. Numerator counts each eligible submission once when exactly one non-staff, non-organizer, non-declined client attendee has that email and the confirmed appointment starts on or after the submission. Later appointments through the observation end are included; this association does not establish when the booking was made. No verified match does not mean no booking. Ambiguous or missing attendees are not inferred.",
      } : null,
      coverage: calendarHistory
        ? "Completed Tally submissions and confirmed calendar consultations. Calendar totals use appointment start dates; email-matched submissions use the submission cohort and can include later appointments. Partial submissions and EA follow-up status need separate records."
        : digestAvailable ? "Complete across Tally and all four planner calendars" : "Completed Tally submission messages only; calendar and partial-submission coverage unavailable for this window",
      themes: digestAvailable ? [
        "Retirement and decumulation planning",
        "Tax efficiency and registered accounts",
        "Cross-border and foreign assets or tax",
        "DIY investing and portfolio guidance",
        "Estate planning",
      ] : [],
      preferenceBreakdown,
      historicalDigest: useDigestMetrics ? null : verifiedHistoricalDigest,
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
            : !calendarHistory && day === "2026-09-07" ? 6 : null,
          assignedBookings: calendarHistory
            ? countCalendarBookings(calendarHistory, day, bucketEnd).bookings
            : useDigestMetrics && day === "2026-09-07" ? 6 : null,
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