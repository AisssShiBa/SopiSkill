import { retrieveInternalLibrary, retrieveSource } from "./source-retrieval.service.js";
import {
    optionPublicSchema,
    type CourseApprovalResultDTO,
    type GenerationAcceptedDTO,
    type GenerationJobPublicDTO,
    type GenerationRequest,
} from "@sopiskill/shared";

import { validateSkillDag } from "../algorithms/skill-dag.js";
import { AppError } from "../lib/errors.js";
import { prisma } from "../lib/prisma.js";
import {
    GenerationValidationError,
    resolveGenerationAdapter,
    validateGeneratedCourseOutput,
    type CourseGenerationAdapter,
} from "./generation-adapter.js";

const optionsSchema = optionPublicSchema.strip().array();
const pendingJobPromises = new Set<Promise<void>>();

export interface StartGenerationInput extends GenerationRequest {
    userId: string;
    courseId: string;
    idempotencyKey: string;
}

export interface StartGenerationOptions {
    autoProcess?: boolean;
    adapter?: CourseGenerationAdapter;
}

function toAcceptedDto(courseId: string, jobId: string): GenerationAcceptedDTO {
    return {
        courseId,
        jobId,
        jobStatus: "queued",
        courseStatus: "generating",
    };
}

const generationSource = {
    where: { role: "primary" },
    select: { sourceId: true, selectedSectionAnchors: true },
} as const;

async function findExistingJob(
    userId: string,
    idempotencyKey: string,
    db: Pick<typeof prisma, "generationJob"> = prisma,
) {
    return db.generationJob.findUnique({
        where: { userId_idempotencyKey: { userId, idempotencyKey } },
        select: {
            id: true,
            courseId: true,
            userId: true,
            course: { select: { title: true, sources: generationSource } },
            learningGoal: true,
            targetLevel: true,
            lessonCount: true,
        },
    });
}

function replayExistingJob(
    input: StartGenerationInput,
    existing: NonNullable<Awaited<ReturnType<typeof findExistingJob>>>,
): { created: false; accepted: GenerationAcceptedDTO } {
    if (
        existing.course.sources[0]?.sourceId !== input.sourceId?.toLowerCase() ||
        JSON.stringify(existing.course.sources[0]?.selectedSectionAnchors ?? []) !== JSON.stringify(input.selectedSectionAnchors ?? []) ||
        existing.courseId !== input.courseId ||
        existing.learningGoal !== input.learningGoal ||
        existing.targetLevel !== input.targetLevel ||
        existing.lessonCount !== input.lessonCount
    ) {
        throw new AppError(
            409,
            "IDEMPOTENCY_CONFLICT",
            "Mã yêu cầu tạo khóa học đã được dùng cho nội dung khác",
        );
    }

    return {
        created: false,
        accepted: toAcceptedDto(existing.courseId, existing.id),
    };
}

