import { Router, type IRouter, type Request, type Response } from "express";
import {
  GetTallyFollowUpsResponse,
  GetTallyPlannersResponse,
  GetTallySummaryResponse,
  GetTallyTrendsResponse,
  GetTallyHistoricalDigestResponse,
  GetTallyTrendsQueryParams,
} from "@workspace/api-zod";
import {
  addDays,
  torontoDate,
} from "../lib/tally-slack";
import {
  CALENDAR_HISTORY_START,
  ACTIVE_PLANNERS,
  RETIRED_PLANNER_CUTOFFS,
  CONSULTATION_LIKE_TITLE_REASONS,
  countCalendarBookings,
  getTallyCalendarHistory,
  type TallyCalendarHistory,
} from "../lib/tally-calendar";
import { matchSubmissions } from "../lib/tally-matching";
import { countTallyRecords } from "../lib/tally-source";
import { loadLiveIntake, LiveIntakeUnavailableError } from "../lib/tally-intake";
import {
  reportingWindow,
  summarizeCompletedIntake,
  summarizeReferralSourceReview,
  summarizeReferralSources,
  type ReportingRange,
  summarizeReferralSourceTrends,
} from "../lib/tally-reporting";
import { requireTeamMember } from "../middlewares/require-team-member";
import { withReferralCorrections } from "../lib/tally-referral-corrections";
import { sentReminderCount } from "../lib/booking-reminders";
import { calendarBuckets, prospectPlanner, reportingContext, validReportingPeriod } from "../lib/reporting-periods";
import { summarizeAdHoc } from "../lib/adhoc-tracker";

const router: IRouter = Router();
router.use(requireTeamMember);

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

function dateLabel(day: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC", month: "short", day: "numeric",
  }).format(new Date(`${day}T12:00:00Z`));
}

function titleExclusionCounts(
  counts: Record<string, number> | undefined,
) {
  return CONSULTATION_LIKE_TITLE_REASONS.map((reason) => ({
    reason,
    count: counts?.[reason] ?? 0,
  }));
}

