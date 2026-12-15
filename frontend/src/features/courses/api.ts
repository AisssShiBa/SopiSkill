import {
  courseDetailResponseSchema, courseListResponseSchema,
  createCourseResponseSchema, lessonDetailResponseSchema, lessonListResponseSchema,
  type CreateCourseRequest,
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
