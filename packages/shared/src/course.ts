import * as z from "zod";
import {
  dataResponseSchema,
  paginatedResponseSchema,
  utcTimestampSchema,
  uuidSchema,
} from "./common.js";
import { reelStatusSchema } from "./reel.js";

export const courseStatusSchema = z.enum([
  "draft", "awaiting_approval", "generating", "ready", "failed", "archived",
]);

/** COURSE-01: ownerId, status và id KHÔNG được client gửi. */
export const createCourseRequestSchema = z.strictObject({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().min(1).max(2000).optional(),
  sourceId: uuidSchema.optional(),
  selectedSectionAnchors: z.array(z.string().trim().min(1).max(200)).max(100).optional(),
}).superRefine((value, ctx) => {
  if (value.selectedSectionAnchors !== undefined && value.sourceId === undefined) {
    ctx.addIssue({ code: "custom", message: "sourceId is required when selectedSectionAnchors is provided", path: ["sourceId"] });
  }
});

export const courseCreatedSchema = z.strictObject({
  id: uuidSchema,
  title: z.string().min(1),
  description: z.string().nullable(),
  status: z.literal("draft"),
  createdAt: utcTimestampSchema,
});
export const createCourseResponseSchema = dataResponseSchema(courseCreatedSchema);

export const lessonBlocksSchema = z.strictObject({
  sections: z.array(z.strictObject({
    heading: z.string().trim().min(1).max(200),
    body: z.string().trim().min(1).max(5000),
  })).min(1).max(20),
  takeaway: z.string().trim().min(1).max(2000),
  terms: z.array(z.strictObject({
    term: z.string().trim().min(1).max(200),
    definition: z.string().trim().min(1).max(2000),
  })).max(100),
  codeExamples: z.array(z.strictObject({
    title: z.string().trim().min(1).max(200),
    language: z.string().trim().min(1).max(50),
    code: z.string().max(10_000),
    caption: z.string().trim().min(1).max(2000).optional(),
  })).max(10).optional(),
  plots: z.array(z.strictObject({
    title: z.string().trim().min(1).max(200),
    caption: z.string().trim().min(1).max(2000).optional(),
    expression: z.string().trim().min(1).max(200).refine(
      (expression) =>
        /^[A-Za-z0-9 +\-*\/^().,_]+$/.test(expression) &&
        !/(?:eval|Function|constructor|prototype|__proto__|import|=>|;|\[|\]|\{|\}|`|'|")/i.test(expression),
      { message: "Biểu thức chứa ký tự hoặc từ khóa không được phép" },
    ),
    xRange: z.tuple([z.number().finite(), z.number().finite()]),
    params: z.array(z.strictObject({
      name: z.string().trim().min(1).max(24),
      min: z.number().finite(),
      max: z.number().finite(),
      step: z.number().finite().positive().optional(),
      defaultValue: z.number().finite(),
    })).max(5).optional(),
  }).superRefine((plot, ctx) => {
    if (plot.xRange[0] >= plot.xRange[1]) {
      ctx.addIssue({ code: "custom", message: "xRange requires min < max", path: ["xRange"] });
    }
    const names = new Set<string>();
    for (const [index, param] of (plot.params ?? []).entries()) {
      if (param.min > param.max) {
        ctx.addIssue({ code: "custom", message: "param min must not exceed max", path: ["params", index, "min"] });
      }
      if (param.defaultValue < param.min || param.defaultValue > param.max) {
        ctx.addIssue({ code: "custom", message: "defaultValue must be within range", path: ["params", index, "defaultValue"] });
      }
      if (names.has(param.name)) {
        ctx.addIssue({ code: "custom", message: "param names must be unique", path: ["params", index, "name"] });
      }
      names.add(param.name);
    }
  })).max(6).optional(),
  figures: z.array(z.strictObject({
    sourceId: uuidSchema,
    figureId: z.string().trim().min(1).max(128),
    caption: z.string().trim().min(1).max(500),
  })).max(20).optional(),
  citations: z.array(z.strictObject({
    sourceTitle: z.string().trim().min(1).max(300),
    pageNumber: z.number().int().min(1).nullable().optional(),
    quote: z.string().trim().min(1).max(500),
    verified: z.boolean().optional(),
  })).max(20).optional(),
});

export const progressSchema = z.strictObject({
  completed: z.number().int().min(0),
  total: z.number().int().min(0),
  percent: z.number().int().min(0).max(100),
});

export const courseSummarySchema = z.strictObject({
  id: uuidSchema,
  title: z.string().min(1),
  status: courseStatusSchema,
  createdAt: utcTimestampSchema,
  progress: progressSchema.optional(),
  resumeLessonId: uuidSchema.nullable().optional(),
});
export const courseListResponseSchema = paginatedResponseSchema(courseSummarySchema);

export const courseDetailSchema = courseSummarySchema.extend({
  description: z.string().nullable(),
  lessonCount: z.number().int().min(0),
  updatedAt: utcTimestampSchema,
});
export const courseDetailResponseSchema = dataResponseSchema(courseDetailSchema);

export const lessonSummarySchema = z.strictObject({
  id: uuidSchema,
  courseId: uuidSchema,
  title: z.string().min(1),
  position: z.number().int().min(1),
  reelStatus: reelStatusSchema.optional(),
  reelVersion: z.number().int().min(0).optional(),
});
export const lessonDetailSchema = lessonSummarySchema.extend({
  content: z.string(),
  blocks: lessonBlocksSchema.nullable().optional(),
});
export const lessonListResponseSchema = dataResponseSchema(z.array(lessonSummarySchema));
export const lessonDetailResponseSchema = dataResponseSchema(lessonDetailSchema);

export type CourseStatus = z.infer<typeof courseStatusSchema>;
export type CreateCourseRequest = z.infer<typeof createCourseRequestSchema>;
export type CourseSummaryDTO = z.infer<typeof courseSummarySchema>;
export type CourseDetailDTO = z.infer<typeof courseDetailSchema>;
export type LessonSummaryDTO = z.infer<typeof lessonSummarySchema>;
export type LessonDetailDTO = z.infer<typeof lessonDetailSchema>;
