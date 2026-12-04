import { Router } from "express";

import { getLessonDetailHandler } from "../controllers/lesson.controller.js";
import { requireAuth } from "../middlewares/auth.middleware.js";

export const lessonRouter = Router();

// COURSE-05: GET /api/v1/lessons/:lessonId
lessonRouter.get("/:lessonId", requireAuth, getLessonDetailHandler);