function createGenerationInTransaction(
    input: StartGenerationInput,
    adapter: CourseGenerationAdapter,
): Promise<{ created: boolean; accepted: GenerationAcceptedDTO }> {
    const { userId, courseId, idempotencyKey, learningGoal, targetLevel, lessonCount } = input;

    return prisma.$transaction(async (tx) => {
        const existing = await findExistingJob(userId, idempotencyKey, tx);
        if (existing) {
            return replayExistingJob(input, existing);
        }

        const course = await tx.course.findFirst({
            where: { id: courseId, ownerId: userId },
            select: { id: true, status: true },
        });
        if (!course) {
            throw new AppError(404, "COURSE_NOT_FOUND", "Không tìm thấy khóa học");
        }
        if (course.status !== "draft") {
            throw new AppError(
                409,
                "COURSE_STATE_CONFLICT",
                "Khóa học không ở trạng thái nháp để tạo nội dung",
            );
        }

        const claimed = await tx.course.updateMany({
            where: { id: courseId, ownerId: userId, status: "draft" },
            data: { status: "generating" },
        });
        if (claimed.count !== 1) {
            throw new AppError(
                409,
                "COURSE_STATE_CONFLICT",
                "Khóa học không ở trạng thái nháp để tạo nội dung",
            );
        }

        if (input.sourceId) {
            const source = await tx.source.findFirst({
                where: { id: input.sourceId, status: "ready", OR: [{ ownerId: userId }, { isPublic: true }] },
                select: { id: true },
            });
            if (!source) throw new AppError(404, "SOURCE_NOT_FOUND", "Không tìm thấy tài liệu sẵn sàng");
            const anchors = input.selectedSectionAnchors ?? [];
            const sections = await tx.sourceChunk.findMany({
                where: { sourceId: source.id, ...(anchors.length ? { sectionAnchor: { in: anchors } } : {}) },
                distinct: ["sectionAnchor"], select: { sectionAnchor: true }, take: anchors.length || 1,
            });
            if (!sections.length || (anchors.length && sections.length !== new Set(anchors).size)) {
                throw new AppError(400, "INVALID_INPUT", "Chương đã chọn không có trong tài liệu");
            }
            await tx.courseSource.deleteMany({ where: { courseId, role: "primary" } });
            await tx.courseSource.create({ data: {
                courseId, sourceId: source.id, selectedSectionAnchors: anchors,
            } });
        }

        const job = await tx.generationJob.create({
            data: {
                courseId,
                userId,
                idempotencyKey,
                learningGoal,
                targetLevel,
                lessonCount,
                status: "queued",
                progress: 0,
                provider: adapter.provider,
                modelName: adapter.modelName,
            },
            select: { id: true, courseId: true },
        });

        return {
            created: true,
            accepted: toAcceptedDto(job.courseId, job.id),
        };
    }, { isolationLevel: "Serializable" });
}

/**
 * GEN-01: Starts an asynchronous course generation job with Idempotency-Key protection.
 */
export async function startCourseGeneration(
    input: StartGenerationInput,
    options: StartGenerationOptions = {},
): Promise<GenerationAcceptedDTO> {
    const adapter = options.adapter ?? resolveGenerationAdapter();
    const maxRetries = 4;

    let outcome: { created: boolean; accepted: GenerationAcceptedDTO };
    for (let retries = 0; ; retries++) {
        try {
            outcome = await createGenerationInTransaction(input, adapter);
            break;
        } catch (error) {
            const code = typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
            if (code === "P2002") {
                const existing = await findExistingJob(input.userId, input.idempotencyKey);
                if (existing) {
                    outcome = replayExistingJob(input, existing);
                    break;
                }
            } else if (code !== "P2034") {
                throw error;
            }

            if (retries === maxRetries) {
                throw error;
            }
        }
    }

    if (outcome.created && options.autoProcess !== false) {
        scheduleGenerationJob(outcome.accepted.jobId, options.adapter);
    }

    return outcome.accepted;
}

export function scheduleGenerationJob(
    jobId: string,
    adapterOverride?: CourseGenerationAdapter,
): void {
    const task = new Promise<void>((resolve) => {
        setImmediate(() => {
            void processGenerationJob(jobId, adapterOverride).finally(resolve);
        });
    });
    pendingJobPromises.add(task);
    void task.finally(() => {
        pendingJobPromises.delete(task);
    });
}

export async function waitForPendingGenerationJobs(): Promise<void> {
    while (pendingJobPromises.size > 0) {
        await Promise.all(Array.from(pendingJobPromises));
    }
}