async function getDataset(req: Request) {
  const parsed = GetTallyTrendsQueryParams.safeParse(req.query);
  if (!parsed.success) throw new ReportingQueryError("Choose a valid reporting window, planner, and trend interval.");
  const { range: reportingRange, planner, period, interval } = parsed.data;
  const today = torontoDate(new Date().toISOString());
  if (period && !validReportingPeriod(period, today)) {
    throw new ReportingQueryError("Choose a valid calendar period no later than today.");
  }
  const { history, tallyHistory: sourceTallyHistory } = await loadLiveIntake(
    typeof req.query["refresh"] === "string" ? req.query["refresh"] : undefined,
    undefined,
    (source, error) => req.log.warn({ err: error }, `${source} intake source unavailable`),
  );
  const tallyHistory = sourceTallyHistory ? await withReferralCorrections(sourceTallyHistory) : null;
  const { verifiedAt, latestSubmissionAt } = history;
  const submissionsForMatching = history.submissions;
  const selectedCompleted = submissionsForMatching.filter(record => planner === "all" || prospectPlanner(record) === planner);
  const selectedIds = new Set(selectedCompleted.map(record => record.id));
  const scopedTallyHistory = tallyHistory ? {
    ...tallyHistory, records: tallyHistory.records.filter(record => planner === "all" || prospectPlanner(record) === planner),
  } : null;
  const sourceStatus = "live" as const;

  const { start, end } = reportingWindow(reportingRange as ReportingRange, verifiedAt, period);
  if (start >= end) throw new ReportingQueryError("This period is outside the verified history available since August 1, 2026.");
  const context = reportingContext(reportingRange, planner, verifiedAt, period);
  const tallyTotals = scopedTallyHistory ? countTallyRecords(scopedTallyHistory, start, end) : null;
  const referralSourceBySubmissionId = new Map(
    (scopedTallyHistory?.records ?? [])
      .filter(record => record.completed)
      .map(record => [record.id, record.referralSource]),
  );
  let calendarHistory: TallyCalendarHistory | undefined;
  // A stable observation horizon lets period/planner changes share one verified
  // calendar scan, including the same scan used by reminder eligibility.
  const observationEnd = addDays(today, 90);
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
    ? matchSubmissions(submissionsForMatching, calendarHistory.records, start, end, referralSourceBySubmissionId, selectedIds) : null;
  const intake = summarizeCompletedIntake(selectedCompleted, start, end);
  const referralSources = tallyTotals
    ? summarizeReferralSources(tallyTotals.records)
    : null;
  const referralSourceMatches = tallyTotals && matching?.matchedByReferralSource
    ? (referralSources ?? []).map(({ category }) => ({
        category,
        eligibleSubmissions: matching.eligibleByReferralSource[category] ?? 0,
        matchedSubmissions: matching.matchedByReferralSource?.[category] ?? 0,
      }))
    : null;
  const referralSourceReview = tallyTotals
    ? summarizeReferralSourceReview(tallyTotals.records)
    : null;
  const referralSourceTrends = tallyTotals
    ? summarizeReferralSourceTrends(scopedTallyHistory!.records, CALENDAR_HISTORY_START, addDays(torontoDate(verifiedAt), 1))
    : null;
  const partialSubmissions = tallyTotals?.partial ?? null;
  const submissions = tallyTotals?.total ?? null;
  const calendarConversions = matching?.matchedSubmissions ?? null;
  const calendarBookings = calendarTotals ? planner === "all" ? calendarTotals.bookings : calendarTotals.byPlanner[planner] ?? 0 : null;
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
    "Vikki",
    ...Object.keys(intake.preferences),
    ...Object.keys(partialPreferenceCounts),
  ])];
  const plannerOrder = [...ACTIVE_PLANNERS];
  const lastDay = addDays(end, -1);
  const firstLabel = `${dateLabel(start)}${start.slice(0, 4) !== lastDay.slice(0, 4) ? `, ${start.slice(0, 4)}` : ""}`;
  const periodLabel = `${start === lastDay ? dateLabel(lastDay) : `${firstLabel}–${dateLabel(lastDay)}`}, ${lastDay.slice(0, 4)}`;

  const preferenceBreakdown = preferenceOrder.map((preference) => {
    const completed = intake.preferences[preference] ?? 0;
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
    const preferred = (intake.preferences[planner] ?? 0) + (partialPreferenceCounts[planner] ?? 0);
    const assigned =
      (intake.assignments[planner] ?? 0) +
      (partialAssignmentCounts[planner] ?? 0);
    const bookings = calendarTotals
      ? calendarTotals.byPlanner[planner] ?? 0
      : null;

    return {
      planner,
      preferred,
      assigned,
      bookings,
      calendarTitleExclusions: calendarTotals
        ? titleExclusionCounts(calendarTotals.excludedByTitle[planner])
        : null,
      conversionRate:
        null,
      shareOfBookings: bookings === null || calendarBookings === null ? null
        : calendarBookings > 0 ? Number(((bookings / calendarBookings) * 100).toFixed(1)) : 0,
    };
  });

  let eaFollowUpsSent: number | null = null;
  try {
    eaFollowUpsSent = await sentReminderCount(start, end, planner);
  } catch {
    req.log.warn("EA follow-up send counts unavailable");
  }
  return {
    sourceStatus,
    summary: {
      adHocTracker: tallyHistory
        ? summarizeAdHoc(tallyHistory, calendarHistory?.records, start, end, planner) : null,
      reporting: { ...context, startDate: start, endDate: addDays(end, -1) },
      periodLabel,
      generatedAt: new Date().toISOString(),
      sourceStatus,
      sourceVerifiedAt: verifiedAt,
      sourceDetail:
        `${tallyHistory ? "Tally API" : "Slack #tally"} checked through ${dateLabel(torontoDate(verifiedAt))}. Latest submission ${dateLabel(torontoDate(latestSubmissionAt))}.`,
      submissionSourceStatus: tallyTotals ? "full" : "completed_only",
      submissionSourceDetail: tallyTotals
        ? `Tally form “Modern Cents Consultation Booking”: all completed and partial records since Aug 1, 2026, paginated and reconciled with source totals; deduplicated by submission ID, not people or email. Dates use submittedAt in Toronto time. Current statuses as checked ${new Date(verifiedAt).toLocaleString("en-CA", { timeZone: "America/Toronto" })}; current-day counts are through this check, not future activity.`
        : "Full Tally coverage unavailable. Completed submissions use live Slack notifications; total and partial submissions are unavailable, not zero.",
      calendarSourceStatus: calendarHistory ? "live" : "unavailable",
      calendarSourceVerifiedAt: calendarHistory?.verifiedAt ?? null,
      calendarSourceDetail: calendarHistory
        ? `Andrea, Vikki, and Shay calendars were fully paginated for ${dateLabel(CALENDAR_HISTORY_START)}–${dateLabel(observationEnd)}, ${observationEnd.slice(0, 4)} (end exclusive). Jennifer's calendar is included only for historical bookings before ${dateLabel(RETIRED_PLANNER_CUTOFFS.Jennifer)}; future events are excluded. Confirmed “Complimentary Consultation with …” events and verified branded 30-minute introductory scheduler appointments count as bookings. Discovery and planning meetings remain excluded. Shared events count once. Appointment totals use the selected reporting window.`
        : "Calendar coverage is incomplete or unavailable; counts and diagnostics are unavailable, not zero. No partial or historical figures are substituted.",
      calendarUnattributedBookings: planner === "all" ? calendarTotals?.unattributed ?? null : null,
      calendarDiagnostics: calendarTotals ? {
        recognizedBookings: calendarBookings!,
        ambiguousAttributionBookings: planner === "all" ? calendarTotals.unattributed : 0,
        excludedByTitle: titleExclusionCounts(
          Object.fromEntries(CONSULTATION_LIKE_TITLE_REASONS.map((reason) => [
            reason,
            Object.entries(calendarTotals.excludedByTitle).filter(([name]) => planner === "all" || name === planner).map(([, value]) => value)
              .reduce((sum, counts) => sum + counts[reason], 0) +
              (planner === "all" ? calendarTotals.excludedByTitleUnattributed[reason] : 0),
          ])),
        ),
        excludedByTitleUnattributed: titleExclusionCounts(planner === "all" ? calendarTotals.excludedByTitleUnattributed : undefined),
      } : null,
      submissions,
      completedSubmissions: intake.completedSubmissions,
      partialSubmissions,
      calendarConversions,
      unmatchedSubmissions: matching?.withoutVerifiedMatch ?? null,
      conversionRate: matching?.conversionRate ?? null,
      assignedBookings: calendarBookings,
      bookingRate: null,
      pendingFollowUps: null,
      eaFollowUpsSent,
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
         detail: `Observed email-match rate, not all-lead conversion: denominator is completed submissions in this window with one valid client email appearing once in verified ${tallyHistory ? "Tally" : "Slack"} history since Aug 1. Missing emails and repeated emails are excluded; partial submissions ${tallyTotals ? "are shown in intake totals but excluded from this completed-submission match rate" : "are unavailable, not zero"}. Numerator counts each eligible submission once when exactly one non-staff, non-organizer, non-declined client attendee has that email and the confirmed appointment starts on or after the submission. Calendar appointments are observed through ${dateLabel(addDays(observationEnd, -1))}, ${addDays(observationEnd, -1).slice(0, 4)}, inclusive (exclusive end ${observationEnd}); an email association does not establish when the booking was made. No verified match does not mean no booking. Ambiguous or missing attendees are not inferred.`,
      } : null,
      coverage: `${tallyTotals ? "Completed and partial Tally submissions, deduplicated by submission ID, through the source check." : "Completed notifications only; total and partial-submission coverage unavailable."} ${calendarHistory ? "Only confirmed appointments with the approved consultation title or verified branded 30-minute introductory scheduler format are counted, by appointment start date. Discovery and planning meetings remain excluded. Other consultation-like titles remain diagnostics, not bookings. Unattributed recognized bookings are reported separately." : "Calendar coverage is incomplete or unavailable; calendar counts and diagnostics are unavailable, not zero."} EA follow-up status requires separate records.`,
      themes: [],
      referralSources,
      referralSourceReview,
      referralSourceMatches,
      referralSourceTrends,
      preferenceBreakdown,
      historicalDigest: verifiedHistoricalDigest,
    },
    trends: calendarBuckets(interval, CALENDAR_HISTORY_START, addDays(torontoDate(verifiedAt), 1)).map(bucket => {
      const bucketEnd = addDays(bucket.endDate, 1);
      const totals = calendarHistory ? countCalendarBookings(calendarHistory, bucket.startDate, bucketEnd) : null;
      return {
        ...bucket, week: bucket.period,
        submissions: summarizeCompletedIntake(selectedCompleted, bucket.startDate, bucketEnd).completedSubmissions,
        calendarConversions: calendarHistory?.records ? matchSubmissions(
          submissionsForMatching, calendarHistory.records, bucket.startDate, bucketEnd, referralSourceBySubmissionId, selectedIds,
        ).matchedSubmissions : null,
        assignedBookings: totals ? planner === "all" ? totals.bookings : totals.byPlanner[planner] ?? 0 : null,
      };
    }),
    planners: planners.filter(row => planner === "all" || row.planner === planner),
  };
}

