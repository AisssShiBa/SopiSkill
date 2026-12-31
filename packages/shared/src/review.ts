import * as z from "zod";

import { paginatedResponseSchema, utcTimestampSchema, uuidSchema } from "./common.js";
import { questionPublicSchema } from "./quiz.js";

export const reviewCardStateSchema = z.enum(["new", "learning", "review", "relearning"]);

export const openMistakeSchema = z.strictObject({
  questionVersionId: uuidSchema,
  occurrenceCount: z.number().int().min(1),
  lastWrongAt: utcTimestampSchema,
});

export const knowledgeMapSkillSchema = z.strictObject({
  skillId: uuidSchema,
  skillKey: z.string().min(1),
  name: z.string().min(1),
  courseId: uuidSchema,
  description: z.string().nullable(),
  prerequisiteSkillIds: z.array(uuidSchema),
  quizQuestions: z.array(z.strictObject({ lessonId: uuidSchema, questionVersionId: uuidSchema })),
  pHat: z.number().min(0).max(1),
  retrievability: z.number().min(0).max(1),
  masteryStatus: z.enum(["insufficient_data", "learning", "proficient", "needs_review"]),
  lastReviewAt: utcTimestampSchema.nullable(),
  nextDueAt: utcTimestampSchema.nullable(),
  openMistakes: z.array(openMistakeSchema),
});

export const knowledgeMapSchema = z.strictObject({
  courseId: uuidSchema,
  modelType: z.enum(["rule_based", "bayesian_fsrs6"]),
  modelVersion: z.string().min(1),
  skills: z.array(knowledgeMapSkillSchema),
});
export const knowledgeMapResponseSchema = z.strictObject({
  data: knowledgeMapSchema,
});

export const reviewCardSchema = z.strictObject({
  cardId: uuidSchema,
  skillId: uuidSchema,
  skillName: z.string().min(1),
  state: reviewCardStateSchema,
  dueAt: utcTimestampSchema,
  stability: z.number(),
  difficulty: z.number(),
  question: questionPublicSchema,
});
export const reviewDueResponseSchema = paginatedResponseSchema(reviewCardSchema);

export const reviewAnswerSchema = z.union([
  z.strictObject({
    selectedOptionId: z.string().min(1),
  }),
  z.strictObject({
    type: z.literal("blank"),
    values: z.array(z.string().min(1).max(500)).min(1).max(10),
  }),
  z.strictObject({
    type: z.literal("short"),
    text: z.string().trim().min(1).max(500),
  }),
  z.strictObject({
    type: z.literal("match"),
    pairs: z.array(z.strictObject({
      leftId: z.string().min(1),
      rightId: z.string().min(1),
    })).min(2).max(10),
  }),
]);

export const reviewSubmitRequestSchema = z.strictObject({
  answer: reviewAnswerSchema,
  durationMs: z.number().int().min(0).max(3_600_000).optional(),
  hintMode: z.enum(["immediate", "two_try"]).optional(),
});

export const reviewSubmitResponseSchema = z.strictObject({
  data: z.strictObject({
    correct: z.boolean(),
    rating: z.enum(["again", "hard", "good", "easy"]),
    nextDueAt: utcTimestampSchema,
    stability: z.number(),
    difficulty: z.number(),
    scheduledDays: z.number().int().min(0),
    mistakeResolved: z.boolean(),
  }),
});

export type KnowledgeMapDTO = z.infer<typeof knowledgeMapSchema>;
export type ReviewCardDTO = z.infer<typeof reviewCardSchema>;
export type ReviewSubmitRequest = z.infer<typeof reviewSubmitRequestSchema>;
