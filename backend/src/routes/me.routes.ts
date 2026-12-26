import { Router } from "express";
import { patchLearnerMemoryRequestSchema, uuidSchema } from "@sopiskill/shared";
import { requireAuth } from "../middlewares/auth.middleware.js";
import { AppError, formatZodIssues } from "../lib/errors.js";
import { prisma } from "../lib/prisma.js";

export const meRouter = Router();

const readAllWatermark = new Map<string, number>();

meRouter.get("/me/stats", requireAuth, async (req, res, next) => {
    try {
        const userId = req.auth!.userId;
        const attempts = await prisma.quizAttempt.findMany({
            where: { userId },
            orderBy: { submittedAt: "desc" },
            select: {
                isCorrect: true,
                submittedAt: true,
            },
        });

        const totalAttempts = attempts.length;
        const correctAttempts = attempts.filter((a) => a.isCorrect).length;
        const totalXp = totalAttempts * 10 + correctAttempts * 15;
        const accuracyPercent =
            totalAttempts === 0 ? 0 : Math.round((correctAttempts / totalAttempts) * 100);

        const now = new Date();
        const todayKey = now.toISOString().slice(0, 10);
        const xpByDate = new Map<string, number>();

        for (const attempt of attempts) {
            const dayKey = attempt.submittedAt.toISOString().slice(0, 10);
            const gain = 10 + (attempt.isCorrect ? 15 : 0);
            xpByDate.set(dayKey, (xpByDate.get(dayKey) ?? 0) + gain);
        }

        const weekActivity: Array<{
            date: string;
            dayOfWeek: number;
            xpEarned: number;
            isToday: boolean;
        }> = [];
        for (let offset = 6; offset >= 0; offset -= 1) {
            const d = new Date(now);
            d.setUTCDate(now.getUTCDate() - offset);
            const date = d.toISOString().slice(0, 10);
            const jsDay = d.getUTCDay();
            const dayOfWeek = jsDay === 0 ? 7 : jsDay;
            weekActivity.push({
                date,
                dayOfWeek,
                xpEarned: xpByDate.get(date) ?? 0,
                isToday: date === todayKey,
            });
        }

        let streakDays = 0;
        for (let offset = 0; offset < 30; offset += 1) {
            const d = new Date(now);
            d.setUTCDate(now.getUTCDate() - offset);
            const date = d.toISOString().slice(0, 10);
            if ((xpByDate.get(date) ?? 0) > 0) {
                streakDays += 1;
            } else if (offset > 0) {
                break;
            }
        }

        const milestones = [
            { id: "first-attempt", title: "Khởi động", earned: totalAttempts >= 1 },
            { id: "accuracy-80", title: "Độ chính xác >= 80%", earned: totalAttempts >= 5 && accuracyPercent >= 80 },
            { id: "xp-100", title: "Đạt 100 XP", earned: totalXp >= 100 },
        ];
        const milestonesEarned = milestones.filter((m) => m.earned).length;

        res.status(200).json({
            data: {
                streakDays,
                totalXp,
                accuracyPercent,
                totalAttempts,
                milestonesEarned,
                milestonesTotal: milestones.length,
                weekActivity,
                milestones,
            },
        });
    } catch (err) {
        next(err);
    }
});

