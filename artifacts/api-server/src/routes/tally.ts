import { Router, type IRouter } from "express";
import {
  GetTallyFollowUpsResponse,
  GetTallyPlannersResponse,
  GetTallySummaryResponse,
  GetTallyTrendsResponse,
} from "@workspace/api-zod";

const router: IRouter = Router();

const trends = [
  { week: "Sep 7–14", submissions: 19, calendarConversions: 6, assignedBookings: 6 },
];

const planners = [
  {
    planner: "Andrea",
    preferred: 1,
    assigned: 3,
    bookings: 3,
    conversionRate: 100,
    shareOfBookings: 50,
  },
  {
    planner: "Jennifer",
    preferred: 0,
    assigned: 6,
    bookings: 2,
    conversionRate: 33.3,
    shareOfBookings: 33.3,
  },
  {
    planner: "Vikki",
    preferred: 1,
    assigned: 0,
    bookings: 1,
    conversionRate: 0,
    shareOfBookings: 16.7,
  },
  {
    planner: "Shay",
    preferred: 2,
    assigned: 1,
    bookings: 0,
    conversionRate: 0,
    shareOfBookings: 0,
  },
];

const followUps: unknown[] = [];

router.get("/tally/summary", (_req, res) => {
  res.json(
    GetTallySummaryResponse.parse({
      periodLabel: "Sep 7–14, 2026 · Slack digest",
      generatedAt: "2026-09-14T14:11:55.005Z",
      submissions: 19,
      completedSubmissions: 14,
      partialSubmissions: 5,
      calendarConversions: 6,
      unmatchedSubmissions: 13,
      conversionRate: 31.6,
      assignedBookings: 6,
      bookingRate: 31.6,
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
      preferenceBreakdown: [
        { preference: "Missing preference", leads: 9, completed: 5, partial: 4, booked: 0 },
        { preference: "No preference", leads: 6, completed: 5, partial: 1, booked: 4 },
        { preference: "Shay", leads: 2, completed: 2, partial: 0, booked: 0 },
        { preference: "Andrea", leads: 1, completed: 1, partial: 0, booked: 1 },
        { preference: "Vikki", leads: 1, completed: 1, partial: 0, booked: 1 },
      ],
    }),
  );
});

router.get("/tally/trends", (_req, res) => {
  res.json(GetTallyTrendsResponse.parse(trends));
});

router.get("/tally/planners", (_req, res) => {
  res.json(GetTallyPlannersResponse.parse(planners));
});

router.get("/tally/follow-ups", (_req, res) => {
  res.json(GetTallyFollowUpsResponse.parse(followUps));
});

export default router;