import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { loadLesson } from "../../frontend/src/features/courses/api";
import { generateIdempotencyKey } from "../../frontend/src/features/learning/api";
import {
    listSources,
    loadSourceDetail,
    MAX_SOURCE_BYTES,
    requestSourceUpload,
    triggerSourceIngest,
    validateSourceFile,
} from "../../frontend/src/features/resources/api";
import {
    stopTutorStream,
    streamTutorMessage,
    type TutorVisualDTO,
} from "../../frontend/src/features/tutor/api";
import {
    deleteLearnerMemory,
    loadLearnerMemories,
    updateLearnerMemory,
} from "../../frontend/src/features/tutor/memoryApi";
import { clearAccessToken, setAccessToken } from "../../frontend/src/shared/auth/tokenStore";

const courseId = "22222222-2222-4222-8222-222222222201";
const lessonId = "33333333-3333-4333-8333-333333333301";
const sourceId = "44444444-4444-4444-8444-444444444499";
const sessionId = "55555555-5555-4555-8555-555555555599";
const memoryId = "66666666-6666-4666-8666-666666666699";
const timestamp = "2026-12-25T03:00:00.000Z";

function jsonResponse(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
    });
}

function sseResponse(frames: string[]): Response {
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
        start(controller) {
            for (const frame of frames) {
                controller.enqueue(encoder.encode(frame));
            }
            controller.close();
        },
    });
    return new Response(stream, {
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
    });
}

