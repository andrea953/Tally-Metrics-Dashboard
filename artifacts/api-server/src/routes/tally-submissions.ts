import { Router, type IRouter, type Request, type Response } from "express";
import {
  GetTallySubmissionParams,
  GetTallySubmissionResponse,
  GetTallySubmissionsQueryParams,
  GetTallySubmissionsResponse,
} from "@workspace/api-zod";
import { getTallySourceHistory } from "../lib/tally-source";
import { addDays, torontoDate } from "../lib/tally-slack";
import { getTallyCalendarHistory } from "../lib/tally-calendar";
import { matchSubmissionBookings, type SubmissionBooking } from "../lib/tally-matching";
import { requireTeamMember } from "../middlewares/require-team-member";

const router: IRouter = Router();
router.use(requireTeamMember);
const PAGE_SIZE = 25;

function privateResponse(res: Response): void {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Vary", "Cookie");
}

async function getBookingMatches(req: Request, history: Awaited<ReturnType<typeof getTallySourceHistory>>) {
  let calendarRecords;
  try {
    const observationEnd = addDays(torontoDate(new Date().toISOString()), 90);
    calendarRecords = (await getTallyCalendarHistory(observationEnd)).records;
  } catch (error) {
    req.log.warn({ err: error }, "Google Calendar consultation sync failed; submission booking statuses unavailable");
  }
  return {
    complimentary: matchSubmissionBookings(history.submissions, calendarRecords),
    ad_hoc: matchSubmissionBookings(history.submissions, calendarRecords, "ad_hoc"),
  };
}

function bookingForRecord(
  record: Awaited<ReturnType<typeof getTallySourceHistory>>["records"][number],
  matches: Awaited<ReturnType<typeof getBookingMatches>>,
): SubmissionBooking {
  if (!record.completed) {
    return { bookingStatus: "partial_submission", meetingAt: null, meetingPlanner: null };
  }
  return (record.consultationType === "ad_hoc" ? matches.ad_hoc : matches.complimentary).get(record.id) ?? {
    bookingStatus: "not_verifiable",
    meetingAt: null,
    meetingPlanner: null,
  };
}

router.get(
  "/tally/submissions",
  async (req, res): Promise<void> => {
    privateResponse(res);
    const parsed = GetTallySubmissionsQueryParams.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid submissions page or status filter." });
      return;
    }

    try {
      const history = await getTallySourceHistory();
      const bookingMatches = await getBookingMatches(req, history);
      const filtered = history.records
        .filter((record) =>
          parsed.data.status === "all" ||
          (parsed.data.status === "completed" ? record.completed : !record.completed),
        )
        .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
      const start = (parsed.data.page - 1) * PAGE_SIZE;
      const records = filtered.slice(start, start + PAGE_SIZE).map((record) => ({
        id: record.id,
        submittedAt: record.submittedAt,
        completed: record.completed,
        preference: record.preference,
        assignment: record.assignment,
        consultationType: record.consultationType ?? "unspecified",
        ...bookingForRecord(record, bookingMatches),
      }));

      res.json(GetTallySubmissionsResponse.parse({
        records,
        total: filtered.length,
        page: parsed.data.page,
        pageSize: PAGE_SIZE,
        coverageStart: history.coverageStart,
        verifiedAt: history.verifiedAt,
      }));
    } catch (error) {
      req.log.error({ err: error }, "Could not load complete Tally submission history");
      res.status(503).json({ error: "Tally submissions are temporarily unavailable." });
    }
  },
);

router.get(
  "/tally/submissions/:id",
  async (req, res): Promise<void> => {
    privateResponse(res);
    const parsed = GetTallySubmissionParams.safeParse(req.params);
    if (!parsed.success) {
      res.status(404).json({ error: "Submission not found." });
      return;
    }

    try {
      const history = await getTallySourceHistory();
      const record = history.records.find(({ id }) => id === parsed.data.id);
      if (!record) {
        res.status(404).json({ error: "Submission not found." });
        return;
      }

      const bookingMatches = await getBookingMatches(req, history);
      res.json(GetTallySubmissionResponse.parse({
        id: record.id,
        submittedAt: record.submittedAt,
        completed: record.completed,
        preference: record.preference,
        assignment: record.assignment,
        consultationType: record.consultationType ?? "unspecified",
        ...bookingForRecord(record, bookingMatches),
        answers: record.answers,
      }));
    } catch (error) {
      req.log.error({ err: error }, "Could not load Tally submission details");
      res.status(503).json({ error: "Submission details are temporarily unavailable." });
    }
  },
);

export default router;
