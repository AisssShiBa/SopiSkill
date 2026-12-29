import * as z from "zod";
import { dataResponseSchema, uuidSchema } from "./common.js";

export const REEL_AUDIO_CONTENT_TYPES = ["audio/wav", "audio/mpeg"] as const;
export const REEL_MAX_SCENES = 60;
export const REEL_MAX_WORDS_PER_SCENE = 400;

export const reelStatusSchema = z.enum(["none", "pending", "ready", "failed"]);
export const reelJobStatusSchema = z.enum([
  "pending",
  "scripting",
  "synthesizing",
  "ready",
  "failed",
]);
export const reelLanguageSchema = z.enum(["vi", "en"]);
export const reelClipIdSchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{1,64}$/, "clipId must match [A-Za-z0-9_-]{1,64}");

/** POST /api/v1/lessons/:lessonId/reel — header Idempotency-Key (UUID v4) bắt buộc, không đặt trong body. */
export const generateReelRequestSchema = z.strictObject({
  language: reelLanguageSchema.optional(),
});

export const generateReelDataSchema = z.strictObject({
  reelId: uuidSchema,
  status: reelJobStatusSchema,
  lessonId: uuidSchema,
});
export const generateReelResponseSchema = dataResponseSchema(generateReelDataSchema);

export const reelWordTimingSchema = z
  .strictObject({
    word: z.string().trim().min(1).max(120),
    startMs: z.number().int().min(0),
    endMs: z.number().int().min(1),
  })
  .superRefine((word, ctx) => {
    if (word.endMs <= word.startMs) {
      ctx.addIssue({
        code: "custom",
        message: "word endMs must be greater than startMs",
        path: ["endMs"],
      });
    }
  });

/**
 * Danh sách chính thức 11 loại scene chưa được chốt trong spec nên type giữ dạng chuỗi tối đa 32 ký tự
 * cho đến khi Đạt và Hữu duyệt enum chính thức.
 */
export const reelSceneSchema = z
  .strictObject({
    id: z.string().trim().min(1).max(64),
    type: z.string().trim().min(1).max(32),
    startMs: z.number().int().min(0),
    endMs: z.number().int().min(1),
    clipId: reelClipIdSchema.optional(),
    text: z.string().trim().min(1).max(4000),
    words: z.array(reelWordTimingSchema).max(REEL_MAX_WORDS_PER_SCENE),
  })
  .superRefine((scene, ctx) => {
    if (scene.endMs <= scene.startMs) {
      ctx.addIssue({
        code: "custom",
        message: "scene endMs must be greater than startMs",
        path: ["endMs"],
      });
    }
    for (let i = 1; i < scene.words.length; i++) {
      if (scene.words[i].startMs < scene.words[i - 1].endMs) {
        ctx.addIssue({
          code: "custom",
          message: "words must be ordered with non-decreasing timestamps",
          path: ["words", i, "startMs"],
        });
      }
    }
  });

export const reelManifestSchema = z.strictObject({
  version: z.number().int().min(1),
  language: reelLanguageSchema,
  durationMs: z.number().int().min(0),
  scenes: z.array(reelSceneSchema).min(1).max(REEL_MAX_SCENES),
});

export const getReelDataSchema = z.strictObject({
  reelId: uuidSchema,
  status: reelJobStatusSchema,
  contentVersion: z.number().int().min(1),
  language: reelLanguageSchema,
  durationMs: z.number().int().min(0).nullable(),
  manifest: reelManifestSchema.nullable(),
});
export const getReelResponseSchema = dataResponseSchema(getReelDataSchema);

export const reelAudioParamsSchema = z.strictObject({
  lessonId: uuidSchema,
  clipId: reelClipIdSchema,
});

export type ReelStatus = z.infer<typeof reelStatusSchema>;
export type ReelJobStatus = z.infer<typeof reelJobStatusSchema>;
export type ReelLanguage = z.infer<typeof reelLanguageSchema>;
export type GenerateReelRequest = z.infer<typeof generateReelRequestSchema>;
export type GenerateReelDataDTO = z.infer<typeof generateReelDataSchema>;
export type ReelWordTimingDTO = z.infer<typeof reelWordTimingSchema>;
export type ReelSceneDTO = z.infer<typeof reelSceneSchema>;
export type ReelManifestDTO = z.infer<typeof reelManifestSchema>;
export type GetReelDataDTO = z.infer<typeof getReelDataSchema>;
export type ReelAudioParams = z.infer<typeof reelAudioParamsSchema>;
