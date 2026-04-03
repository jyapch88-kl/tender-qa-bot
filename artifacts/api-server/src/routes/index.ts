import { Router, type IRouter } from "express";
import healthRouter from "./health";
import meRouter from "./me";
import adminRouter from "./admin";
import metricsRouter from "./metrics";
import documentsRouter from "./documents";
import conversationsRouter from "./conversations";
import bookmarksRouter from "./bookmarks";

const router: IRouter = Router();

router.use(healthRouter);
router.use(meRouter);
router.use(adminRouter);
router.use(metricsRouter);
router.use(documentsRouter);
router.use(conversationsRouter);
router.use(bookmarksRouter);

export default router;
