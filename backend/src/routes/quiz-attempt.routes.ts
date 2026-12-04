import { Router } from "express";

import { submitQuizAttemptHandler } from "../controllers/quiz-attempt.controller.js";
import { requireAuth } from "../middlewares/auth.middleware.js";

export const quizAttemptRouter = Router();

quizAttemptRouter.post("/:questionId/attempts", requireAuth, submitQuizAttemptHandler);
