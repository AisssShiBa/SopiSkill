import { randomUUID } from "node:crypto";
import { Router } from "express";
import {
    generationAcceptedResponseSchema,
    interviewAnswerRequestSchema,
    interviewAnswerResponseSchema,
    interviewStartResponseSchema,
} from "@sopiskill/shared";
import { startCourseGeneration } from "../services/generation.service.js";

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
import { uuidSchema } from "@sopiskill/shared";
import { AppError } from "../lib/errors.js";
import { prisma } from "../lib/prisma.js";

export const courseRouter = Router();

courseRouter.use(requireAuth);

courseRouter.post("/:courseId/interview/start", async (req, res, next) => {
    try {
        const parsed = uuidSchema.safeParse(req.params.courseId);
        if (!parsed.success) {
            throw new AppError(400, "INVALID_INPUT", "Invalid courseId");
        }
        const userId = req.auth!.userId;
        const course = await prisma.course.findFirst({
            where: { id: parsed.data, ownerId: userId },
            select: { id: true, title: true },
        });
        if (!course) {
            throw new AppError(404, "COURSE_NOT_FOUND", "Không tìm thấy khóa học");
        }
        const existing = await prisma.courseInterview.findUnique({
            where: { courseId: course.id },
            select: { questionsJson: true },
        });
        if (existing && Array.isArray(existing.questionsJson) && existing.questionsJson.length >= 3) {
            res.status(200).json(interviewStartResponseSchema.parse({
                data: { questions: existing.questionsJson },
            }));
            return;
        }
        let questions = [
            { id: randomUUID(), prompt: `Mục tiêu chính của bạn khi học "${course.title}" là gì?` },
            { id: randomUUID(), prompt: "Bạn đã có kiến thức nền tảng nào liên quan đến chủ đề này chưa?" },
            { id: randomUUID(), prompt: "Bạn muốn ưu tiên thực hành bài tập hay nắm vững lý thuyết trước?" },
        ];

        const chunks = await prisma.$queryRaw<Array<{ content: string }>>`
            SELECT sc.content
            FROM "course_sources" cs
            JOIN "source_chunks" sc ON sc.source_id = cs.source_id
            WHERE cs.course_id = ${course.id}::uuid
            ORDER BY sc.chunk_index ASC
            LIMIT 4
        `;
        const apiKey = process.env.LLM_API_KEY?.trim();
        const baseUrl = (process.env.LLM_BASE_URL ?? "https://api.deepseek.com/v1").replace(/\/$/, "");
        if (chunks.length > 0 && apiKey && process.env.LLM_PROVIDER !== "mock") {
            try {
                const snippet = chunks.map((c) => c.content.slice(0, 400)).join("\n---\n");
                const resp = await fetch(`${baseUrl}/chat/completions`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
                    body: JSON.stringify({
                        model: "deepseek-chat",
                        temperature: 0.3,
                        max_tokens: 400,
                        messages: [
                            {
                                role: "system",
                                content: 'Return ONLY a JSON object: {"questions":["q1","q2","q3"]} with 3 short Vietnamese diagnostic questions tailored to the document so we know what the learner already knows and wants to focus on.',
                            },
                            { role: "user", content: `Course: ${course.title}\nDocument excerpts:\n${snippet}` },
                        ],
                    }),
                    signal: AbortSignal.timeout(15_000),
                });
                if (resp.ok) {
                    const json = (await resp.json()) as { choices?: Array<{ message?: { content?: string } }> };
                    const raw = json.choices?.[0]?.message?.content ?? "";
                    const clean = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
                    const parsedJson = JSON.parse(clean) as { questions?: unknown };
                    if (Array.isArray(parsedJson.questions) && parsedJson.questions.length >= 3) {
                        questions = parsedJson.questions.slice(0, 3).map((q) => ({
                            id: randomUUID(),
                            prompt: String(q).slice(0, 500),
                        }));
                    }
                }
            } catch {
                // Fallback to default questions
            }
        }
        await prisma.courseInterview.upsert({
            where: { courseId: course.id },
            create: { courseId: course.id, questionsJson: questions, answersJson: [], status: "pending" },
            update: { questionsJson: questions, status: "pending" },
        });
        res.status(201).json(interviewStartResponseSchema.parse({ data: { questions } }));
    } catch (err) {
        next(err);
    }
});

