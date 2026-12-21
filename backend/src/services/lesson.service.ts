import type { LessonDetailDTO, LessonSummaryDTO } from "@sopiskill/shared";

import { AppError } from "../lib/errors.js";
import { prisma } from "../lib/prisma.js";

export async function listLessonsByCourseOwner(
    ownerId: string,
    courseId: string,
): Promise<LessonSummaryDTO[]> {
    const course = await prisma.course.findFirst({
        where: {
            id: courseId,
            ownerId,
        },
        select: {
            id: true,
        },
    });

    if (!course) {
        throw new AppError(
            404,
            "COURSE_NOT_FOUND",
            "Không tìm thấy khóa học",
        );
    }

    const lessons = await prisma.lesson.findMany({
        where: { courseId: course.id },
        orderBy: [{ position: "asc" }, { id: "asc" }],
        select: {
            id: true,
            courseId: true,
            title: true,
            position: true,
        },
    });

    return lessons;
}

export async function getLessonDetailByOwner(
    ownerId: string,
    lessonId: string,
): Promise<LessonDetailDTO> {
    const lesson = await prisma.lesson.findFirst({
        where: {
            id: lessonId,
            course: { ownerId },
        },
        select: {
            id: true,
            courseId: true,
            title: true,
            position: true,
            content: true,
            blocks: true,
        },
    });

    if (!lesson) {
        throw new AppError(
            404,
            "LESSON_NOT_FOUND",
            "Không tìm thấy bài học",
        );
    }

    return {
        id: lesson.id,
        courseId: lesson.courseId,
        title: lesson.title,
        position: lesson.position,
        content: lesson.content,
        ...(lesson.blocks ? { blocks: lesson.blocks as LessonDetailDTO["blocks"] } : {}),
    };
}
