import { Router, type IRouter } from "express";
import healthRouter from "./health";
import tallyRouter from "./tally";
import tallySubmissionsRouter from "./tally-submissions";

const router: IRouter = Router();

router.use(healthRouter);
router.use(tallyRouter);
router.use(tallySubmissionsRouter);

export default router;
