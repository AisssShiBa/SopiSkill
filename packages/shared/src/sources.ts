import * as z from "zod";
import { dataResponseSchema, paginatedResponseSchema, utcTimestampSchema, uuidSchema } from "./common.js";

export const sourceTypeSchema = z.enum(["pdf", "docx", "epub", "md", "txt"]);
export const sourceStatusSchema = z.enum(["uploaded", "ingesting", "ready", "failed"]);

export const sourceBriefSectionSchema = z.strictObject({
  anchor: z.string().trim().min(1).max(200),
  title: z.string().trim().min(1).max(300),
  pageStart: z.number().int().min(1).nullable().optional(),
  pageEnd: z.number().int().min(1).nullable().optional(),
});

export const sourceBriefSchema = z.strictObject({
  summary: z.string().trim().min(1),
  sections: z.array(sourceBriefSectionSchema),
});

export const sourceItemSchema = z.strictObject({
  id: uuidSchema,
  title: z.string().trim().min(1).max(300),
  sourceType: sourceTypeSchema,
  status: sourceStatusSchema,
  byteSize: z.number().int().min(0).max(26_214_400).optional(),
  isPublic: z.boolean().optional(),
  briefJson: sourceBriefSchema.nullable().optional(),
  createdAt: utcTimestampSchema,
});

export const sourceUploadRequestSchema = z.strictObject({
  title: z.string().trim().min(1).max(300),
  sourceType: sourceTypeSchema,
  byteSize: z.number().int().min(1).max(26_214_400),
  contentType: z.string().trim().min(1).optional(),
});

export const sourceUploadResponseSchema = dataResponseSchema(z.strictObject({
  sourceId: uuidSchema,
  uploadUrl: z.string().url(),
  objectKey: z.string().min(1).max(512).optional(),
  headers: z.record(z.string(), z.string()).optional(),
}));

export const sourceIngestResponseSchema = dataResponseSchema(z.strictObject({
  sourceId: uuidSchema,
  status: z.enum(["ingesting", "ready"]),
  jobId: uuidSchema.optional(),
}));

export const sourceListResponseSchema = paginatedResponseSchema(sourceItemSchema);
export const sourceDetailResponseSchema = dataResponseSchema(sourceItemSchema);

export const learnerMemoryNoteSchema = z.strictObject({
  id: uuidSchema,
  courseId: uuidSchema.nullable().optional(),
  layer: z.enum(["profile", "course_pattern"]),
  origin: z.enum(["system_inferred", "user_edited"]),
  content: z.string().trim().min(1).max(280),
  confidence: z.number().min(0).max(1),
  enabled: z.boolean(),
  userLocked: z.boolean(),
  createdAt: utcTimestampSchema,
  updatedAt: utcTimestampSchema,
});

export const patchLearnerMemoryRequestSchema = z.strictObject({
  enabled: z.boolean().optional(),
  userLocked: z.boolean().optional(),
  content: z.string().trim().min(1).max(280).optional(),
}).refine(
  (value) => value.enabled !== undefined || value.userLocked !== undefined || value.content !== undefined,
  { message: "PATCH requires at least one field" },
);
