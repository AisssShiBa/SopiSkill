import * as z from 'zod'
import {
  courseDetailResponseSchema, courseListResponseSchema,
  createCourseResponseSchema, lessonBlocksSchema, lessonDetailSchema, lessonListResponseSchema,
  generationAcceptedResponseSchema, generationJobResponseSchema, courseApprovalResponseSchema,
  interviewAnswerResponseSchema, interviewStartResponseSchema,
  dataResponseSchema,
  type CreateCourseRequest, type GenerationRequest, type InterviewAnswerRequest,
} from '@sopiskill/shared'
import { request } from '../../shared/api/client'
import {
  cacheLesson,
  getCachedLesson,
  getOfflineDriver,
  isLikelyNetworkError,
} from '../../shared/offline/offlineDb'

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

const wave3FigureSchema = z.strictObject({
  sourceId: z.string().min(1),
  figureId: z.string().min(1),
  caption: z.string().trim().min(1).max(500),
})

const wave3CitationSchema = z.strictObject({
  sourceTitle: z.string().trim().min(1).max(300),
  pageNumber: z.number().int().min(1).nullable().optional(),
  quote: z.string().trim().min(1).max(2000),
  verified: z.boolean().optional(),
})

const wave1LessonBlocksSchema = lessonBlocksSchema.extend({
  codeExamples: z.array(wave1CodeExampleSchema).max(10).optional(),
  plots: z.array(wave1PlotSchema).max(6).optional(),
  figures: z.array(wave3FigureSchema).max(12).optional(),
  citations: z.array(wave3CitationSchema).max(20).optional(),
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
  const driver = getOfflineDriver()
  try {
    const { data } = await request('/lessons/' + encodeURIComponent(lessonId), wave1LessonDetailResponseSchema, { auth: true })
    if (driver === getOfflineDriver()) await cacheLesson(data)
    return data
  } catch (error) {
    if (driver === getOfflineDriver() && isLikelyNetworkError(error)) {
      const cached = await getCachedLesson<z.infer<typeof wave1LessonDetailResponseSchema>['data']>(lessonId)
      if (cached) {
        return cached.data
      }
    }
    throw error
  }
}

export type Wave3GenerationInput = GenerationRequest & {
  sourceId?: string
  selectedSectionAnchors?: string[]
}

export async function startGeneration(courseId: string, body: Wave3GenerationInput, idempotencyKey: string) {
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

export async function deleteCourse(courseId: string) {
  await request(`/courses/${encodeURIComponent(courseId)}`, { parse: () => null }, {
    auth: true, method: 'DELETE',
  })
}

export async function retryGeneration(courseId: string) {
  const { data } = await request(`/courses/${encodeURIComponent(courseId)}/retry`, generationAcceptedResponseSchema, {
    auth: true, method: 'POST',
  })
  return data
}

export async function startCourseInterview(courseId: string, language?: 'vi' | 'en') {
  const { data } = await request(
    `/courses/${encodeURIComponent(courseId)}/interview/start`,
    interviewStartResponseSchema,
    { auth: true, method: 'POST', body: language ? { language } : {} },
  )
  return data.questions
}

export async function submitCourseInterviewAnswers(courseId: string, body: InterviewAnswerRequest) {
  const { data } = await request(
    `/courses/${encodeURIComponent(courseId)}/interview/answer`,
    interviewAnswerResponseSchema,
    { auth: true, method: 'POST', body },
  )
  return data
}