async function markJobFailed(
    jobId: string,
    courseId: string,
    errorCode: string,
    adapter: CourseGenerationAdapter,
): Promise<void> {
    try {
        await prisma.$transaction(async (tx) => {
            await tx.generationJob.updateMany({
                where: { id: jobId, status: { in: ["queued", "running"] } },
                data: {
                    status: "failed",
                    errorCode: errorCode.slice(0, 100),
                    provider: adapter.provider,
                    modelName: adapter.modelName,
                    finishedAt: new Date(),
                },
            });
            await tx.course.updateMany({
                where: { id: courseId, status: "generating" },
                data: { status: "failed" },
            });
        });
    } catch {
        // Test cleanup may delete the fixture while an async job settles.
    }
}

/**
 * Executes a queued GenerationJob via the configured adapter, validates output with Zod + DAG checks,
 * and persists draft lessons, skills, prerequisites, and questions awaiting user approval.
 */
export async function processGenerationJob(
    jobId: string,
    adapterOverride?: CourseGenerationAdapter,
): Promise<void> {
    const claimed = await prisma.generationJob.updateMany({
        where: { id: jobId, status: "queued" },
        data: { status: "running", startedAt: new Date(), progress: 25 },
    });
    if (claimed.count !== 1) {
        return;
    }

    const job = await prisma.generationJob.findUnique({
        where: { id: jobId },
        select: {
            id: true,
            courseId: true,
            userId: true,
            course: { select: { title: true, sources: generationSource } },
            learningGoal: true,
            targetLevel: true,
            lessonCount: true,
        },
    });
    if (!job) {
        return;
    }

    const adapter = adapterOverride ?? resolveGenerationAdapter();

    try {
        const source = job.course.sources[0];
        const excerpts = source
            ? await retrieveSource(
                job.userId, source.sourceId, source.selectedSectionAnchors as string[], job.learningGoal, true,
            )
            : await retrieveInternalLibrary(`${job.course.title} ${job.learningGoal}`, 5);
        if (source && !excerpts?.length) throw new GenerationValidationError("INVALID_CITATION", "Missing course source");
        const rawOutput = await adapter.generate({
            ...(source
                ? { sourceId: source.sourceId, selectedSectionAnchors: source.selectedSectionAnchors as string[], excerpts }
                : excerpts.length > 0
                    ? { excerpts }
                    : {}),
            learningGoal: job.learningGoal,
            targetLevel: job.targetLevel,
            lessonCount: job.lessonCount,
        });
        const validated = validateGeneratedCourseOutput(rawOutput, job.lessonCount);

        await prisma.$transaction(async (tx) => {
            const course = await tx.course.findFirst({
                where: { id: job.courseId, status: "generating" },
                select: { id: true },
            });
            if (!course) {
                throw new GenerationValidationError(
                    "COURSE_STATE_CONFLICT",
                    "Course is no longer in generating state",
                );
            }

            const existingSkills = await tx.skill.findMany({
                where: { courseId: job.courseId },
                select: { id: true, skillKey: true },
            });
            const skillIdByKey = new Map(existingSkills.map((skill) => [skill.skillKey, skill.id]));

            for (const skill of validated.skills) {
                if (!skillIdByKey.has(skill.skillKey)) {
                    const created = await tx.skill.create({
                        data: {
                            courseId: job.courseId,
                            skillKey: skill.skillKey,
                            name: skill.name,
                            description: skill.description ?? null,
                        },
                        select: { id: true },
                    });
                    skillIdByKey.set(skill.skillKey, created.id);
                }
            }

            const latestMapping = await tx.skillMappingVersion.findFirst({
                where: { courseId: job.courseId },
                orderBy: { versionNumber: "desc" },
                select: { versionNumber: true },
            });
            const nextVersion = (latestMapping?.versionNumber ?? 0) + 1;

            const draftMapping = await tx.skillMappingVersion.create({
                data: {
                    courseId: job.courseId,
                    versionNumber: nextVersion,
                    status: "draft",
                },
                select: { id: true },
            });

            if (validated.prerequisites.length > 0) {
                await tx.skillPrerequisite.createMany({
                    data: validated.prerequisites.map((edge) => ({
                        mappingVersionId: draftMapping.id,
                        skillId: skillIdByKey.get(edge.skillKey)!,
                        prerequisiteSkillId: skillIdByKey.get(edge.prerequisiteSkillKey)!,
                    })),
                });
            }

            // Resolve only anchors that were actually sent to the generator, inside the write transaction.
            const chunks = source && excerpts ? await tx.sourceChunk.findMany({
                where: {
                    sourceId: source.sourceId, sectionAnchor: { in: excerpts.map(row => row.anchor) },
                    source: { status: "ready", OR: [{ ownerId: job.userId }, { isPublic: true }] },
                },
                select: { id: true, sectionAnchor: true, content: true, pageNumber: true },
            }) : [];
            for (const lesson of validated.lessons) {
                const blocks = lesson.blocks;
                if (blocks) delete blocks.citations;
                const body = blocks?.sections.map(section => section.body).join("\n") ?? "";
                const anchors = new Set([...body.matchAll(/\[(sec-\d+)\]/g)].map(match => match[1]));
                if (source && !anchors.size) {
                    throw new GenerationValidationError("INVALID_CITATION", "Missing source anchor");
                }
                const citations = [...anchors].map(anchor => {
                    const excerpt = excerpts?.find(item => item.anchor === anchor);
                    const chunk = chunks.find(item => item.sectionAnchor === anchor && excerpt &&
                        item.content.startsWith(excerpt.content));
                    if (!chunk || !source || !excerpt) {
                        throw new GenerationValidationError("INVALID_CITATION", "Unknown source anchor");
                    }
                    return {
                        sourceId: source.sourceId, chunkId: chunk.id, pageNumber: chunk.pageNumber,
                        quote: excerpt.content.slice(0, 500).trim(), verified: true,
                    };
                });
                const createdLesson = await tx.lesson.create({
                    data: {
                        courseId: job.courseId,
                        title: lesson.title,
                        position: lesson.position,
                        content: lesson.content,
                        ...(blocks ? { blocks } : {}),
                        ...(citations.length ? { citations: { create: citations } } : {}),
                    },
                    select: { id: true },
                });

                for (const questionInput of lesson.questions) {
                    const question = await tx.question.create({
                        data: {
                            lessonId: createdLesson.id,
                            status: "draft",
                        },
                        select: { id: true },
                    });

                    let effectiveType = questionInput.type;
                    let promptPayload: Record<string, unknown> | undefined;
                    let answerPayload: Record<string, unknown> | undefined;
                    if (effectiveType === "match") {
                        const rawPairs = Array.isArray(questionInput.pairs) ? questionInput.pairs : [];
                        if (rawPairs.length >= 2) {
                            const left = rawPairs.map((p: Record<string, unknown>, i: number) => ({
                                id: `l-${i}`,
                                text: String(p.left ?? p.term ?? p.a ?? `Mục ${i + 1}`),
                            }));
                            const right = rawPairs.map((p: Record<string, unknown>, i: number) => ({
                                id: `r-${i}`,
                                text: String(p.right ?? p.definition ?? p.match ?? p.b ?? `Đáp án ${i + 1}`),
                            }));
                            promptPayload = { left, right };
                            answerPayload = { type: "match", pairs: rawPairs.map((_: unknown, i: number) => ({ leftId: `l-${i}`, rightId: `r-${i}` })) };
                        } else {
                            effectiveType = "short";
                        }
                    }
                    if (effectiveType === "blank") {
                        const normalizedTpl = questionInput.prompt.replace(/_{3,}|\.{3,}/g, "___");
                        const template = normalizedTpl.includes("___") ? normalizedTpl : `${normalizedTpl} ___`;
                        const blankCount = (template.match(/___/g) ?? ["___"]).length;
                        const singleAns = questionInput.acceptedAnswers?.length
                            ? questionInput.acceptedAnswers
                            : [questionInput.answerKey];
                        promptPayload = { template, blankCount };
                        answerPayload = {
                            type: "blank",
                            answers: Array.from({ length: blankCount }, () => singleAns),
                        };
                    } else if (effectiveType === "short") {
                        promptPayload = { maxLength: 500 };
                        answerPayload = {
                            type: "short",
                            text: questionInput.acceptedAnswers?.[0] ?? questionInput.answerKey,
                        };
                    }

                    const questionVersion = await tx.questionVersion.create({
                        data: {
                            questionId: question.id,
                            versionNumber: 1,
                            type: effectiveType,
                            prompt: questionInput.prompt,
                            options: questionInput.options,
                            answerKey: questionInput.answerKey.slice(0, 128),
                            ...(promptPayload ? { promptPayload: promptPayload as object } : {}),
                            ...(answerPayload ? { answerPayload: answerPayload as object } : {}),
                            explanation: questionInput.explanation ?? null,
                        },
                        select: { id: true },
                    });

                    const links = [
                        {
                            mappingVersionId: draftMapping.id,
                            questionVersionId: questionVersion.id,
                            skillId: skillIdByKey.get(questionInput.primarySkillKey)!,
                            isPrimary: true,
                        },
                        ...(questionInput.secondarySkillKeys ?? []).map((secondaryKey) => ({
                            mappingVersionId: draftMapping.id,
                            questionVersionId: questionVersion.id,
                            skillId: skillIdByKey.get(secondaryKey)!,
                            isPrimary: false,
                        })),
                    ];

                    await tx.questionSkill.createMany({ data: links });
                }
            }

            await tx.course.update({
                where: { id: job.courseId },
                data: { status: "awaiting_approval" },
            });

            const proposalData = {
                lessons: validated.lessons.map((l) => ({
                    position: l.position,
                    title: l.title,
                    summary: (() => {
                        const text = l.content.trim();
                        if (text.length <= 220) return text;
                        const firstSentence = text.match(/^.{40,220}?[.!?](?=\s|$)/)?.[0];
                        if (firstSentence) return firstSentence;
                        const cut = text.slice(0, 220);
                        const lastSpace = cut.lastIndexOf(" ");
                        return (lastSpace > 80 ? cut.slice(0, lastSpace) : cut) + "...";
                    })(),
                })),
                skills: validated.skills.map((s) => ({
                    skillKey: s.skillKey,
                    name: s.name,
                    prerequisites: validated.prerequisites
                        .filter((p) => p.skillKey === s.skillKey)
                        .map((p) => p.prerequisiteSkillKey),
                })),
            };

            await tx.generationJob.update({
                where: { id: job.id },
                data: {
                    status: "succeeded",
                    progress: 100,
                    phase: "completed",
                    readyLessonCount: validated.lessons.length,
                    proposal: proposalData,
                    errorCode: null,
                    provider: adapter.provider,
                    modelName: adapter.modelName,
                    finishedAt: new Date(),
                },
            });
        });
    } catch (error) {
        console.error(`Generation failed [jobId=${job.id}]`);
        const errorCode = error instanceof GenerationValidationError
            ? error.code
            : "GENERATION_FAILED";
        await markJobFailed(job.id, job.courseId, errorCode, adapter);
    }
}

