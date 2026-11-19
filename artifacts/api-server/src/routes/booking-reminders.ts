import { Router, type IRouter, type Request, type Response } from "express";
import {
  GetBookingRemindersQueryParams, GetBookingRemindersResponse,
  GetBookingReminderParams, GetBookingReminderResponse,
  PrepareBookingRemindersResponse, UpdateBookingReminderBody,
  ReviewBookingReminderBody, SendBookingReminderBody,
} from "@workspace/api-zod";
import { requireTeamMember } from "../middlewares/require-team-member";
import { canApproveReminder } from "../lib/booking-reminder-rules";
import { MailboxCheckError } from "../lib/booking-reminder-diagnostics";
import {
  editReminder, getReminder, listReminders, prepareReminders, reconcileReminder,
  ReminderActionError, reminderDetails, reviewReminder, sendReminder,
} from "../lib/booking-reminders";

const router: IRouter = Router();
router.use(requireTeamMember);
const canApprove = (res: Response) => canApproveReminder(res.locals.teamEmail);

async function respond(req: Request, res: Response, action: () => Promise<unknown>) {
  try {
    res.json(await action());
  } catch (error) {
    const status = error instanceof ReminderActionError ? error.status : 503;
    if (status === 429) res.setHeader("Retry-After", "60");
    req.log.warn({
      code: error instanceof Error ? error.name : "UnknownError", status,
      ...(error instanceof MailboxCheckError ? { mailDiagnostic: error.diagnostic } : {}),
    }, "Booking reminder action did not complete");
    res.status(status).json({ error: error instanceof ReminderActionError || error instanceof MailboxCheckError
      ? error.message : "Booking reminders are temporarily unavailable. Refresh to check the current status; do not retry a send blindly." });
  }
}

router.get("/tally/reminders", async (req, res): Promise<void> => {
  const query = GetBookingRemindersQueryParams.safeParse(req.query);
  if (!query.success) { res.status(400).json({ error: "Choose a valid reminder page and filter." }); return; }
  await respond(req, res, async () => GetBookingRemindersResponse.parse(
    await listReminders(query.data.page, query.data.status, canApprove(res)),
  ));
});

router.post("/tally/reminders/prepare", async (req, res): Promise<void> => {
  await respond(req, res, async () => PrepareBookingRemindersResponse.parse(await prepareReminders()));
});

router.get("/tally/reminders/:id", async (req, res): Promise<void> => {
  const params = GetBookingReminderParams.safeParse(req.params);
  if (!params.success) { res.status(400).json({ error: "Invalid reminder identifier." }); return; }
  await respond(req, res, async () => GetBookingReminderResponse.parse(reminderDetails(await getReminder(params.data.id), canApprove(res))));
});

router.patch("/tally/reminders/:id", async (req, res): Promise<void> => {
  const params = GetBookingReminderParams.safeParse(req.params);
  const body = UpdateBookingReminderBody.strict().safeParse(req.body);
  if (!params.success || !body.success) { res.status(400).json({ error: "Enter a valid subject and message, then refresh the draft if needed." }); return; }
  await respond(req, res, async () => GetBookingReminderResponse.parse(reminderDetails(
    await editReminder(params.data.id, { ...body.data, updatedAt: body.data.updatedAt.toISOString() }), canApprove(res),
  )));
});

router.post("/tally/reminders/:id/review", async (req, res): Promise<void> => {
  const params = GetBookingReminderParams.safeParse(req.params);
  const body = ReviewBookingReminderBody.strict().safeParse(req.body);
  if (!params.success || !body.success) { res.status(400).json({ error: "Invalid review action." }); return; }
  await respond(req, res, async () => GetBookingReminderResponse.parse(reminderDetails(
    await reviewReminder(params.data.id, { ...body.data, updatedAt: body.data.updatedAt.toISOString() }), canApprove(res),
  )));
});

router.post("/tally/reminders/:id/send", async (req, res): Promise<void> => {
  if (!canApprove(res)) { res.status(403).json({ error: "Only verified EA or Andrea accounts can approve and send booking reminders." }); return; }
  const params = GetBookingReminderParams.safeParse(req.params);
  const body = SendBookingReminderBody.strict().safeParse(req.body);
  if (!params.success || !body.success || body.data.approved !== true) {
    res.status(400).json({ error: "Explicit approval of the current draft is required." }); return;
  }
  await respond(req, res, async () => GetBookingReminderResponse.parse(reminderDetails(
    await sendReminder(params.data.id, body.data.updatedAt.toISOString()), true,
  )));
});

router.post("/tally/reminders/:id/reconcile", async (req, res): Promise<void> => {
  const params = GetBookingReminderParams.safeParse(req.params);
  if (!params.success) { res.status(400).json({ error: "Invalid reminder identifier." }); return; }
  await respond(req, res, async () => GetBookingReminderResponse.parse(reminderDetails(await reconcileReminder(params.data.id), canApprove(res))));
});

export default router;
