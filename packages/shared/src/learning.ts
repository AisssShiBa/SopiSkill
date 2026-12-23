import * as z from "zod";
import { dataResponseSchema, paginationMetaSchema, utcTimestampSchema, uuidSchema } from "./common.js";
import { masteryStatusSchema } from "./quiz.js";

export const learnerSkillItemSchema = z.strictObject({
  skillId: uuidSchema,
  skillKey: z.string().min(1),
  name: z.string().min(1),
  status: masteryStatusSchema,
  updatedAt: utcTimestampSchema,
});

export const learnerStateSchema = z.strictObject({
  courseId: uuidSchema,
  modelType: z.enum(["rule_based", "bayesian_fsrs6"]),
  modelVersion: z.string().min(1),
  skills: z.array(learnerSkillItemSchema),
});
export const learnerStateResponseSchema = dataResponseSchema(learnerStateSchema);

export const policyActionSchema = z.enum([
  "review_skill", "practice_skill", "next_lesson",
  "mini_pretest", "continue_learning",
]);

export const policyDecisionSchema = z.strictObject({
  id: uuidSchema,
  courseId: uuidSchema,
  action: policyActionSchema,
  targetSkillId: uuidSchema.nullable(),
  reasonCode: z.string().min(1),
  message: z.string(),
  policyVersion: z.string().min(1),
  createdAt: utcTimestampSchema,
});

/** GET /next-action trả data: null nếu chưa có quyết định. */
export const nextActionResponseSchema = dataResponseSchema(policyDecisionSchema.nullable());

export const weekActivitySchema = z.strictObject({
  date: z.string().min(1),
  dayOfWeek: z.number().int().min(1).max(7),
  xpEarned: z.number().int().min(0),
  isToday: z.boolean(),
});

export const milestoneItemSchema = z.strictObject({
  id: z.string().min(1),
  title: z.string().min(1),
  earned: z.boolean(),
});

export const meStatsSchema = z.strictObject({
  streakDays: z.number().int().min(0),
  totalXp: z.number().int().min(0),
  accuracyPercent: z.number().int().min(0).max(100),
  totalAttempts: z.number().int().min(0).optional(),
  milestonesEarned: z.number().int().min(0),
  milestonesTotal: z.number().int().min(0),
  weekActivity: z.array(weekActivitySchema).max(7),
  milestones: z.array(milestoneItemSchema),
});
export const meStatsResponseSchema = dataResponseSchema(meStatsSchema);

const internalActionUrlSchema = z.string().max(500).refine(
  (value) =>
    value.startsWith("/") &&
    !value.toLowerCase().startsWith("//") &&
    !/^javascript:/i.test(value),
  { message: "actionUrl phải là đường dẫn nội bộ bắt đầu bằng /" },
);

export const notificationItemSchema = z.strictObject({
  id: uuidSchema,
  kind: z.enum(["review_due", "course_ready", "milestone"]),
  title: z.string().min(1).max(200),
  body: z.string(),
  actionUrl: internalActionUrlSchema.nullable(),
  readAt: utcTimestampSchema.nullable(),
  createdAt: utcTimestampSchema,
});
export const notificationListResponseSchema = z.strictObject({
  data: z.array(notificationItemSchema),
  meta: paginationMetaSchema,
});

// Shared KHÔNG tính trạng thái mastery hoặc ra quyết định học tập.
export type LearnerSkillItemDTO = z.infer<typeof learnerSkillItemSchema>;
export type LearnerStateDTO = z.infer<typeof learnerStateSchema>;
export type PolicyAction = z.infer<typeof policyActionSchema>;
export type PolicyDecisionDTO = z.infer<typeof policyDecisionSchema>;
export type MeStatsDTO = z.infer<typeof meStatsSchema>;
export type NotificationItemDTO = z.infer<typeof notificationItemSchema>;
