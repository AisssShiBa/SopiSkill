import {
  courseSkillGraphResponseSchema,
  knowledgeMapResponseSchema,
  learnerStateResponseSchema,
  nextActionResponseSchema,
  questionListResponseSchema,
  reviewDueResponseSchema,
  reviewSubmitRequestSchema,
  reviewSubmitResponseSchema,
  submitAttemptRequestSchema,
  submitAttemptResponseSchema,
  type CourseSkillGraphDTO,
  type KnowledgeMapDTO,
  type LearnerStateDTO,
  type LessonSummaryDTO,
  type PaginationMeta,
  type PolicyDecisionDTO,
  type QuestionPublicDTO,
  type ReviewCardDTO,
  type ReviewSubmitRequest,
  type SubmitAttemptRequest,
  type SubmitAttemptResult,
} from '@sopiskill/shared'
import { listCourses, listLessons } from '../courses/api'
import { ApiError, request } from '../../shared/api/client'
import {
  cacheLessonQuestions,
  getCachedLessonQuestions,
  isLikelyNetworkError,
} from '../../shared/offline/offlineDb'
import { buildSkillDisplayList, findLessonForSkill } from './adaptiveDisplay'

export type ReviewSkillStatus = 'needs_review' | 'learning' | 'insufficient_data'

export type ReviewSkillItem = {
  courseId: string
  courseTitle: string
  skillId: string
  skillKey: string
  skillName: string
  status: ReviewSkillStatus
  updatedAt: string
  targetLessonId: string | null
  targetLessonTitle: string | null
  targetLessonPosition: number | null
  recommendedAction: PolicyDecisionDTO | null
}

export type ReviewOverview = {
  totalCourses: number
  totalSkills: number
  proficientCount: number
  items: ReviewSkillItem[]
}

export type CourseAdaptiveOverview = {
  skillGraph: CourseSkillGraphDTO | null
  mappingNotice: string | null
  learnerState: LearnerStateDTO
  nextAction: PolicyDecisionDTO | null
}

/** Tạo khóa Idempotency-Key (UUID v4) cho một lượt nộp Quiz mới. */
export function generateIdempotencyKey(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID()
  }
  const bytes = new Uint8Array(16)
  globalThis.crypto.getRandomValues(bytes)
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export async function loadCourseSkillGraph(courseId: string): Promise<CourseSkillGraphDTO> {
  const { data } = await request(
    `/courses/${encodeURIComponent(courseId)}/skills`,
    courseSkillGraphResponseSchema,
    { auth: true },
  )
  return data
}

export async function loadLessonQuestions(lessonId: string): Promise<QuestionPublicDTO[]> {
  try {
    const { data } = await request(
      `/lessons/${encodeURIComponent(lessonId)}/questions`,
      questionListResponseSchema,
      { auth: true },
    )
    await cacheLessonQuestions(lessonId, data)
    return data
  } catch (error) {
    if (isLikelyNetworkError(error)) {
      const cached = await getCachedLessonQuestions<QuestionPublicDTO[]>(lessonId)
      if (cached) {
        return cached.data
      }
    }
    throw error
  }
}

export async function submitQuestionAttempt(
  questionId: string,
  input: SubmitAttemptRequest,
  idempotencyKey: string,
): Promise<SubmitAttemptResult> {
  const parsedBody = submitAttemptRequestSchema.parse(input)
  const { data } = await request(
    `/questions/${encodeURIComponent(questionId)}/attempts`,
    submitAttemptResponseSchema,
    {
      method: 'POST',
      auth: true,
      idempotencyKey,
      body: parsedBody,
    },
  )
  return data
}

export type ReviewSubmitResultDTO = ReturnType<typeof reviewSubmitResponseSchema.parse>['data']

export type DueReviewsPage = {
  data: ReviewCardDTO[]
  meta: PaginationMeta
}

export async function loadDueReviews(page = 1, limit = 20): Promise<DueReviewsPage> {
  return request(
    `/reviews/due?page=${page}&limit=${limit}`,
    reviewDueResponseSchema,
    { auth: true },
  )
}

