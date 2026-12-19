import { Router } from "express";

import {
    createCourseHandler,
    getCourseDetailHandler,
    listCoursesHandler,
} from "../controllers/course.controller.js";
import {
    approveCourseHandler,
    startGenerationHandler,
} from "../controllers/generation.controller.js";
import { getCourseSkillGraphHandler } from "../controllers/knowledge.controller.js";
import { getCourseLearnerStateHandler, getNextActionHandler } from "../controllers/learner-state.controller.js";
import { listCourseLessonsHandler } from "../controllers/lesson.controller.js";
import { requireAuth } from "../middlewares/auth.middleware.js";

export const courseRouter = Router();

courseRouter.use(requireAuth);

// COURSE-01: POST /api/v1/courses
courseRouter.post("/", createCourseHandler);

// COURSE-02: GET /api/v1/courses?page=1&limit=20
courseRouter.get("/", listCoursesHandler);

// COURSE-03: GET /api/v1/courses/:courseId
courseRouter.get("/:courseId", getCourseDetailHandler);

// COURSE-04: GET /api/v1/courses/:courseId/lessons
courseRouter.get("/:courseId/lessons", listCourseLessonsHandler);

// KC-01: GET /api/v1/courses/:courseId/skills
courseRouter.get("/:courseId/skills", getCourseSkillGraphHandler);

// LEARN-01: GET /api/v1/courses/:courseId/learner-state
courseRouter.get("/:courseId/learner-state", getCourseLearnerStateHandler);

// ADAPT-01: GET /api/v1/courses/:courseId/next-action
courseRouter.get("/:courseId/next-action", getNextActionHandler);

// GEN-01: POST /api/v1/courses/:courseId/generations
courseRouter.post("/:courseId/generations", startGenerationHandler);

// GEN-03: POST /api/v1/courses/:courseId/approve
courseRouter.post("/:courseId/approve", approveCourseHandler);
