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

  try {
    const history = await getTallySlackAggregate(
      typeof req.query["refresh"] === "string" ? req.query["refresh"] : undefined,
    );
    weeks = history.weeks;
    verifiedAt = history.verifiedAt;
    latestSubmissionAt = history.latestSubmissionAt;
  } catch (error) {
    sourceStatus = "fallback";
    req.log.warn(
      { err: error },
      "Slack Tally retrieval failed; using verified digest snapshot",
    );
  }

  const latestWeek = weeks[weeks.length - 1].weekStart;
  const rangeWeeks = reportingRange === "week" ? 1 : reportingRange === "4weeks" ? 4 : 12;
  const earliestWeek = weeks[0].weekStart;
  const requestedStart = addDays(latestWeek, -(rangeWeeks - 1) * 7);
  const start = sourceStatus === "fallback" || reportingRange === "all"
    ? earliestWeek
    : requestedStart < earliestWeek ? earliestWeek : requestedStart;
  const selectedWeeks = weeks.filter((week) => week.weekStart >= start);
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
  const partialSubmissions = digestAvailable ? 5 : null;
  const submissions = digestAvailable ? 19 : null;
  const calendarConversions = digestAvailable ? 6 : null;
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
  const preferenceOrder = [
    "Missing preference",
    "No preference",
    "Shay",
    "Andrea",
    "Jennifer",
    "Vikki",
  ];
  const plannerOrder = ["Andrea", "Jennifer", "Vikki", "Shay"];
  const end = addDays(latestWeek, 7);
  const periodLabel = `${dateLabel(start)}–${dateLabel(end)}, ${end.slice(0, 4)}`;

  const preferenceBreakdown = preferenceOrder.map((preference) => {
    const completed = slack.preferences[preference] ?? 0;
    const partial = digestAvailable ? partialPreferenceCounts[preference] ?? 0 : null;
    return {
      preference,
      leads: partial === null ? null : completed + partial,
      completed,
      partial,
      booked: digestAvailable ? bookedByPreference[preference] ?? 0 : null,
    };
  });

  const planners = plannerOrder.map((planner) => {
    const preferred = slack.preferences[planner] ?? 0;
    const assigned =
      (slack.assignments[planner] ?? 0) +
      (digestAvailable ? partialAssignmentCounts[planner] ?? 0 : 0);
    const bookings = digestAvailable ? bookingCounts[planner] ?? 0 : null;

    return {
      planner,
      preferred,
      assigned,
      bookings,
      conversionRate:
        bookings === null ? null : assigned > 0 ? Number(((bookings / assigned) * 100).toFixed(1)) : 0,
      shareOfBookings: bookings === null ? null : Number(((bookings / 6) * 100).toFixed(1)),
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
      submissions,
      completedSubmissions: slack.completedSubmissions,
      partialSubmissions,
      calendarConversions,
      unmatchedSubmissions: digestAvailable ? 13 : null,
      conversionRate: digestAvailable ? 31.6 : null,
      assignedBookings: calendarConversions,
      bookingRate: digestAvailable ? 31.6 : null,
      pendingFollowUps: digestAvailable ? 7 : null,
      followUpsAssigned: digestAvailable ? 3 : null,
      assignmentCalendarMismatches: digestAvailable ? 1 : null,
      coverage: digestAvailable ? "Complete across Tally and all four planner calendars" : "Completed Tally submission messages only; calendar and partial-submission coverage unavailable for this window",
      themes: digestAvailable ? [
        "Retirement and decumulation planning",
        "Tax efficiency and registered accounts",
        "Cross-border and foreign assets or tax",
        "DIY investing and portfolio guidance",
        "Estate planning",
      ] : [],
      preferenceBreakdown,
      historicalDigest: digestAvailable ? null : verifiedHistoricalDigest,
    },
    trends: (() => {
      const result = [];
      for (let day = start; day <= latestWeek; day = addDays(day, 7)) {
        result.push({
          week: `${dateLabel(day)}–${dateLabel(addDays(day, 7))}`,
          submissions: weeks.find((week) => week.weekStart === day)?.completedSubmissions ?? 0,
          calendarConversions: day === "2026-09-07" ? 6 : null,
          assignedBookings: day === "2026-09-07" ? 6 : null,
        });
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