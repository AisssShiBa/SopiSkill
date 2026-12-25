import * as z from 'zod'
import {
  createTutorSessionRequestSchema,
  createTutorSessionResponseSchema,
  dataResponseSchema,
  errorResponseSchema,
  sendTutorMessageRequestSchema,
  tutorMessagePublicSchema,
  tutorSessionPublicSchema,
} from '@sopiskill/shared'
import { ApiError, request } from '../../shared/api/client'
import { getAccessToken } from '../../shared/auth/tokenStore'

const tutorPlotParamSchema = z.strictObject({
  name: z.string().trim().min(1).max(24),
  min: z.number().finite(),
  max: z.number().finite(),
  step: z.number().positive().optional(),
  defaultValue: z.number().finite(),
})

export const tutorVisualSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('plot'),
    title: z.string().trim().min(1).max(200),
    caption: z.string().trim().min(1).max(500).optional(),
    expression: z.string().trim().min(1).max(200),
    xRange: z.tuple([z.number().finite(), z.number().finite()]),
    params: z.array(tutorPlotParamSchema).max(5).optional(),
  }),
  z.strictObject({
    type: z.literal('code'),
    title: z.string().trim().min(1).max(200),
    language: z.string().trim().min(1).max(40),
    code: z.string().min(1).max(5000),
    caption: z.string().trim().min(1).max(500).optional(),
  }),
  z.strictObject({
    type: z.literal('diagram'),
    title: z.string().trim().min(1).max(200),
    content: z.string().trim().min(1).max(2000),
    caption: z.string().trim().min(1).max(500).optional(),
  }),
])

const wave3TutorMessageSchema = tutorMessagePublicSchema.extend({
  visualsJson: z.array(tutorVisualSchema).optional(),
})

const wave3TutorMessageResponseSchema = dataResponseSchema(
  z.strictObject({
    userMessage: wave3TutorMessageSchema,
    assistantMessage: wave3TutorMessageSchema,
  }),
)

const wave3TutorSessionDetailResponseSchema = dataResponseSchema(
  z.strictObject({
    session: tutorSessionPublicSchema,
    messages: z.array(wave3TutorMessageSchema).max(100),
  }),
)

export type TutorVisualDTO = z.infer<typeof tutorVisualSchema>
export type TutorSessionDTO = ReturnType<typeof tutorSessionPublicSchema.parse>
export type TutorMessageDTO = z.infer<typeof wave3TutorMessageSchema>
export type TutorSessionDetailDTO = ReturnType<typeof wave3TutorSessionDetailResponseSchema.parse>['data']
export type TutorMessageTurnDTO = ReturnType<typeof wave3TutorMessageResponseSchema.parse>['data']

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
    wave3TutorSessionDetailResponseSchema,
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
    wave3TutorMessageResponseSchema,
    {
      method: 'POST',
      auth: true,
      idempotencyKey,
      body: payload,
    },
  )
  return data
}

export async function stopTutorStream(sessionId: string): Promise<void> {
  await request(
    `/tutor-sessions/${encodeURIComponent(sessionId)}/stop`,
    { parse: () => undefined },
    { method: 'POST', auth: true },
  ).catch(() => {
    // Best-effort server stop; client abort already stopped reading.
  })
}

export type TutorStreamCallbacks = {
  onDelta: (chunk: string) => void
  onVisual?: (visual: TutorVisualDTO) => void
  onKind?: (kind: 'chat' | 'hint') => void
}

/**
 * Phân tích khung SSE (event + data) và hỗ trợ fallback sang REST TUTOR-03 khi endpoint /stream trả 404.
 */