courseRouter.post("/:courseId/interview/answer", async (req, res, next) => {
    try {
        const parsedId = uuidSchema.safeParse(req.params.courseId);
        if (!parsedId.success) {
            throw new AppError(400, "INVALID_INPUT", "Invalid courseId");
        }
        const body = interviewAnswerRequestSchema.safeParse(req.body);
        if (!body.success) {
            throw new AppError(400, "INVALID_INPUT", body.error.issues[0]?.message ?? "Invalid interview answers");
        }
        const userId = req.auth!.userId;
        const course = await prisma.course.findFirst({
            where: { id: parsedId.data, ownerId: userId },
            select: { id: true },
        });
        if (!course) {
            throw new AppError(404, "COURSE_NOT_FOUND", "Không tìm thấy khóa học");
        }
        const status = body.data.skip === true ? "skipped" : "completed";
        await prisma.courseInterview.upsert({
            where: { courseId: course.id },
            create: {
                courseId: course.id,
                questionsJson: [],
                answersJson: body.data.answers,
                status,
            },
            update: {
                answersJson: body.data.answers,
                status,
            },
        });
        res.status(200).json(interviewAnswerResponseSchema.parse({ data: { status } }));
    } catch (err) {
        next(err);
    }
});

courseRouter.post("/:courseId/retry", async (req, res, next) => {
    try {
        const parsed = uuidSchema.safeParse(req.params.courseId);
        if (!parsed.success) {
            throw new AppError(400, "INVALID_INPUT", "Invalid courseId");
        }
        const userId = req.auth!.userId;
        const course = await prisma.course.findFirst({
            where: { id: parsed.data, ownerId: userId },
            select: { id: true, status: true, title: true },
        });
        if (!course) {
            throw new AppError(404, "COURSE_NOT_FOUND", "Không tìm thấy khóa học");
        }
        if (course.status !== "failed" && course.status !== "generating") {
            throw new AppError(409, "COURSE_STATE_CONFLICT", "Chỉ có thể tạo lại khóa học đang ở trạng thái thất bại hoặc đang kẹt tạo");
        }
        const lastJob = await prisma.generationJob.findFirst({
            where: { courseId: course.id, userId },
            orderBy: { createdAt: "desc" },
            select: { learningGoal: true, targetLevel: true, lessonCount: true },
        });
        await prisma.course.update({
            where: { id: course.id },
            data: { status: "draft" },
        });
        const accepted = await startCourseGeneration({
            userId,
            courseId: course.id,
            idempotencyKey: randomUUID(),
            learningGoal: lastJob?.learningGoal ?? course.title,
            targetLevel: lastJob?.targetLevel ?? "beginner",
            lessonCount: lastJob?.lessonCount ?? 3,
        });
        res.status(202).json(generationAcceptedResponseSchema.parse({ data: accepted }));
    } catch (err) {
        next(err);
    }
});

courseRouter.delete("/:courseId", async (req, res, next) => {
    try {
        const parsed = uuidSchema.safeParse(req.params.courseId);
        if (!parsed.success) {
            throw new AppError(400, "INVALID_INPUT", "Invalid courseId");
        }
        const userId = req.auth!.userId;
        const course = await prisma.course.findFirst({
            where: { id: parsed.data, ownerId: userId },
            select: { id: true },
        });
        if (!course) {
            throw new AppError(404, "COURSE_NOT_FOUND", "Không tìm thấy khóa học");
        }
        await prisma.$transaction(async (tx) => {
            await tx.tutorHintEvent.deleteMany({ where: { session: { courseId: course.id } } });
            await tx.tutorMessage.deleteMany({ where: { session: { courseId: course.id } } });
            await tx.tutorSession.deleteMany({ where: { courseId: course.id } });
            await tx.policyDecision.deleteMany({ where: { courseId: course.id } });
            await tx.learnerSkillState.deleteMany({ where: { skill: { courseId: course.id } } });
            await tx.learningEvent.deleteMany({ where: { skill: { courseId: course.id } } });
            await tx.quizAttempt.deleteMany({ where: { questionVersion: { question: { lesson: { courseId: course.id } } } } });
            await tx.questionSkill.deleteMany({ where: { questionVersion: { question: { lesson: { courseId: course.id } } } } });
            await tx.questionVersion.deleteMany({ where: { question: { lesson: { courseId: course.id } } } });
            await tx.question.deleteMany({ where: { lesson: { courseId: course.id } } });
            await tx.skillPrerequisite.deleteMany({ where: { mappingVersion: { courseId: course.id } } });
            await tx.skillMappingVersion.deleteMany({ where: { courseId: course.id } });
            await tx.skill.deleteMany({ where: { courseId: course.id } });
            await tx.lesson.deleteMany({ where: { courseId: course.id } });
            await tx.generationJob.deleteMany({ where: { courseId: course.id } });
            await tx.course.delete({ where: { id: course.id } });
        });
        res.status(204).send();
    } catch (err) {
        next(err);
    }
});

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