describe("W11 Wave 3 frontend sources, Tutor SSE, Learner Memory & figures/citations", () => {
    beforeEach(() => {
        clearAccessToken();
        setAccessToken("test-access-token", 900);
        vi.stubGlobal("document", { cookie: "" });
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it("validates source files (.pdf/.docx/.epub/.md/.txt <= 25MB) and runs upload/ingest/list", async () => {
        expect(validateSourceFile({ name: "dsa-guide.pdf", size: 1024 })).toEqual({
            ok: true,
            sourceType: "pdf",
            title: "dsa-guide",
        });
        expect(validateSourceFile({ name: "virus.exe", size: 1024 }).ok).toBe(false);
        expect(validateSourceFile({ name: "empty.md", size: 0 }).ok).toBe(false);
        expect(validateSourceFile({ name: "huge.pdf", size: MAX_SOURCE_BYTES + 1 }).ok).toBe(false);

        const key = generateIdempotencyKey();
        const fetchMock = vi.spyOn(globalThis, "fetch")
            .mockResolvedValueOnce(jsonResponse({
                data: { sourceId, uploadUrl: "http://127.0.0.1:9010/presigned/dsa.pdf" },
            }, 201))
            .mockResolvedValueOnce(jsonResponse({
                data: { sourceId, status: "ingesting" },
            }, 202))
            .mockResolvedValueOnce(jsonResponse({
                data: {
                    id: sourceId,
                    title: "DSA Guide",
                    sourceType: "pdf",
                    status: "ready",
                    briefJson: {
                        summary: "Tài liệu về danh sách liên kết và ngăn xếp.",
                        sections: [
                            { anchor: "ch1", title: "Chương 1: Danh sách liên kết", pageStart: 1, pageEnd: 12 },
                            { anchor: "ch2", title: "Chương 2: Ngăn xếp", pageStart: 13, pageEnd: 24 },
                        ],
                    },
                    createdAt: timestamp,
                },
            }))
            .mockResolvedValueOnce(jsonResponse({
                data: [
                    {
                        id: sourceId,
                        title: "DSA Guide",
                        sourceType: "pdf",
                        status: "ready",
                        createdAt: timestamp,
                    },
                ],
                meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
            }));

        const upload = await requestSourceUpload({ title: "DSA Guide", sourceType: "pdf", byteSize: 2048 });
        expect(upload.sourceId).toBe(sourceId);

        const ingest = await triggerSourceIngest(sourceId, key);
        expect(ingest.status).toBe("ingesting");
        expect((fetchMock.mock.calls[1][1]?.headers as Headers).get("Idempotency-Key")).toBe(key);

        const detail = await loadSourceDetail(sourceId);
        expect(detail.briefJson?.sections).toHaveLength(2);

        const list = await listSources(1, 20);
        expect(list).toHaveLength(1);
    });

    it("streams Tutor SSE (meta, delta, visual, done) and supports stopTutorStream", async () => {
        const key = generateIdempotencyKey();
        const chunks: string[] = [];
        const visuals: TutorVisualDTO[] = [];
        let receivedKind: "chat" | "hint" | null = null;

        vi.spyOn(globalThis, "fetch")
            .mockResolvedValueOnce(sseResponse([
                `event: meta\ndata: ${JSON.stringify({ kind: "hint" })}\n\n`,
                `event: delta\ndata: ${JSON.stringify({ text: "Hãy thử " })}\n\n`,
                `event: delta\ndata: ${JSON.stringify({ text: "kiểm tra điều kiện dừng." })}\n\n`,
                `event: visual\ndata: ${JSON.stringify({
                    type: "diagram",
                    title: "Luồng duyệt",
                    content: "head -> node1 -> null",
                })}\n\n`,
                `event: done\ndata: ${JSON.stringify({
                    userMessage: { role: "user", kind: "chat", content: "Gợi ý giúp mình", createdAt: timestamp },
                    assistantMessage: {
                        role: "assistant",
                        kind: "hint",
                        content: "Hãy thử kiểm tra điều kiện dừng.",
                        createdAt: timestamp,
                        visualsJson: [{ type: "diagram", title: "Luồng duyệt", content: "head -> node1 -> null" }],
                    },
                })}\n\n`,
            ]))
            .mockResolvedValueOnce(new Response(null, { status: 204 }));

        const turn = await streamTutorMessage(
            sessionId,
            { content: "Gợi ý giúp mình" },
            key,
            {
                onKind: kind => { receivedKind = kind; },
                onDelta: chunk => { chunks.push(chunk); },
                onVisual: visual => { visuals.push(visual); },
            },
        );

        expect(receivedKind).toBe("hint");
        expect(chunks.join("")).toBe("Hãy thử kiểm tra điều kiện dừng.");
        expect(visuals).toHaveLength(1);
        expect(turn.assistantMessage.visualsJson).toHaveLength(1);

        await stopTutorStream(sessionId);
    });

    it("manages Learner Memory notes (GET, PATCH enabled/userLocked, DELETE) and parses lesson figures/citations", async () => {
        vi.spyOn(globalThis, "fetch")
            .mockResolvedValueOnce(jsonResponse({
                data: [
                    {
                        id: memoryId,
                        courseId,
                        layer: "course_pattern",
                        origin: "system_inferred",
                        content: "Thường hay nhầm con trỏ next khi xóa phần tử cuối.",
                        confidence: 0.85,
                        enabled: true,
                        userLocked: false,
                        createdAt: timestamp,
                        updatedAt: timestamp,
                    },
                ],
            }))
            .mockResolvedValueOnce(jsonResponse({
                data: {
                    id: memoryId,
                    courseId,
                    layer: "course_pattern",
                    origin: "user_edited",
                    content: "Thường hay nhầm con trỏ next khi xóa phần tử cuối.",
                    confidence: 0.85,
                    enabled: true,
                    userLocked: true,
                    createdAt: timestamp,
                    updatedAt: timestamp,
                },
            }))
            .mockResolvedValueOnce(new Response(null, { status: 204 }))
            .mockResolvedValueOnce(jsonResponse({
                data: {
                    id: lessonId,
                    courseId,
                    title: "Bài có hình & trích dẫn",
                    position: 1,
                    content: "Fallback",
                    blocks: {
                        sections: [{ heading: "Tổng quan", body: "Nội dung chính." }],
                        takeaway: "Ghi nhớ cấu trúc.",
                        terms: [],
                        figures: [{ sourceId, figureId: "fig-1", caption: "Sơ đồ bộ nhớ Linked List" }],
                        citations: [
                            { sourceTitle: "DSA Guide", pageNumber: 4, quote: "Each node holds data and a next pointer.", verified: true },
                        ],
                    },
                },
            }));

        const notes = await loadLearnerMemories();
        expect(notes).toHaveLength(1);

        const locked = await updateLearnerMemory(memoryId, { userLocked: true });
        expect(locked.userLocked).toBe(true);

        await deleteLearnerMemory(memoryId);

        const lesson = await loadLesson(lessonId);
        expect(lesson.blocks?.figures).toHaveLength(1);
        expect(lesson.blocks?.citations).toHaveLength(1);
    });
});