/**
 * GEN-02: Reads generation job progress and terminal status for the owning user.
 */
export async function getGenerationJobStatus(
    userId: string,
    jobId: string,
): Promise<GenerationJobPublicDTO> {
    const job = await prisma.generationJob.findFirst({
        where: {
            id: jobId,
            userId,
            course: { ownerId: userId },
        },
        select: {
            id: true,
            courseId: true,
            status: true,
            progress: true,
            errorCode: true,
            lessonCount: true,
            readyLessonCount: true,
            proposal: true,
            finishedAt: true,
        },
    });

    if (!job) {
        throw new AppError(404, "JOB_NOT_FOUND", "Không tìm thấy tác vụ tạo khóa học");
    }

    return {
        jobId: job.id,
        courseId: job.courseId,
        status: job.status,
        progress: job.progress,
        ...(job.status === "failed" && job.errorCode === "INVALID_CITATION"
            ? { errorCode: "INVALID_CITATION" as const } : {}),
        finishedAt: job.finishedAt ? job.finishedAt.toISOString() : null,
        ...(job.proposal ? { proposal: job.proposal as GenerationJobPublicDTO["proposal"] } : {}),
        ...(job.readyLessonCount > 0
            ? { lessonProgress: { ready: job.readyLessonCount, total: job.lessonCount } }
            : {}),
    };
}

