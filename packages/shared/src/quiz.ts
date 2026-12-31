import * as z from "zod";
import { dataResponseSchema, utcTimestampSchema, uuidSchema } from "./common.js";
import { skillPublicSchema } from "./knowledge.js";

export const questionTypeSchema = z.enum(["single_choice", "blank", "short", "match"]);

export const optionPublicSchema = z.strictObject({
  id: z.string().min(1), // Ổn định trong một QuestionVersion, không bắt buộc UUID.
  text: z.string().min(1),
});

const questionPublicBaseSchema = z.strictObject({
  id: uuidSchema, // Question.id (định danh logic)
  questionVersionId: uuidSchema,
  versionNumber: z.number().int().min(1),
  prompt: z.string().min(1),
});

export const blankPromptPayloadSchema = z.strictObject({
  template: z.string().min(1).refine((template) => template.includes("___")),
  blankCount: z.number().int().min(1).max(10),
});

export const shortPromptPayloadSchema = z.strictObject({
  maxLength: z.number().int().min(1).max(500),
});

export const matchPromptPayloadSchema = z.strictObject({
  left: z.array(z.strictObject({ id: z.string().min(1), text: z.string().min(1) })).min(2).max(10),
  right: z.array(z.strictObject({ id: z.string().min(1), text: z.string().min(1) })).min(2).max(10),
});

export const questionPublicSchema = z.discriminatedUnion("type", [
  questionPublicBaseSchema.extend({
    type: z.literal("single_choice"),
    options: z.array(optionPublicSchema).min(2).refine(
      (options) => new Set(options.map((option) => option.id)).size === options.length,
      { message: "Option IDs must be unique within one question version" },
    ),
  }),
  questionPublicBaseSchema.extend({
    type: z.literal("blank"),
    promptPayload: blankPromptPayloadSchema,
  }),
  questionPublicBaseSchema.extend({
    type: z.literal("short"),
    promptPayload: shortPromptPayloadSchema,
  }),
  questionPublicBaseSchema.extend({
    type: z.literal("match"),
    promptPayload: matchPromptPayloadSchema,
  }),
]);

const legacySubmitAttemptSchema = z.strictObject({
  questionVersionId: uuidSchema,
  selectedOptionId: z.string().min(1),
  durationMs: z.number().int().min(0).max(3_600_000).optional(),
  hintMode: z.enum(["immediate", "two_try"]).optional(),
});

export const submitAttemptRequestSchema = z.union([
  legacySubmitAttemptSchema,
  z.strictObject({
    questionVersionId: uuidSchema,
    durationMs: z.number().int().min(0).max(3_600_000).optional(),
    hintMode: z.enum(["immediate", "two_try"]).optional(),
    answer: z.discriminatedUnion("type", [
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
    ]),
  }),
]);

export const masteryStatusSchema = z.enum([
  "insufficient_data", "learning", "proficient", "needs_review",
]);

export const correctAnswerSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("blank"), answers: z.array(z.array(z.string().min(1))).min(1).max(10) }),
  z.strictObject({ type: z.literal("short"), text: z.string().min(1).max(500) }),
  z.strictObject({ type: z.literal("match"), pairs: z.array(z.strictObject({ leftId: z.string().min(1), rightId: z.string().min(1) })).min(2).max(10) }),
]);

export const submitAttemptResultSchema = z.strictObject({
  attemptId: uuidSchema,
  questionId: uuidSchema,
  questionVersionId: uuidSchema,
  isCorrect: z.boolean(),
  correctOptionId: z.string().min(1).nullable().optional(),
  explanation: z.string().nullable(),
  feedback: z.string(),
  skill: skillPublicSchema,
  masteryStatus: masteryStatusSchema,
  questionType: questionTypeSchema.optional(),
  correctAnswer: correctAnswerSchema.optional(),
  attemptNumber: z.number().int().min(1).optional(),
  solutionRevealed: z.boolean().optional(),
  misconceptionCode: z.string().nullable().optional(),
  keyPointChecks: z.array(z.strictObject({
    label: z.string().min(1),
    matched: z.boolean(),
  })).optional(),
  submittedAt: utcTimestampSchema,
}).superRefine((result, ctx) => {
  if (result.solutionRevealed === false) {
    if (result.correctOptionId !== undefined && result.correctOptionId !== null) {
      ctx.addIssue({
        code: "custom",
        message: "solutionRevealed=false must not expose correctOptionId",
        path: ["correctOptionId"],
      });
    }
    if (result.correctAnswer !== undefined) {
      ctx.addIssue({
        code: "custom",
        message: "solutionRevealed=false must not expose correctAnswer",
        path: ["correctAnswer"],
      });
    }
    if (result.explanation !== null) {
      ctx.addIssue({
        code: "custom",
        message: "solutionRevealed=false requires explanation to be null",
        path: ["explanation"],
      });
    }
  }

  if (
    result.solutionRevealed !== false &&
    result.questionType === "single_choice" &&
    typeof result.correctOptionId !== "string"
  ) {
    ctx.addIssue({
      code: "custom",
      message: "single_choice requires correctOptionId",
      path: ["correctOptionId"],
    });
  }
});
export const questionListResponseSchema = dataResponseSchema(z.array(questionPublicSchema));
export const submitAttemptResponseSchema = dataResponseSchema(submitAttemptResultSchema);

export const shortAnswerGradeSchema = z.strictObject({
  id: uuidSchema,
  attemptId: uuidSchema,
  grader: z.enum(["rule", "system1", "llm", "cascade"]),
  calibratedScore: z.number().min(0).max(1).nullable(),
  sensorConfidence: z.number().min(0).max(1).nullable(),
  contradictionProb: z.number().min(0).max(1).nullable(),
  misconceptionCode: z.string().min(1).max(64).nullable(),
  keyPointChecks: z.array(z.strictObject({
    label: z.string().min(1),
    matched: z.boolean(),
  })),
  escalatedToLlm: z.boolean(),
  createdAt: utcTimestampSchema,
});

// Không có answerKey, correctOptionId, isCorrect trong QuestionPublicDTO.
// Không có userId, hintsUsed, isCorrect trong SubmitAttemptRequest.
export type QuestionPublicDTO = z.infer<typeof questionPublicSchema>;
export type SubmitAttemptRequest = z.infer<typeof submitAttemptRequestSchema>;
export type SubmitAttemptResult = z.infer<typeof submitAttemptResultSchema>;
export type MasteryStatus = z.infer<typeof masteryStatusSchema>;

export const lessonResultsResponseSchema = dataResponseSchema(z.strictObject({
  lessonId: uuidSchema,
  courseId: uuidSchema,
  title: z.string().min(1),
  questions: z.array(z.strictObject({
    questionId: uuidSchema,
    questionVersionId: uuidSchema,
    prompt: z.string().min(1),
    latestAttempt: z.strictObject({
      isCorrect: z.boolean(),
      submittedAt: utcTimestampSchema,
    }).nullable(),
  })),
}));

export type LessonResultsDTO = z.infer<typeof lessonResultsResponseSchema>["data"];
