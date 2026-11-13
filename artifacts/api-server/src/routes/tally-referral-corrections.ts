import { Router, type IRouter } from "express";
import { and, eq } from "drizzle-orm";
import { db, referralCategoryCorrectionsTable } from "@workspace/db";
import {
  UpdateReferralCategoryBody,
  UpdateReferralCategoryParams,
  UpdateReferralCategoryResponse,
} from "@workspace/api-zod";
import { requireTeamMember } from "../middlewares/require-team-member";
import { getTallySourceHistory, TALLY_FORM_ID } from "../lib/tally-source";

const router: IRouter = Router();
router.use(requireTeamMember);

router.patch("/tally/submissions/:id/referral-category", async (req, res): Promise<void> => {
  const params = UpdateReferralCategoryParams.safeParse(req.params);
  const body = UpdateReferralCategoryBody.strict().safeParse(req.body);
  if (!params.success || !body.success) {
    res.status(400).json({ error: "Choose a valid referral category." });
    return;
  }
  try {
    const history = await getTallySourceHistory();
    if (!history.records.some(record => record.id === params.data.id)) {
      res.status(404).json({ error: "Submission not found." });
      return;
    }
    const { category } = body.data;
    if (category === null) {
      await db.delete(referralCategoryCorrectionsTable).where(and(
        eq(referralCategoryCorrectionsTable.formId, TALLY_FORM_ID),
        eq(referralCategoryCorrectionsTable.submissionId, params.data.id),
      ));
    } else {
      await db.insert(referralCategoryCorrectionsTable).values({
        formId: TALLY_FORM_ID, submissionId: params.data.id, category,
      }).onConflictDoUpdate({
        target: [referralCategoryCorrectionsTable.formId, referralCategoryCorrectionsTable.submissionId],
        set: { category, updatedAt: new Date() },
      });
    }
    req.log.info({ submissionId: params.data.id }, "Referral category correction updated");
    res.json(UpdateReferralCategoryResponse.parse({ category }));
  } catch (error) {
    // Log only an error code, not SQL parameters or submitted referral answers.
    req.log.error({ code: error instanceof Error ? error.name : "UnknownError" }, "Referral correction failed");
    res.status(503).json({ error: "The correction could not be confirmed. Please refresh and try again." });
  }
});

export default router;