export async function submitReviewCard(
  cardId: string,
  input: ReviewSubmitRequest,
  idempotencyKey: string,
): Promise<ReviewSubmitResultDTO> {
  const parsedBody = reviewSubmitRequestSchema.parse(input)
  const { data } = await request(
    `/reviews/${encodeURIComponent(cardId)}/submit`,
    reviewSubmitResponseSchema,
    {
      method: 'POST',
      auth: true,
      idempotencyKey,
      body: parsedBody,
    },
  )
  return data
}

export async function loadKnowledgeMap(courseId: string): Promise<KnowledgeMapDTO> {
  const { data } = await request(
    `/me/knowledge-map?courseId=${encodeURIComponent(courseId)}`,
    knowledgeMapResponseSchema,
    { auth: true },
  )
  return data
}

export type OpenMistakeEntry = {
  courseId: string
  courseTitle: string
  skillId: string
  skillKey: string
  skillName: string
  questionVersionId: string
  occurrenceCount: number
  lastWrongAt: string
  targetLessonId: string | null
  targetLessonTitle: string | null
  targetLessonPosition: number | null
}

export type CourseKnowledgeMapSummary = {
  courseId: string
  courseTitle: string
  knowledgeMap: KnowledgeMapDTO
  lessons: LessonSummaryDTO[]
}

export type KnowledgeMapOverview = {
  courses: CourseKnowledgeMapSummary[]
  openMistakes: OpenMistakeEntry[]
}

export async function loadKnowledgeMapOverview(): Promise<KnowledgeMapOverview> {
  const { data: courses } = await listCourses(1)
  const eligible = courses.filter(
    course => course.status !== 'generating' && course.status !== 'failed' && course.status !== 'archived',
  )

  const settledList = await Promise.allSettled(
    eligible.map(async course => {
      const [knowledgeMap, lessons] = await Promise.all([
        loadKnowledgeMap(course.id),
        listLessons(course.id),
      ])
      return { course, knowledgeMap, lessons }
    }),
  )

  const mappedCourses: CourseKnowledgeMapSummary[] = []
  const openMistakes: OpenMistakeEntry[] = []

  for (const settled of settledList) {
    if (settled.status !== 'fulfilled') continue
    const { course, knowledgeMap, lessons } = settled.value
    mappedCourses.push({
      courseId: course.id,
      courseTitle: course.title,
      knowledgeMap,
      lessons,
    })

    const skillNodes = knowledgeMap.skills.map(skill => ({
      skillId: skill.skillId,
      skillKey: skill.skillKey,
      name: skill.name,
      status: skill.masteryStatus,
      prerequisites: [],
    }))
    const resumeLesson = course.resumeLessonId
      ? lessons.find(lesson => lesson.id === course.resumeLessonId) ?? null
      : null

    for (const skill of knowledgeMap.skills) {
      if (skill.openMistakes.length === 0) continue
      const matchedNode = skillNodes.find(node => node.skillId === skill.skillId) ?? null
      const targetLesson =
        findLessonForSkill(matchedNode, skillNodes, lessons) ??
        resumeLesson ??
        lessons[0] ??
        null

      for (const mistake of skill.openMistakes) {
        openMistakes.push({
          courseId: course.id,
          courseTitle: course.title,
          skillId: skill.skillId,
          skillKey: skill.skillKey,
          skillName: skill.name,
          questionVersionId: mistake.questionVersionId,
          occurrenceCount: mistake.occurrenceCount,
          lastWrongAt: mistake.lastWrongAt,
          targetLessonId: targetLesson?.id ?? null,
          targetLessonTitle: targetLesson?.title ?? null,
          targetLessonPosition: targetLesson?.position ?? null,
        })
      }
    }
  }

  openMistakes.sort((a, b) => b.lastWrongAt.localeCompare(a.lastWrongAt))
  return { courses: mappedCourses, openMistakes }
}