class ReportingQueryError extends Error {}
async function liveDatasetOrUnavailable(req: Request, res: Response) {
  try {
    return await getDataset(req);
  } catch (error) {
    if (error instanceof ReportingQueryError) { res.status(400).json({ error: error.message }); return null; }
    req.log.warn({ code: error instanceof Error ? error.name : "UnknownError" }, "Live reporting unavailable");
    res.status(503).json({ error: error instanceof LiveIntakeUnavailableError ? error.message : "Live reporting could not be verified. Try refreshing the source data." });
    return null;
  }
}

router.get("/tally/historical-digest", (_req, res): void => {
  res.json(GetTallyHistoricalDigestResponse.parse(verifiedHistoricalDigest));
});

router.get("/tally/summary", async (req, res): Promise<void> => {
  const dataset = await liveDatasetOrUnavailable(req, res);
  if (!dataset) return;
  res.json(
    GetTallySummaryResponse.parse(dataset.summary),
  );
});

router.get("/tally/trends", async (req, res): Promise<void> => {
  const dataset = await liveDatasetOrUnavailable(req, res);
  if (!dataset) return;
  res.json(GetTallyTrendsResponse.parse(dataset.trends));
});

router.get("/tally/planners", async (req, res): Promise<void> => {
  const dataset = await liveDatasetOrUnavailable(req, res);
  if (!dataset) return;
  res.json(GetTallyPlannersResponse.parse(dataset.planners));
});

router.get("/tally/follow-ups", (_req, res) => {
  res.json(GetTallyFollowUpsResponse.parse(followUps));
});

export default router;
