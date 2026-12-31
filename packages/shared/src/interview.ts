import * as z from "zod";
import { dataResponseSchema, uuidSchema } from "./common.js";

export const interviewQuestionKindSchema = z.enum(["single", "multi", "freeform"]);

export const interviewQuestionSchema = z.strictObject({
  id: uuidSchema,
  prompt: z.string().trim().min(1).max(500),
  kind: interviewQuestionKindSchema.optional(),
  choices: z.array(z.string().trim().min(1).max(200)).min(2).max(6).optional(),
});

export const interviewStartResponseSchema = dataResponseSchema(z.strictObject({
  questions: z.array(interviewQuestionSchema).min(3).max(5),
}));

export const interviewAnswerRequestSchema = z.strictObject({
  answers: z.array(z.strictObject({
    questionId: uuidSchema,
    text: z.string().trim().min(1).max(500),
  })).max(5),
  skip: z.boolean().optional(),
}).superRefine((request, ctx) => {
  if (request.skip !== true && request.answers.length === 0) {
    ctx.addIssue({
      code: "custom",
      message: "answers must contain at least one item unless skip=true",
      path: ["answers"],
    });
  }
});

export const interviewAnswerResponseSchema = dataResponseSchema(z.strictObject({
  status: z.enum(["completed", "skipped"]),
}));

export type InterviewStartResponse = z.infer<typeof interviewStartResponseSchema>;
export type InterviewAnswerRequest = z.infer<typeof interviewAnswerRequestSchema>;
export type InterviewAnswerResponse = z.infer<typeof interviewAnswerResponseSchema>;
