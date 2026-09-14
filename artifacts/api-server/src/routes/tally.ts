import { Router, type IRouter, type Request } from "express";
import {
  GetTallyFollowUpsResponse,
  GetTallyPlannersResponse,
  GetTallySummaryResponse,
  GetTallyTrendsResponse,
} from "@workspace/api-zod";
import {
  getTallySlackAggregate,
  type TallySlackAggregate,
} from "../lib/tally-slack";

const router: IRouter = Router();
type ReportingRange = "week" | "4weeks" | "12weeks" | "all";

const followUps: unknown[] = [];

const fallbackSlackAggregate: TallySlackAggregate = {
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
  verifiedAt: "2026-09-14T14:11:55.005Z",
};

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
  let slack = fallbackSlackAggregate;
  let sourceStatus: "live" | "fallback" = "live";

  try {
    slack = await getTallySlackAggregate();
  } catch (error) {
    sourceStatus = "fallback";
    req.log.warn(
      { err: error },
      "Slack Tally retrieval failed; using verified digest snapshot",
    );
  }

  const partialSubmissions = 5;
  const submissions = slack.completedSubmissions + partialSubmissions;
  const calendarConversions = 6;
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
    "Vikki",
  ];
  const plannerOrder = ["Andrea", "Jennifer", "Vikki", "Shay"];
  const rangeLabels: Record<ReportingRange, string> = {
    week: "Sep 7–14, 2026",
    "4weeks": "Last 4 weeks · 1 verified week available",
    "12weeks": "Last 12 weeks · 1 verified week available",
    all: "All available history · 1 verified week",
  };

  const preferenceBreakdown = preferenceOrder.map((preference) => {
    const completed = slack.preferences[preference] ?? 0;
    const partial = partialPreferenceCounts[preference] ?? 0;
    return {
      preference,
      leads: completed + partial,
      completed,
      partial,
      booked: bookedByPreference[preference] ?? 0,
    };
  });

  const planners = plannerOrder.map((planner) => {
    const preferred = slack.preferences[planner] ?? 0;
    const assigned =
      (slack.assignments[planner] ?? 0) +
      (partialAssignmentCounts[planner] ?? 0);
    const bookings = bookingCounts[planner] ?? 0;

    return {
      planner,
      preferred,
      assigned,
      bookings,
      conversionRate:
        assigned > 0 ? Number(((bookings / assigned) * 100).toFixed(1)) : 0,
      shareOfBookings: Number(
        ((bookings / calendarConversions) * 100).toFixed(1),
      ),
    };
  });

  return {
    sourceStatus,
    summary: {
      periodLabel: rangeLabels[reportingRange],
      generatedAt: "2026-09-14T14:11:55.005Z",
      sourceStatus,
      sourceVerifiedAt: slack.verifiedAt,
      sourceDetail:
        sourceStatus === "live"
          ? reportingRange === "week"
            ? "Live #tally submissions; verified digest supplies partial and calendar metrics"
            : "1 verified week available; longer-term views will expand as weekly records accumulate"
          : "Slack unavailable; showing the verified Sep 7–14 digest snapshot",
      submissions,
      completedSubmissions: slack.completedSubmissions,
      partialSubmissions,
      calendarConversions,
      unmatchedSubmissions: submissions - calendarConversions,
      conversionRate: Number(
        ((calendarConversions / submissions) * 100).toFixed(1),
      ),
      assignedBookings: calendarConversions,
      bookingRate: Number(
        ((calendarConversions / submissions) * 100).toFixed(1),
      ),
      pendingFollowUps: 7,
      followUpsAssigned: 3,
      assignmentCalendarMismatches: 1,
      coverage: "Complete across Tally and all four planner calendars",
      themes: [
        "Retirement and decumulation planning",
        "Tax efficiency and registered accounts",
        "Cross-border and foreign assets or tax",
        "DIY investing and portfolio guidance",
        "Estate planning",
      ],
      preferenceBreakdown,
    },
    trends: [
      {
        week: "Sep 7–14",
        submissions,
        calendarConversions,
        assignedBookings: calendarConversions,
      },
    ],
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