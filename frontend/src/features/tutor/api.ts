import {
  createTutorSessionRequestSchema,
  createTutorSessionResponseSchema,
  sendTutorMessageRequestSchema,
  tutorMessagePublicSchema,
  tutorMessageResponseSchema,
  tutorSessionDetailResponseSchema,
  tutorSessionPublicSchema,
} from '@sopiskill/shared'
import { ApiError, request } from '../../shared/api/client'

export type TutorSessionDTO = ReturnType<typeof tutorSessionPublicSchema.parse>
export type TutorMessageDTO = ReturnType<typeof tutorMessagePublicSchema.parse>
export type TutorSessionDetailDTO = ReturnType<typeof tutorSessionDetailResponseSchema.parse>['data']
export type TutorMessageTurnDTO = ReturnType<typeof tutorMessageResponseSchema.parse>['data']

export type SendTutorMessageInput = {
  content: string
  lessonId?: string
  questionVersionId?: string
}

export async function createOrResumeTutorSession(
  courseId: string,
  lessonId?: string,
): Promise<TutorSessionDTO> {
  const body = createTutorSessionRequestSchema.parse(lessonId ? { lessonId } : {})
  const { data } = await request(
    `/courses/${encodeURIComponent(courseId)}/tutor-sessions`,
    createTutorSessionResponseSchema,
    {
      method: 'POST',
      auth: true,
      body,
    },
  )
  return data
}

export async function loadTutorSession(sessionId: string): Promise<TutorSessionDetailDTO> {
  const { data } = await request(
    `/tutor-sessions/${encodeURIComponent(sessionId)}`,
    tutorSessionDetailResponseSchema,
    {
      method: 'GET',
      auth: true,
    },
  )
  return data
}

export async function sendTutorMessage(
  sessionId: string,
  input: SendTutorMessageInput,
  idempotencyKey: string,
): Promise<TutorMessageTurnDTO> {
  const payload = sendTutorMessageRequestSchema.parse({
    content: input.content,
    ...(input.lessonId ? { lessonId: input.lessonId } : {}),
    ...(input.questionVersionId ? { questionVersionId: input.questionVersionId } : {}),
  })
  const { data } = await request(
    `/tutor-sessions/${encodeURIComponent(sessionId)}/messages`,
    tutorMessageResponseSchema,
    {
      method: 'POST',
      auth: true,
      idempotencyKey,
      body: payload,
    },
  )
  return data
}

export function formatTutorError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'IDEMPOTENCY_CONFLICT') {
      return 'Câu hỏi đã thay đổi so với lần gửi trước. Vui lòng bấm Gửi lại để tạo lượt mới.'
    }
    if (error.code === 'COURSE_NOT_FOUND' || error.code === 'TUTOR_SESSION_NOT_FOUND') {
      return 'Không tìm thấy khóa học hoặc phiên hỏi đáp Sopi. Vui lòng chọn lại khóa học.'
    }
    if (error.code === 'LLM_PROVIDER_ERROR' || error.status >= 500) {
      return 'Sopi đang bận xử lý. Bạn có thể bấm Gửi lại để thử tiếp mà không bị gửi trùng.'
    }
    if (error.status === 404) {
      return 'Tính năng Hỏi Sopi chưa sẵn sàng trên máy chủ hiện tại. Vui lòng thử lại sau.'
    }
    if (error.code === 'INVALID_INPUT') {
      return error.message || 'Nội dung câu hỏi chưa hợp lệ (tối đa 2000 ký tự).'
    }
    return error.message
  }
  return 'Không thể kết nối với Sopi. Vui lòng kiểm tra mạng và thử lại.'
}
