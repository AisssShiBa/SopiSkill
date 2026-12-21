import * as z from "zod";
import { dataResponseSchema, utcTimestampSchema, uuidSchema } from "./common.js";

export const createTutorSessionRequestSchema = z.strictObject({
  lessonId: uuidSchema.optional(),
});

export const tutorMessagePublicSchema = z.strictObject({
  role: z.enum(["user", "assistant"]),
  kind: z.enum(["chat", "hint"]),
  content: z.string().trim().min(1).max(2000),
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