meRouter.get("/notifications", requireAuth, async (req, res, next) => {
    try {
        const userId = req.auth!.userId;
        const watermark = readAllWatermark.get(userId) ?? 0;

        const [readyCourses, dueSkills] = await Promise.all([
            prisma.course.findMany({
                where: { ownerId: userId, status: "ready" },
                orderBy: { updatedAt: "desc" },
                take: 5,
                select: { id: true, title: true, updatedAt: true },
            }),
            prisma.learnerSkillState.findMany({
                where: { userId, status: "needs_review" },
                orderBy: { updatedAt: "desc" },
                take: 5,
                select: {
                    id: true,
                    updatedAt: true,
                    skill: { select: { name: true, courseId: true } },
                },
            }),
        ]);

        const items = [
            ...dueSkills.map((s) => {
                const createdMs = s.updatedAt.getTime();
                const isRead = createdMs <= watermark;
                return {
                    id: s.id,
                    kind: "review_due",
                    title: `Cần ôn tập: ${s.skill.name}`,
                    body: "Kỹ năng này đang ở trạng thái cần ôn lại.",
                    actionUrl: `/review`,
                    readAt: isRead ? new Date(watermark).toISOString() : null,
                    read: isRead,
                    createdAt: s.updatedAt.toISOString(),
                };
            }),
            ...readyCourses.map((c) => {
                const createdMs = c.updatedAt.getTime();
                const isRead = createdMs <= watermark;
                return {
                    id: c.id,
                    kind: "course_ready",
                    title: `Khóa học sẵn sàng: ${c.title}`,
                    body: "Bạn có thể tiếp tục học hoặc làm Quiz ngay.",
                    actionUrl: `/courses/${c.id}`,
                    readAt: isRead ? new Date(watermark).toISOString() : null,
                    read: isRead,
                    createdAt: c.updatedAt.toISOString(),
                };
            }),
        ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

        res.status(200).json({
            data: items,
            meta: {
                page: 1,
                limit: 20,
                total: items.length,
                totalPages: items.length > 0 ? 1 : 0,
            },
        });
    } catch (err) {
        next(err);
    }
});

meRouter.post("/notifications/read-all", requireAuth, async (req, res) => {
    readAllWatermark.set(req.auth!.userId, Date.now());
    res.status(204).send();
});

meRouter.get("/me/memories", requireAuth, async (req, res, next) => {
    try {
        const userId = req.auth!.userId;
        const notes = await prisma.learnerMemoryNote.findMany({
            where: { userId },
            orderBy: { updatedAt: "desc" },
        });
        res.status(200).json({
            data: notes.map((n) => ({
                id: n.id,
                courseId: n.courseId,
                layer: n.layer,
                origin: n.origin,
                content: n.content,
                confidence: n.confidence,
                enabled: n.enabled,
                userLocked: n.userLocked,
                createdAt: n.createdAt.toISOString(),
                updatedAt: n.updatedAt.toISOString(),
            })),
        });
    } catch (err) {
        next(err);
    }
});

meRouter.patch("/me/memories/:id", requireAuth, async (req, res, next) => {
    try {
        const idParsed = uuidSchema.safeParse(req.params.id);
        if (!idParsed.success) {
            throw new AppError(400, "INVALID_INPUT", "Invalid memory id");
        }
        const bodyParsed = patchLearnerMemoryRequestSchema.safeParse(req.body);
        if (!bodyParsed.success) {
            throw new AppError(400, "INVALID_INPUT", "Invalid memory patch", formatZodIssues(bodyParsed.error.issues));
        }
        const userId = req.auth!.userId;
        const existing = await prisma.learnerMemoryNote.findFirst({
            where: { id: idParsed.data, userId },
        });
        if (!existing) {
            throw new AppError(404, "MEMORY_NOT_FOUND", "Không tìm thấy ghi chú trí nhớ");
        }
        const updated = await prisma.learnerMemoryNote.update({
            where: { id: existing.id },
            data: {
                ...(bodyParsed.data.enabled !== undefined ? { enabled: bodyParsed.data.enabled } : {}),
                ...(bodyParsed.data.userLocked !== undefined ? { userLocked: bodyParsed.data.userLocked } : {}),
                ...(bodyParsed.data.content !== undefined
                    ? { content: bodyParsed.data.content, origin: "user_edited" }
                    : {}),
            },
        });
        res.status(200).json({
            data: {
                id: updated.id,
                courseId: updated.courseId,
                layer: updated.layer,
                origin: updated.origin,
                content: updated.content,
                confidence: updated.confidence,
                enabled: updated.enabled,
                userLocked: updated.userLocked,
                createdAt: updated.createdAt.toISOString(),
                updatedAt: updated.updatedAt.toISOString(),
            },
        });
    } catch (err) {
        next(err);
    }
});

meRouter.delete("/me/memories/:id", requireAuth, async (req, res, next) => {
    try {
        const idParsed = uuidSchema.safeParse(req.params.id);
        if (!idParsed.success) {
            throw new AppError(400, "INVALID_INPUT", "Invalid memory id");
        }
        const userId = req.auth!.userId;
        const deleted = await prisma.learnerMemoryNote.deleteMany({
            where: { id: idParsed.data, userId },
        });
        if (deleted.count === 0) {
            throw new AppError(404, "MEMORY_NOT_FOUND", "Không tìm thấy ghi chú trí nhớ");
        }
        res.status(204).send();
    } catch (err) {
        next(err);
    }
});

