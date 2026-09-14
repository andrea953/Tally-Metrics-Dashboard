import { Router, type IRouter } from "express";
import {
  GetTallyFollowUpsResponse,
  GetTallyPlannersResponse,
  GetTallySummaryResponse,
  GetTallyTrendsResponse,
} from "@workspace/api-zod";

const router: IRouter = Router();

const trends = [
  { week: "Jul 20", submissions: 31, calendarConversions: 20, assignedBookings: 17 },
  { week: "Jul 27", submissions: 35, calendarConversions: 24, assignedBookings: 20 },
  { week: "Aug 3", submissions: 33, calendarConversions: 22, assignedBookings: 19 },
  { week: "Aug 10", submissions: 39, calendarConversions: 27, assignedBookings: 23 },
  { week: "Aug 17", submissions: 42, calendarConversions: 29, assignedBookings: 25 },
  { week: "Aug 24", submissions: 38, calendarConversions: 28, assignedBookings: 24 },
  { week: "Aug 31", submissions: 44, calendarConversions: 32, assignedBookings: 27 },
  { week: "Sep 7", submissions: 48, calendarConversions: 36, assignedBookings: 31 },
];

const planners = [
  {
    planner: "Adam",
    preferred: 14,
    assigned: 13,
    bookings: 12,
    conversionRate: 85.7,
    shareOfBookings: 38.7,
  },
  {
    planner: "Courtney",
    preferred: 12,
    assigned: 11,
    bookings: 9,
    conversionRate: 75,
    shareOfBookings: 29,
  },
  {
    planner: "Shawn",
    preferred: 9,
    assigned: 7,
    bookings: 6,
    conversionRate: 66.7,
    shareOfBookings: 19.4,
  },
  {
    planner: "No preference",
    preferred: 13,
    assigned: 5,
    bookings: 4,
    conversionRate: 30.8,
    shareOfBookings: 12.9,
  },
];

const followUps = [
  {
    id: "FU-1842",
    client: "Maya Thompson",
    planner: "Adam",
    status: "Overdue" as const,
    dueDate: "2026-09-12",
    submitted: "2026-09-09",
  },
  {
    id: "FU-1848",
    client: "Ethan Chen",
    planner: "Courtney",
    status: "Due today" as const,
    dueDate: "2026-09-14",
    submitted: "2026-09-10",
  },
  {
    id: "FU-1851",
    client: "Sofia Patel",
    planner: "Shawn",
    status: "Due today" as const,
    dueDate: "2026-09-14",
    submitted: "2026-09-11",
  },
  {
    id: "FU-1854",
    client: "Lucas Martin",
    planner: "Adam",
    status: "Scheduled" as const,
    dueDate: "2026-09-15",
    submitted: "2026-09-12",
  },
  {
    id: "FU-1857",
    client: "Olivia Brooks",
    planner: "Courtney",
    status: "Scheduled" as const,
    dueDate: "2026-09-16",
    submitted: "2026-09-13",
  },
];

router.get("/tally/summary", (_req, res) => {
  res.json(
    GetTallySummaryResponse.parse({
      periodLabel: "Sep 7–13, 2026 · Sample data",
      generatedAt: "2026-09-14T08:00:00-04:00",
      submissions: 48,
      calendarConversions: 36,
      conversionRate: 75,
      assignedBookings: 31,
      bookingRate: 64.6,
      pendingFollowUps: 5,
      comparisons: {
        submissions: 9.1,
        conversionRate: 2.3,
        assignedBookings: 14.8,
        pendingFollowUps: -2,
      },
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