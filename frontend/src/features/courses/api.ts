import {
  courseDetailResponseSchema, courseListResponseSchema,
  createCourseResponseSchema, lessonDetailResponseSchema, lessonListResponseSchema,
  generationAcceptedResponseSchema, generationJobResponseSchema, courseApprovalResponseSchema,
  type CreateCourseRequest, type GenerationRequest,
} from '@sopiskill/shared'
import { request } from '../../shared/api/client'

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
  const { data } = await request('/lessons/' + encodeURIComponent(lessonId), lessonDetailResponseSchema, { auth: true })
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
