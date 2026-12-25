import * as z from "zod";
import { dataResponseSchema, utcTimestampSchema, uuidSchema } from "./common.js";

const tutorPlotParamSchema = z.strictObject({
  name: z.string().trim().min(1).max(24),
  min: z.number().finite(),
  max: z.number().finite(),
  step: z.number().positive().optional(),
  defaultValue: z.number().finite(),
});

export const tutorVisualSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("plot"),
    title: z.string().trim().min(1).max(200),
    caption: z.string().trim().min(1).max(500).optional(),
    expression: z.string().trim().min(1).max(200),
    xRange: z.tuple([z.number().finite(), z.number().finite()]),
    params: z.array(tutorPlotParamSchema).max(5).optional(),
  }),
  z.strictObject({
    type: z.literal("code"),
    title: z.string().trim().min(1).max(200),
    language: z.string().trim().min(1).max(40),
    code: z.string().min(1).max(5000),
    caption: z.string().trim().min(1).max(500).optional(),
  }),
  z.strictObject({
    type: z.literal("diagram"),
    title: z.string().trim().min(1).max(200),
    content: z.string().trim().min(1).max(2000),
    caption: z.string().trim().min(1).max(500).optional(),
  }),
]);

export const createTutorSessionRequestSchema = z.strictObject({
  lessonId: uuidSchema.optional(),
});

export const tutorMessagePublicSchema = z.strictObject({
  role: z.enum(["user", "assistant"]),
  kind: z.enum(["chat", "hint"]),
  content: z.string().trim().min(1).max(2000),
  visualsJson: z.array(tutorVisualSchema).optional(),
  capabilitiesJson: z.array(z.string()).optional(),
  createdAt: utcTimestampSchema,
});

export const tutorSessionPublicSchema = z.strictObject({
  id: uuidSchema,
  courseId: uuidSchema,
  title: z.string().trim().min(1).max(200).nullable(),
  createdAt: utcTimestampSchema,
  updatedAt: utcTimestampSchema,
});

export const sendTutorMessageRequestSchema = z.strictObject({
  content: z.string().trim().min(1).max(2000),
  lessonId: uuidSchema.optional(),
  questionVersionId: uuidSchema.optional(),
});

export const tutorStreamEventSchema = z.discriminatedUnion("type", [
  z.strictObject({
    id: z.number().int().min(1),
    type: z.literal("meta"),
    kind: z.enum(["chat", "hint"]),
  }),
  z.strictObject({
    id: z.number().int().min(1),
    type: z.literal("delta"),
    delta: z.string(),
  }),
  z.strictObject({
    id: z.number().int().min(1),
    type: z.literal("visual"),
    visual: tutorVisualSchema,
  }),
  z.strictObject({
    id: z.number().int().min(1),
    type: z.literal("done"),
    message: tutorMessagePublicSchema,
  }),
  z.strictObject({
    id: z.number().int().min(1),
    type: z.literal("error"),
    error: z.strictObject({
      code: z.string().min(1),
      message: z.string().min(1),
      details: z.unknown().nullable(),
      requestId: uuidSchema,
    }),
  }),
]);

export const tutorMessageResponseSchema = dataResponseSchema(
  z.strictObject({
    userMessage: tutorMessagePublicSchema,
    assistantMessage: tutorMessagePublicSchema,
  }),
);

export const tutorSessionDetailResponseSchema = dataResponseSchema(
  z.strictObject({
    session: tutorSessionPublicSchema,
    messages: z.array(tutorMessagePublicSchema).max(100),
  }),
);

export const createTutorSessionResponseSchema = dataResponseSchema(tutorSessionPublicSchema);