/**
 * GEN-03: Validates draft curriculum (DAG acyclicity + 1 primary KC per question)
 * and atomically promotes the course to ready without overwriting historical approved mappings.
 */
export async function approveGeneratedCourse(
    userId: string,
    courseId: string,
): Promise<CourseApprovalResultDTO> {
    return prisma.$transaction(async (tx) => {
        const course = await tx.course.findFirst({
            where: { id: courseId, ownerId: userId },
            select: { id: true, status: true },
        });
        if (!course) {
            throw new AppError(404, "COURSE_NOT_FOUND", "Không tìm thấy khóa học");
        }
        if (course.status !== "awaiting_approval") {
            throw new AppError(
                409,
                "COURSE_STATE_CONFLICT",
                "Khóa học chưa ở trạng thái chờ duyệt",
            );
        }

        const draftMapping = await tx.skillMappingVersion.findFirst({
            where: { courseId: course.id, status: "draft" },
            orderBy: { versionNumber: "desc" },
            select: { id: true, versionNumber: true },
        });
        if (!draftMapping) {
            throw new AppError(
                422,
                "INVALID_SKILL_GRAPH",
                "Khóa học chưa có sơ đồ kỹ năng nháp để duyệt",
            );
        }

        const [lessons, skills, prerequisites, questions] = await Promise.all([
            tx.lesson.findMany({
                where: { courseId: course.id },
                select: {
                    id: true, blocks: true, citations: { select: {
                        sourceId: true, verified: true, quote: true,
                        chunk: { select: { sourceId: true, content: true, sectionAnchor: true } },
                    } },
                },
            }),
            tx.skill.findMany({
                where: { courseId: course.id },
                select: { id: true },
            }),
            tx.skillPrerequisite.findMany({
                where: { mappingVersionId: draftMapping.id },
                select: { skillId: true, prerequisiteSkillId: true },
            }),
            tx.question.findMany({
                where: {
                    lesson: { courseId: course.id },
                    status: { not: "archived" },
                },
                select: {
                    id: true,
                    versions: {
                        orderBy: { versionNumber: "desc" },
                        take: 1,
                        select: {
                            id: true,
                            options: true,
                            answerKey: true,
                            skillMappings: {
                                where: { mappingVersionId: draftMapping.id },
                                select: {
                                    isPrimary: true,
                                    skill: { select: { courseId: true } },
                                },
                            },
                        },
                    },
                },
            }),
        ]);

        if (skills.length === 0) {
            throw new AppError(
                422,
                "INVALID_SKILL_GRAPH",
                "Khóa học cần có ít nhất một kỹ năng trước khi duyệt",
            );
        }

        const dag = validateSkillDag(
            skills.map((skill) => skill.id),
            prerequisites,
        );
        if (!dag.valid) {
            throw new AppError(
                422,
                "INVALID_SKILL_GRAPH",
                "Đồ thị kỹ năng tiên quyết không hợp lệ",
                { reason: dag.reason },
            );
        }

        const lessonsCount = lessons.length;
        const attached = await tx.courseSource.findFirst({
            where: { courseId: course.id, role: "primary" },
            select: { sourceId: true, selectedSectionAnchors: true,
                source: { select: { ownerId: true, isPublic: true, status: true } } },
        });
        const allowed = new Set((attached?.selectedSectionAnchors ?? []) as string[]);
        const invalidCitation = lessons.some(lesson => {
            const sections = (lesson.blocks as { sections?: { body: string }[] } | null)?.sections ?? [];
            const markers = new Set([...sections.map(section => section.body).join("\n")
                .matchAll(/\[(sec-\d+)\]/g)].map(match => match[1]));
            if (!attached) return markers.size > 0 || lesson.citations.length > 0;
            return !markers.size || markers.size !== lesson.citations.length ||
                lesson.citations.some(citation =>
                    !citation.verified || citation.sourceId !== attached.sourceId ||
                    citation.chunk.sourceId !== attached.sourceId || !citation.quote.trim() ||
                    !citation.chunk.content.includes(citation.quote) ||
                    !markers.delete(citation.chunk.sectionAnchor) ||
                    (allowed.size > 0 && !allowed.has(citation.chunk.sectionAnchor)));
        });
        if (invalidCitation || (attached && (attached.source.status !== "ready" ||
            (!attached.source.isPublic && attached.source.ownerId !== userId)))) {
            throw new AppError(422, "INVALID_CITATION", "Trích dẫn không còn khớp tài liệu hoặc chương đã chọn. Hãy kiểm tra lại nguồn.");
        }
        if (lessonsCount === 0 || questions.length === 0) {
            throw new AppError(
                422,
                "INCOMPLETE_QUESTION_MAPPING",
                "Khóa học cần có đầy đủ bài học và câu hỏi trước khi duyệt",
            );
        }

        for (const question of questions) {
            const latestVersion = question.versions[0];
            if (!latestVersion) {
                throw new AppError(
                    422,
                    "INCOMPLETE_QUESTION_MAPPING",
                    "Câu hỏi chưa có phiên bản hợp lệ để duyệt",
                );
            }

            if (Array.isArray(latestVersion.options) && latestVersion.options.length > 0) {
                const parsedOptions = optionsSchema.safeParse(latestVersion.options);
                if (!parsedOptions.success || !parsedOptions.data.some((option) => option.id === latestVersion.answerKey)) {
                    throw new AppError(
                        422,
                        "INCOMPLETE_QUESTION_MAPPING",
                        "Đáp án chuẩn của câu hỏi không nằm trong danh sách lựa chọn",
                    );
                }
            }

            const links = latestVersion.skillMappings;
            const hasCrossCourseSkill = links.some((link) => link.skill.courseId !== course.id);
            const primaryCount = links.filter((link) => link.isPrimary).length;
            if (hasCrossCourseSkill || links.length === 0 || primaryCount !== 1) {
                throw new AppError(
                    422,
                    "INCOMPLETE_QUESTION_MAPPING",
                    "Mỗi câu hỏi phải được gán đúng một kỹ năng chính trong sơ đồ duyệt",
                );
            }
        }

        // Preserve any prior approved mapping versions intact; approve only this draft version.
        await tx.skillMappingVersion.update({
            where: { id: draftMapping.id },
            data: {
                status: "approved",
                approvedAt: new Date(),
            },
        });

        await tx.question.updateMany({
            where: { lesson: { courseId: course.id }, status: "draft" },
            data: { status: "active" },
        });

        const approvedCourse = await tx.course.updateMany({
            where: { id: course.id, ownerId: userId, status: "awaiting_approval" },
            data: { status: "ready" },
        });
        if (approvedCourse.count !== 1) {
            throw new AppError(
                409,
                "COURSE_STATE_CONFLICT",
                "Trạng thái khóa học đã thay đổi trong lúc duyệt",
            );
        }

        const totalLessons = await tx.lesson.count({ where: { courseId: course.id } });

        return {
            courseId: course.id,
            status: "ready",
            approvedMappingVersionId: draftMapping.id,
            lessonProgress: { ready: totalLessons, total: totalLessons },
        };
    }, { isolationLevel: "Serializable" });
}

