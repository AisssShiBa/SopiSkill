import { createHash, createHmac, randomUUID } from "node:crypto";
import {
    generateReelResponseSchema,
    getReelResponseSchema,
    reelManifestSchema,
    type ReelLanguage,
    type ReelManifestDTO,
} from "@sopiskill/shared";
import { AppError } from "../lib/errors.js";
import { prisma } from "../lib/prisma.js";

const audioBufferCache = new Map<string, Buffer>();

function buildFallbackSilentWav(durationMs = 1200, sampleRate = 16000): Buffer {
    const numSamples = Math.max(1, Math.floor((sampleRate * durationMs) / 1000));
    const dataSize = numSamples * 2;
    const buf = Buffer.alloc(44 + dataSize);
    buf.write("RIFF", 0);
    buf.writeUInt32LE(36 + dataSize, 4);
    buf.write("WAVE", 8);
    buf.write("fmt ", 12);
    buf.writeUInt32LE(16, 16);
    buf.writeUInt16LE(1, 20);
    buf.writeUInt16LE(1, 22);
    buf.writeUInt32LE(sampleRate, 24);
    buf.writeUInt32LE(sampleRate * 2, 28);
    buf.writeUInt16LE(2, 32);
    buf.writeUInt16LE(16, 34);
    buf.write("data", 36);
    buf.writeUInt32LE(dataSize, 40);
    return buf;
}

function signAiRequest(method: string, path: string, rawBody: string): Record<string, string> {
    const secret = process.env.AI_SERVICE_HMAC_SECRET ?? "sopiskill-internal-dev-secret";
    const ts = String(Math.floor(Date.now() / 1000));
    const bodyHash = createHash("sha256").update(rawBody).digest("hex");
    const sig = createHmac("sha256", secret)
        .update(`${ts}\n${method.toUpperCase()}\n${path}\n${bodyHash}`)
        .digest("hex");
    return {
        "Content-Type": "application/json",
        "X-Internal-Timestamp": ts,
        "X-Internal-Signature": sig,
    };
}

async function synthesizeClipAudio(text: string, language: ReelLanguage): Promise<{ buffer: Buffer; durationMs: number; provider: string }> {
    const aiUrl = (process.env.AI_SERVICE_URL ?? "http://127.0.0.1:8000").replace(/\/$/, "");
    try {
        const body = JSON.stringify({ text: text.slice(0, 4000), language });
        const resp = await fetch(`${aiUrl}/tts`, {
            method: "POST",
            headers: signAiRequest("POST", "/tts", body),
            body,
            signal: AbortSignal.timeout(5_000),
        });
        if (resp.ok) {
            const json = (await resp.json()) as { audio_base64?: string; duration_ms?: number; provider?: string };
            if (json.audio_base64) {
                return {
                    buffer: Buffer.from(json.audio_base64, "base64"),
                    durationMs: Math.max(800, Number(json.duration_ms ?? 1200)),
                    provider: json.provider ?? "mock",
                };
            }
        }
    } catch {
        // Fallback to local silent WAV in 0đ/offline mode
    }
    const durationMs = Math.max(800, Math.min(15000, text.split(/\s+/).length * 280));
    return {
        buffer: buildFallbackSilentWav(durationMs),
        durationMs,
        provider: "mock",
    };
}

function buildWordTimings(text: string, sceneStartMs: number, sceneDurationMs: number) {
    const rawWords = text.trim().split(/\s+/).filter(Boolean).slice(0, 400);
    if (rawWords.length === 0) return [];
    const stepMs = Math.max(10, Math.floor(sceneDurationMs / rawWords.length));
    return rawWords.map((word, idx) => {
        const startMs = sceneStartMs + idx * stepMs;
        const endMs = idx === rawWords.length - 1
            ? Math.max(startMs + 1, sceneStartMs + sceneDurationMs)
            : startMs + stepMs;
        return { word: word.slice(0, 120), startMs, endMs };
    });
}