export async function loadLearnerState(courseId: string): Promise<LearnerStateDTO> {
  const { data } = await request(
    `/courses/${encodeURIComponent(courseId)}/learner-state`,
    learnerStateResponseSchema,
    { auth: true },
  )
  return data
}

export async function loadNextAction(courseId: string): Promise<PolicyDecisionDTO | null> {
  const { data } = await request(
    `/courses/${encodeURIComponent(courseId)}/next-action`,
    nextActionResponseSchema,
    { auth: true },
  )
  return data
}

export async function loadCourseAdaptiveOverview(courseId: string): Promise<CourseAdaptiveOverview> {
  const [graphResult, learnerState, nextAction] = await Promise.all([
    loadCourseSkillGraph(courseId)
      .then(skillGraph => ({ skillGraph, mappingNotice: null as string | null }))
      .catch((error: unknown) => {
        if (error instanceof ApiError && error.status === 409) {
          return { skillGraph: null, mappingNotice: error.message }
        }
        throw error
      }),
    loadLearnerState(courseId),
    loadNextAction(courseId),
  ])

  return {
    skillGraph: graphResult.skillGraph,
    mappingNotice: graphResult.mappingNotice,
    learnerState,
    nextAction,
  }
}

const REVIEW_STATUS_ORDER: Record<ReviewSkillStatus, number> = {
  needs_review: 0,
  learning: 1,
  insufficient_data: 2,
}

export async function loadReviewOverview(): Promise<ReviewOverview> {
  const { data: courses } = await listCourses(1)
  const eligibleCourses = courses.filter(
    course => course.status !== 'generating' && course.status !== 'failed' && course.status !== 'archived',
  )

  const courseResults = await Promise.allSettled(
    eligibleCourses.map(async course => {
      const [learnerState, nextAction, lessons] = await Promise.all([
        loadLearnerState(course.id),
        loadNextAction(course.id),
        listLessons(course.id),
      ])
      return { course, learnerState, nextAction, lessons }
    }),
  )

  let totalSkills = 0
  let proficientCount = 0
  const items: ReviewSkillItem[] = []

  for (const settled of courseResults) {
    if (settled.status !== 'fulfilled') continue
    const { course, learnerState, nextAction, lessons } = settled.value
    const skillNodes = buildSkillDisplayList(null, learnerState)
    const resumeLesson = course.resumeLessonId
      ? lessons.find(lesson => lesson.id === course.resumeLessonId) ?? null
      : null

    for (const skill of learnerState.skills) {
      totalSkills += 1
      if (skill.status === 'proficient') {
        proficientCount += 1
        continue
      }

      const matchedNode = skillNodes.find(node => node.skillId === skill.skillId) ?? null
      const targetLesson =
        findLessonForSkill(matchedNode, skillNodes, lessons) ??
        resumeLesson ??
        lessons[0] ??
        null

      items.push({
        courseId: course.id,
        courseTitle: course.title,
        skillId: skill.skillId,
        skillKey: skill.skillKey,
        skillName: skill.name,
        status: skill.status,
        updatedAt: skill.updatedAt,
        targetLessonId: targetLesson?.id ?? null,
        targetLessonTitle: targetLesson?.title ?? null,
        targetLessonPosition: targetLesson?.position ?? null,
        recommendedAction: nextAction?.targetSkillId === skill.skillId ? nextAction : null,
      })
    }
  }

  items.sort((a, b) => {
    const statusDiff = REVIEW_STATUS_ORDER[a.status] - REVIEW_STATUS_ORDER[b.status]
    if (statusDiff !== 0) return statusDiff
    const aRec = a.recommendedAction ? 0 : 1
    const bRec = b.recommendedAction ? 0 : 1
    if (aRec !== bRec) return aRec - bRec
    return a.courseTitle.localeCompare(b.courseTitle, 'vi') || a.skillKey.localeCompare(b.skillKey)
  })

  return {
    totalCourses: courses.length,
    totalSkills,
    proficientCount,
    items,
  }
}

