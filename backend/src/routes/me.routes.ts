import { Router } from "express";
import { requireAuth } from "../middlewares/auth.middleware.js";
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

