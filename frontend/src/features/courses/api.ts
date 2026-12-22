import * as z from 'zod'
import {
  courseDetailResponseSchema, courseListResponseSchema,
  createCourseResponseSchema, lessonBlocksSchema, lessonDetailSchema, lessonListResponseSchema,
  generationAcceptedResponseSchema, generationJobResponseSchema, courseApprovalResponseSchema,
  dataResponseSchema,
  type CreateCourseRequest, type GenerationRequest,
} from '@sopiskill/shared'
import { request } from '../../shared/api/client'

const wave1CodeExampleSchema = z.strictObject({
  title: z.string().trim().min(1).max(200),
  language: z.string().trim().min(1).max(40),
  code: z.string().min(1).max(10_000),
  caption: z.string().trim().min(1).max(500).optional(),
})

const wave1PlotParamSchema = z.strictObject({
  name: z.string().trim().min(1).max(24),
  min: z.number().finite(),
  max: z.number().finite(),
  step: z.number().positive().optional(),
  defaultValue: z.number().finite(),
})

const wave1PlotSchema = z.strictObject({
  title: z.string().trim().min(1).max(200),
  caption: z.string().trim().min(1).max(500).optional(),
  expression: z.string().trim().min(1).max(200),
  xRange: z.tuple([z.number().finite(), z.number().finite()]),
  params: z.array(wave1PlotParamSchema).max(5).optional(),
})

const wave1LessonBlocksSchema = lessonBlocksSchema.extend({
  codeExamples: z.array(wave1CodeExampleSchema).max(10).optional(),
  plots: z.array(wave1PlotSchema).max(6).optional(),
})

const wave1LessonDetailResponseSchema = dataResponseSchema(
  lessonDetailSchema.extend({
    blocks: wave1LessonBlocksSchema.nullable().optional(),
  }),
)

export function listCourses(page: number) {
  return request(`/courses?page=${page}&limit=20`, courseListResponseSchema, { auth: true })
}

export async function createDraft(input: CreateCourseRequest) {
  const { data } = await request('/courses', createCourseResponseSchema, {
    auth: true, body: input,
  })
  return data
}

export async function listLessons(courseId: string) {
  const { data } = await request(`/courses/${encodeURIComponent(courseId)}/lessons`, lessonListResponseSchema, { auth: true })
  return data.sort((a, b) => a.position - b.position)
}

export async function loadCourse(courseId: string) {
  const path = '/courses/' + encodeURIComponent(courseId)
  const [{ data: course }, lessons] = await Promise.all([
    request(path, courseDetailResponseSchema, { auth: true }), listLessons(courseId),
  ])
  return { course, lessons }
}

export async function loadLesson(lessonId: string) {
  const { data } = await request('/lessons/' + encodeURIComponent(lessonId), wave1LessonDetailResponseSchema, { auth: true })
  return data
}

export async function startGeneration(courseId: string, body: GenerationRequest, idempotencyKey: string) {
  const { data } = await request(`/courses/${encodeURIComponent(courseId)}/generations`, generationAcceptedResponseSchema, {
    auth: true, body, idempotencyKey,
  })
  return data
}

export async function getGenerationJob(jobId: string) {
  const { data } = await request('/jobs/' + encodeURIComponent(jobId), generationJobResponseSchema, { auth: true })
  return data
}

export async function approveCourse(courseId: string) {
  const { data } = await request(`/courses/${encodeURIComponent(courseId)}/approve`, courseApprovalResponseSchema, {
    auth: true, method: 'POST',
  })
  return data
}
