import express from "express";
import helmet from "helmet";

import { errorHandler, notFoundHandler } from "./middlewares/error-handler.js";
import { requestIdMiddleware } from "./middlewares/request-id.js";
import { authRouter } from "./routes/auth.routes.js";
import { courseRouter } from "./routes/course.routes.js";
import { healthRouter } from "./routes/health.routes.js";
import { jobRouter } from "./routes/job.routes.js";
import { lessonQuestionRouter } from "./routes/lesson-question.routes.js";
import { quizAttemptRouter } from "./routes/quiz-attempt.routes.js";
import { lessonRouter } from "./routes/lesson.routes.js";
import { tutorRouter } from "./routes/tutor.routes.js";
import { meRouter } from "./routes/me.routes.js";
import { reviewRouter } from "./routes/review.routes.js";
import { sourcesRouter } from "./routes/sources.routes.js";

export const app = express();

// Request tracing ID (UUID v4)
app.use(requestIdMiddleware);

// Security headers
app.use(helmet());

// Parse JSON request body
app.use(express.json({ limit: "1mb" }));

// Health routes
app.use("/api/v1/health", healthRouter);

// Authentication routes
app.use("/api/v1/auth", authRouter);

// Course & Lesson routes
app.use("/api/v1/courses", courseRouter);
app.use("/api/v1/jobs", jobRouter);
app.use("/api/v1/lessons", lessonRouter);
app.use("/api/v1/lessons", lessonQuestionRouter);
app.use("/api/v1/questions", quizAttemptRouter);
app.use("/api/v1", tutorRouter);
app.use("/api/v1", meRouter);
app.use("/api/v1", reviewRouter);
app.use("/api/v1", sourcesRouter);

// Standardized 404 & error responses
app.use(notFoundHandler);
app.use(errorHandler);