export async function streamTutorMessage(
  sessionId: string,
  input: SendTutorMessageInput,
  idempotencyKey: string,
  callbacks: TutorStreamCallbacks,
  signal?: AbortSignal,
): Promise<TutorMessageTurnDTO> {
  const payload = sendTutorMessageRequestSchema.parse({
    content: input.content,
    ...(input.lessonId ? { lessonId: input.lessonId } : {}),
    ...(input.questionVersionId ? { questionVersionId: input.questionVersionId } : {}),
  })

  const headers = new Headers({
    'Content-Type': 'application/json',
    Accept: 'text/event-stream',
    'Idempotency-Key': idempotencyKey,
  })
  const token = getAccessToken()
  if (token) headers.set('Authorization', `Bearer ${token}`)

  const response = await fetch(
    `/api/v1/tutor-sessions/${encodeURIComponent(sessionId)}/messages/stream`,
    {
      method: 'POST',
      headers,
      credentials: 'include',
      body: JSON.stringify(payload),
      signal,
    },
  )

  // Fallback sạch sang TUTOR-03 REST nếu máy chủ chưa bật /messages/stream
  if (response.status === 404) {
    const turn = await sendTutorMessage(sessionId, input, idempotencyKey)
    callbacks.onKind?.(turn.assistantMessage.kind)
    callbacks.onDelta(turn.assistantMessage.content)
    for (const visual of turn.assistantMessage.visualsJson ?? []) {
      callbacks.onVisual?.(visual)
    }
    return turn
  }

  if (!response.ok) {
    try {
      const parsed = errorResponseSchema.parse(await response.json())
      throw new ApiError(
        response.status,
        parsed.error.code,
        parsed.error.requestId,
        parsed.error.message,
        parsed.error.details,
      )
    } catch (err) {
      if (err instanceof ApiError) throw err
      throw new ApiError(response.status, 'REQUEST_FAILED', '', 'Không thể mở luồng phản hồi từ Sopi.')
    }
  }

  const contentType = response.headers.get('content-type') ?? ''
  if (!contentType.includes('text/event-stream') || !response.body) {
    const json = await response.json()
    return wave3TutorMessageResponseSchema.parse(json).data
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let accumulated = ''
  let assistantKind: 'chat' | 'hint' = 'chat'
  const visuals: TutorVisualDTO[] = []
  let finalTurn: TutorMessageTurnDTO | null = null

  const processFrame = (rawFrame: string) => {
    const lines = rawFrame.split(/\r?\n/)
    let eventName = 'message'
    const dataLines: string[] = []
    for (const line of lines) {
      if (line.startsWith('event:')) {
        eventName = line.slice('event:'.length).trim()
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice('data:'.length).trim())
      }
    }
    const rawData = dataLines.join('\n')
    if (!rawData) return

    let parsedData: unknown = rawData
    try {
      parsedData = JSON.parse(rawData)
    } catch {
      // Keep plain string data.
    }

    if (eventName === 'meta' && parsedData && typeof parsedData === 'object' && 'kind' in parsedData) {
      const kind = (parsedData as { kind?: unknown }).kind
      if (kind === 'chat' || kind === 'hint') {
        assistantKind = kind
        callbacks.onKind?.(kind)
      }
    } else if (eventName === 'delta') {
      const text =
        typeof parsedData === 'string'
          ? parsedData
          : typeof (parsedData as { text?: unknown; delta?: unknown })?.text === 'string'
            ? (parsedData as { text: string }).text
            : typeof (parsedData as { delta?: unknown })?.delta === 'string'
              ? (parsedData as { delta: string }).delta
              : ''
      if (text) {
        accumulated += text
        callbacks.onDelta(text)
      }
    } else if (eventName === 'visual') {
      const parsedVisual = tutorVisualSchema.safeParse(parsedData)
      if (parsedVisual.success) {
        visuals.push(parsedVisual.data)
        callbacks.onVisual?.(parsedVisual.data)
      }
    } else if (eventName === 'done') {
      const wrapped = wave3TutorMessageResponseSchema.safeParse({ data: parsedData })
      if (wrapped.success) {
        finalTurn = wrapped.data.data
      }
    } else if (eventName === 'error') {
      const msg =
        typeof (parsedData as { message?: unknown })?.message === 'string'
          ? (parsedData as { message: string }).message
          : 'Luồng phản hồi từ Sopi gặp sự cố.'
      throw new ApiError(502, 'LLM_PROVIDER_ERROR', '', msg)
    }
  }

  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const parts = buffer.split(/\r?\n\r?\n/)
    buffer = parts.pop() ?? ''
    for (const part of parts) {
      if (part.trim()) processFrame(part)
    }
  }
  if (buffer.trim()) processFrame(buffer)

  if (finalTurn) return finalTurn

  const now = new Date().toISOString()
  return {
    userMessage: {
      role: 'user',
      kind: 'chat',
      content: payload.content,
      createdAt: now,
    },
    assistantMessage: {
      role: 'assistant',
      kind: assistantKind,
      content: accumulated.trim() || 'Đã dừng phản hồi.',
      createdAt: now,
      ...(visuals.length > 0 ? { visualsJson: visuals } : {}),
    },
  }
}

export function formatTutorError(error: unknown): string {
  if (error instanceof DOMException && error.name === 'AbortError') {
    return 'Đã dừng phản hồi của Sopi.'
  }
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