export async function generateLessonReel(userId: string, lessonId: string, language: ReelLanguage = "vi") {
    const lesson = await prisma.lesson.findFirst({
        where: { id: lessonId, course: { ownerId: userId } },
        select: { id: true, courseId: true, title: true, content: true, blocksJson: true, reelVersion: true },
    });
    if (!lesson) {
        throw new AppError(404, "LESSON_NOT_FOUND", "Không tìm thấy bài học");
    }

    const blocks = (lesson.blocksJson ?? {}) as {
        sections?: Array<{ heading?: string; body?: string }>;
        takeaway?: string;
    };
    const sceneTexts: Array<{ type: string; text: string }> = [];
    sceneTexts.push({ type: "title", text: lesson.title });
    if (Array.isArray(blocks.sections)) {
        for (const sec of blocks.sections.slice(0, 10)) {
            const combined = [sec.heading, sec.body].filter(Boolean).join(". ").trim();
            if (combined) sceneTexts.push({ type: "concept", text: combined });
        }
    }
    if (blocks.takeaway) {
        sceneTexts.push({ type: "takeaway", text: blocks.takeaway });
    }
    if (sceneTexts.length === 1 && lesson.content.trim()) {
        sceneTexts.push({ type: "concept", text: lesson.content.trim().slice(0, 2000) });
    }

    const contentVersion = (lesson.reelVersion ?? 0) + 1;
    const reelId = randomUUID();
    let cursorMs = 0;
    const scenes: ReelManifestDTO["scenes"] = [];
    const mediaRows: Array<{
        clipId: string;
        objectKey: string;
        byteSize: number;
        durationMs: number;
        provider: string;
    }> = [];

    for (let i = 0; i < sceneTexts.length; i++) {
        const item = sceneTexts[i];
        const clipId = `clip_${i + 1}`;
        const synth = await synthesizeClipAudio(item.text, language);
        const startMs = cursorMs;
        const endMs = cursorMs + synth.durationMs;
        cursorMs = endMs;

        const objectKey = `reels/${lesson.courseId}/${lesson.id}/${reelId}/${clipId}.wav`;
        audioBufferCache.set(`${lesson.id}:${clipId}`, synth.buffer);
        mediaRows.push({
            clipId,
            objectKey,
            byteSize: synth.buffer.length,
            durationMs: synth.durationMs,
            provider: synth.provider,
        });

        scenes.push({
            id: `scene-${i + 1}`,
            type: item.type,
            startMs,
            endMs,
            clipId,
            text: item.text.slice(0, 4000),
            words: buildWordTimings(item.text, startMs, synth.durationMs),
        });
    }

    const manifest = reelManifestSchema.parse({
        version: contentVersion,
        language,
        durationMs: cursorMs,
        scenes,
    });

    await prisma.$transaction(async (tx) => {
        await tx.lessonReel.create({
            data: {
                id: reelId,
                lessonId: lesson.id,
                courseId: lesson.courseId,
                contentVersion,
                language,
                status: "ready",
                durationMs: cursorMs,
                manifestJson: manifest as object,
            },
        });
        for (const m of mediaRows) {
            await tx.mediaCall.create({
                data: {
                    lessonId: lesson.id,
                    reelId,
                    provider: m.provider,
                    voice: language === "vi" ? "vi-VN-Standard" : "en-US-Standard",
                    clipId: m.clipId,
                    objectKey: m.objectKey,
                    contentType: "audio/wav",
                    byteSize: m.byteSize,
                    durationMs: m.durationMs,
                    status: "ready",
                },
            });
        }
        await tx.lesson.update({
            where: { id: lesson.id },
            data: { reelStatus: "ready", reelVersion: contentVersion },
        });
    });

    return generateReelResponseSchema.parse({
        data: { reelId, status: "ready", lessonId: lesson.id },
    });
}

export async function getLessonReel(userId: string, lessonId: string) {
    const lesson = await prisma.lesson.findFirst({
        where: { id: lessonId, course: { ownerId: userId } },
        select: { id: true },
    });
    if (!lesson) {
        throw new AppError(404, "LESSON_NOT_FOUND", "Không tìm thấy bài học");
    }
    const reel = await prisma.lessonReel.findFirst({
        where: { lessonId: lesson.id },
        orderBy: { contentVersion: "desc" },
    });
    if (!reel) {
        throw new AppError(404, "REEL_NOT_FOUND", "Bài học chưa có Reel");
    }
    const manifest = reel.manifestJson ? reelManifestSchema.parse(reel.manifestJson) : null;
    return getReelResponseSchema.parse({
        data: {
            reelId: reel.id,
            status: reel.status,
            contentVersion: reel.contentVersion,
            language: reel.language,
            durationMs: reel.durationMs,
            manifest,
        },
    });
}

export async function getLessonReelAudio(userId: string, lessonId: string, clipId: string) {
    const media = await prisma.mediaCall.findFirst({
        where: {
            lessonId,
            clipId,
            lesson: { course: { ownerId: userId } },
        },
        orderBy: { createdAt: "desc" },
        select: { contentType: true, durationMs: true },
    });
    if (!media) {
        throw new AppError(404, "REEL_AUDIO_NOT_FOUND", "Không tìm thấy audio Reel");
    }
    const cached = audioBufferCache.get(`${lessonId}:${clipId}`);
    const buffer = cached ?? buildFallbackSilentWav(media.durationMs ?? 1200);
    return {
        contentType: media.contentType || "audio/wav",
        buffer,
    };
}

