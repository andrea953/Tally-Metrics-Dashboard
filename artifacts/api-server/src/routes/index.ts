import { Router, type IRouter } from "express";
import healthRouter from "./health";
import tallyRouter from "./tally";
import tallySubmissionsRouter from "./tally-submissions";
import tallyReferralCorrectionsRouter from "./tally-referral-corrections";

const router: IRouter = Router();

router.use(healthRouter);
router.use(tallyRouter);
router.use(tallySubmissionsRouter);
router.use(tallyReferralCorrectionsRouter);

export default router;
