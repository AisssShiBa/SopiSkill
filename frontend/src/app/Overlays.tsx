import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { CourseSummaryDTO, UserPublicDTO } from '@sopiskill/shared'
import demo from '../handoff/demo.json'
import { listCourses } from '../features/courses/api'
import { generateIdempotencyKey } from '../features/learning/api'
import type { TutorContext } from '../features/learning/CourseLesson'
import {
  isNotificationRead,
  loadNotifications,
  markAllNotificationsRead,
  type NotificationItemDTO,
} from '../features/profile/api'
import {
  createOrResumeTutorSession,
  formatTutorError,
  loadTutorSession,
  stopTutorStream,
  streamTutorMessage,
  type TutorMessageDTO,
  type TutorSessionDTO,
  type TutorVisualDTO,
} from '../features/tutor/api'
import { ApiError } from '../shared/api/client'
import { DiagramVisualSvg } from '../shared/ui/DiagramVisualSvg'
import { FunctionPlotSvg } from '../shared/ui/FunctionPlotSvg'
import { Dialog } from '../shared/ui/primitives'
import { MathText } from '../shared/ui/MathText'
import type { Overlay } from './AppFrame'
import { readPreviewAvatar, writePreviewAvatar } from '../shared/demo/previewProfile'

const titles: Record<Overlay, string> = {
  tutor: 'Hỏi Sopi',
  globalTutor: 'Hỏi Sopi',
  glossary: 'Từ vựng',
  notifications: 'Thông báo',
  avatar: 'Đổi ảnh đại diện',
}

function buildDynamicSuggestions({
  hasLesson,
  hasQuestion,
  courseTitle,
  messages,
}: {
  hasLesson: boolean
  hasQuestion: boolean
  courseTitle?: string
  messages: TutorMessageDTO[]
}): string[] {
  const lastAssistant = [...messages].reverse().find(m => m.role === 'assistant')

  if (lastAssistant) {
    if (lastAssistant.kind === 'hint') {
      return [
        'Cho mình thêm 1 gợi ý nhỏ hơn nữa',
        'Kiểm tra lại hướng suy luận của mình',
        'Vẽ sơ đồ minh họa mối liên hệ ở đây',
      ]
    }
    if (lastAssistant.visualsJson && lastAssistant.visualsJson.length > 0) {
      return [
        'Giải thích từng bước dựa trên hình/đồ thị vừa vẽ',
        'Đặt cho mình 1 câu hỏi kiểm tra nhanh',
        'Cho thêm 1 ví dụ thực tế tương tự',
      ]
    }
    return [
      'Vẽ sơ đồ hoặc đồ thị minh họa phần này',
      'Cho mình 1 ví dụ ngắn dễ hiểu hơn',
      'Đặt 1 câu hỏi nhỏ để mình tự kiểm tra',
    ]
  }

  if (hasQuestion) {
    return [
      'Gợi ý hướng làm câu hỏi này mà chưa lộ đáp án',
      'Điểm dễ nhầm nhất của câu này là gì?',
      'Cho mình ví dụ tương tự đơn giản hơn',
    ]
  }

  if (hasLesson) {
    return [
      'Gợi ý bước đầu cho phần đang học',
      'Giải thích khái niệm chính trong 30 giây',
      'Vẽ sơ đồ tóm tắt luồng kiến thức bài này',
    ]
  }

  if (courseTitle) {
    return [
      `Tóm tắt trọng tâm cần nắm của «${courseTitle.slice(0, 42)}»`,
      'Giải thích khái niệm chính trong 30 giây',
      'Gợi ý kỹ năng nên ôn trước',
    ]
  }

  return [
    'Gợi ý bước đầu cho phần đang học',
    'Giải thích khái niệm chính trong 30 giây',
    'Vẽ sơ đồ tóm tắt khái niệm cốt lõi',
  ]
}

type CoursesState = {
  loaded: boolean
  items: CourseSummaryDTO[]
  error: string | null
}

type SessionState = {
  requestKey: string
  session: TutorSessionDTO | null
  messages: TutorMessageDTO[]
  error: string | null
}

function TutorVisualItem({ visual }: { visual: TutorVisualDTO }) {
  if (visual.type === 'plot') {
    return <FunctionPlotSvg plot={visual} />
  }
  if (visual.type === 'code') {
    return (
      <div className="preview-stack">
        <div className="preview-chips">
          <strong>{visual.title}</strong>
          <span className="pill">{visual.language}</span>
        </div>
        <pre className="code-block"><code>{visual.code}</code></pre>
        {visual.caption && <p className="caption muted">{visual.caption}</p>}
      </div>
    )
  }
  return <DiagramVisualSvg visual={visual} />
}

function Tutor({ global, context }: { global: boolean; context?: TutorContext }) {
  const needCoursePicker = global || !context?.courseId
  const [coursesState, setCoursesState] = useState<CoursesState>({
    loaded: !needCoursePicker,
    items: [],
    error: null,
  })
  const [selectedCourseId, setSelectedCourseId] = useState(context?.courseId ?? '')
  const [sessionRetry, setSessionRetry] = useState(0)
  const [sessionState, setSessionState] = useState<SessionState>({
    requestKey: '',
    session: null,
    messages: [],
    error: null,
  })

  const [draft, setDraft] = useState('')
  const [idempotencyKey, setIdempotencyKey] = useState(() => generateIdempotencyKey())
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState<string | null>(null)
  const [streamingDraft, setStreamingDraft] = useState<{
    userText: string
    assistantText: string
    kind: 'chat' | 'hint'
    visuals: TutorVisualDTO[]
  } | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    if (!needCoursePicker) return
    let cancelled = false
    listCourses(1)
      .then(({ data }) => {
        if (cancelled) return
        setCoursesState({ loaded: true, items: data, error: null })
        setSelectedCourseId(prev => {
          if (prev && data.some(item => item.id === prev)) return prev
          if (context?.courseId && data.some(item => item.id === context.courseId)) {
            return context.courseId
          }
          return data[0]?.id ?? ''
        })
      })
      .catch(error => {
        if (!cancelled) {
          setCoursesState({ loaded: true, items: [], error: formatTutorError(error) })
        }
      })
    return () => {
      cancelled = true
    }
  }, [needCoursePicker, context?.courseId])

  const activeCourseId = selectedCourseId || context?.courseId || ''
  const activeLessonId =
    context?.lessonId && activeCourseId === context.courseId ? context.lessonId : undefined
  const activeQuestionVersionId =
    context?.questionVersionId && activeCourseId === context.courseId
      ? context.questionVersionId
      : undefined
  const requestKey = activeCourseId
    ? `${activeCourseId}:${activeLessonId ?? ''}:${sessionRetry}`
    : ''

  useEffect(() => {
    if (!activeCourseId || !requestKey) return
    let cancelled = false

    createOrResumeTutorSession(activeCourseId, activeLessonId)
      .then(async activeSession => {
        if (cancelled) return
        const detail = await loadTutorSession(activeSession.id)
        if (cancelled) return
        setSessionState({
          requestKey,
          session: detail.session,
          messages: detail.messages,
          error: null,
        })
      })
      .catch(error => {
        if (!cancelled) {
          setSessionState({
            requestKey,
            session: null,
            messages: [],
            error: formatTutorError(error),
          })
        }
      })

    return () => {
      cancelled = true
    }
  }, [activeCourseId, activeLessonId, requestKey])

  const coursesLoading = needCoursePicker && !coursesState.loaded
  const sessionLoading = Boolean(requestKey) && sessionState.requestKey !== requestKey
  const activeSession = sessionState.requestKey === requestKey ? sessionState.session : null
  const activeMessages = sessionState.requestKey === requestKey ? sessionState.messages : []
  const sessionError = sessionState.requestKey === requestKey ? sessionState.error : null
  const selectedCourseTitle = coursesState.items.find(item => item.id === activeCourseId)?.title
  const dynamicSuggestions = buildDynamicSuggestions({
    hasLesson: Boolean(activeLessonId),
    hasQuestion: Boolean(activeQuestionVersionId),
    courseTitle: selectedCourseTitle,
    messages: activeMessages,
  })

  function handleDraftChange(nextValue: string) {
    setDraft(nextValue)
    if (sendError) {
      setSendError(null)
      setIdempotencyKey(generateIdempotencyKey())
    }
  }

  function applyQuickPrompt(prompt: string) {
    setDraft(prompt)
    setSendError(null)
    setIdempotencyKey(generateIdempotencyKey())
  }

  async function handleStop() {
    abortRef.current?.abort()
    abortRef.current = null
    if (activeSession) {
      await stopTutorStream(activeSession.id)
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmed = draft.trim()
    if (!trimmed || !activeSession || sending) return

    const controller = new AbortController()
    abortRef.current = controller
    setSending(true)
    setSendError(null)
    setStreamingDraft({
      userText: trimmed,
      assistantText: '',
      kind: 'chat',
      visuals: [],
    })

    try {
      const turn = await streamTutorMessage(
        activeSession.id,
        {
          content: trimmed,
          lessonId: activeLessonId,
          questionVersionId: activeQuestionVersionId,
        },
        idempotencyKey,
        {
          onKind: kind => {
            setStreamingDraft(prev => (prev ? { ...prev, kind } : prev))
          },
          onDelta: chunk => {
            setStreamingDraft(prev =>
              prev ? { ...prev, assistantText: prev.assistantText + chunk } : prev,
            )
          },
          onVisual: visual => {
            setStreamingDraft(prev =>
              prev ? { ...prev, visuals: [...prev.visuals, visual] } : prev,
            )
          },
        },
        controller.signal,
      )
      const isPendingSync = turn.assistantMessage.content === 'Đã dừng phản hồi.';
      const displayAssistant = isPendingSync
        ? { ...turn.assistantMessage, content: 'Đang suy nghĩ...' }
        : turn.assistantMessage;
      setSessionState(prev =>
        prev.requestKey === requestKey
          ? { ...prev, messages: [...prev.messages, turn.userMessage, displayAssistant] }
          : prev,
      )
      if (isPendingSync && sessionState.session?.id) {
        const sid = sessionState.session.id
        window.setTimeout(() => {
          void loadTutorSession(sid).then(detail => {
            setSessionState(prev =>
              prev.requestKey === requestKey ? { ...prev, messages: detail.messages } : prev,
            )
          }).catch(() => undefined)
        }, 1500)
      }
      setStreamingDraft(null)
      setDraft('')
      setIdempotencyKey(generateIdempotencyKey())
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        const now = new Date().toISOString()
        setSessionState(prev => {
          if (prev.requestKey !== requestKey) return prev
          const partial = streamingDraft?.assistantText.trim()
          return {
            ...prev,
            messages: [
              ...prev.messages,
              { role: 'user', kind: 'chat', content: trimmed, createdAt: now },
              {
                role: 'assistant',
                kind: streamingDraft?.kind ?? 'chat',
                content: partial ? `${partial} (đã dừng)` : 'Đã dừng phản hồi.',
                createdAt: now,
              },
            ],
          }
        })
        setStreamingDraft(null)
        setDraft('')
        setIdempotencyKey(generateIdempotencyKey())
        // Đồng bộ lại từ DB để hiện câu trả lời đầy đủ nếu server đã lưu xong
        if (sessionState.session?.id) {
          void loadTutorSession(sessionState.session.id).then(detail => {
            setSessionState(prev =>
              prev.requestKey === requestKey ? { ...prev, messages: detail.messages } : prev,
            )
          }).catch(() => undefined)
        }
      } else {
        setStreamingDraft(null)
        setSendError(formatTutorError(error))
      }
    } finally {
      abortRef.current = null
      setSending(false)
    }
  }

  return (
    <div className="preview-tutor preview-stack">
      {needCoursePicker && (
        coursesLoading ? (
          <p className="muted" role="status">Đang tải danh sách khóa học…</p>
        ) : coursesState.error ? (
          <p className="card card-wrong" role="alert">{coursesState.error}</p>
        ) : coursesState.items.length > 0 ? (
          <label className="field">
            Khóa học
            <select
              className="input"
              value={activeCourseId}
              onChange={event => {
                setSelectedCourseId(event.target.value)
                setSendError(null)
                setIdempotencyKey(generateIdempotencyKey())
              }}
            >
              {coursesState.items.map(course => (
                <option key={course.id} value={course.id}>{course.title}</option>
              ))}
            </select>
          </label>
        ) : (
          <div className="card preview-stack">
            <p className="muted">Bạn chưa có khóa học nào để bắt đầu hỏi Sopi.</p>
            <div>
              <a className="btn btn-light btn-sm" href="/new">Tạo khóa học mới</a>
            </div>
          </div>
        )
      )}

      {activeCourseId && (
        <>
          <p className="muted">
            Hỏi Sopi về phần đang học. Sopi gợi mở từng bước thay vì đưa thẳng đáp án.
          </p>

          {sessionLoading && (
            <p className="muted" role="status">Đang mở phiên hội thoại với Sopi…</p>
          )}

          {sessionError && (
            <div className="card card-wrong preview-stack" role="alert">
              <p>{sessionError}</p>
              <div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setSessionRetry(value => value + 1)}
                >
                  Thử lại
                </button>
              </div>
            </div>
          )}

          {!sessionLoading && !sessionError && activeSession && (
            <div className="preview-stack" aria-live="polite">
              {activeMessages.length === 0 && !streamingDraft ? (
                <p className="caption muted">
                  Chưa có tin nhắn nào trong phiên này. Hãy đặt câu hỏi bên dưới để Sopi gợi mở.
                </p>
              ) : (
                <>
                  {activeMessages.map((item, index) => (
                    <div
                      key={`${item.createdAt}-${item.role}-${index}`}
                      className={item.role === 'user' ? 'preview-bubble' : 'card preview-stack'}
                    >
                      {item.role === 'assistant' && item.kind === 'hint' && (
                        <div><span className="pill">Gợi ý</span></div>
                      )}
                      <p style={{ whiteSpace: 'pre-wrap', lineHeight: 1.6 }}>
                        {item.content.split(/(\*\*[^*]+\*\*)/g).map((part, idx) =>
                          part.startsWith('**') && part.endsWith('**') ? (
                            <strong key={idx}><MathText text={part.slice(2, -2)} /></strong>
                          ) : (
                            <MathText key={idx} text={part} />
                          ),
                        )}
                      </p>
                      {item.visualsJson && item.visualsJson.length > 0 && (
                        <div className="preview-stack">
                          {item.visualsJson.map((visual, vIndex) => (
                            <TutorVisualItem key={`${visual.title}-${vIndex}`} visual={visual} />
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                  {streamingDraft && (
                    <>
                      <div className="preview-bubble">
                        <p>{streamingDraft.userText}</p>
                      </div>
                      <div className="card preview-stack" role="status">
                        {streamingDraft.kind === 'hint' && <div><span className="pill">Gợi ý</span></div>}
                        <p>
                          <MathText text={streamingDraft.assistantText || 'Sopi đang suy nghĩ…'} />
                        </p>
                        {streamingDraft.visuals.length > 0 && (
                          <div className="preview-stack">
                            {streamingDraft.visuals.map((visual, vIndex) => (
                              <TutorVisualItem key={`stream-v-${vIndex}`} visual={visual} />
                            ))}
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </>
              )}
            </div>
          )}

          {sendError && (
            <p className="card card-wrong" role="alert">{sendError}</p>
          )}

          <div className="preview-chips" aria-label="Gợi ý câu hỏi nhanh">
            {dynamicSuggestions.map(prompt => (
              <button
                key={prompt}
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={!activeSession || sending}
                onClick={() => applyQuickPrompt(prompt)}
              >
                {prompt}
              </button>
            ))}
          </div>

          <form className="preview-row" onSubmit={event => { void handleSubmit(event) }}>
            <input
              className="input"
              value={draft}
              maxLength={2000}
              disabled={!activeSession || sending}
              onChange={event => handleDraftChange(event.target.value)}
              placeholder="Hỏi Sopi về phần này…"
              aria-label="Tin nhắn"
            />
            {sending ? (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => { void handleStop() }}
              >
                Dừng
              </button>
            ) : (
              <button
                type="submit"
                className="btn btn-light"
                disabled={!activeSession || !draft.trim()}
              >
                Gửi
              </button>
            )}
          </form>
          <p className="caption muted">
            <a href="/settings">Quản lý trí nhớ học tập của Sopi (Learner Memory)</a>
          </p>
        </>
      )}
    </div>
  )
}

function NotificationInbox({ onNavigate }: { onNavigate: () => void }) {
  const [state, setState] = useState<{
    loaded: boolean
    items: NotificationItemDTO[]
    error: string | null
  }>({ loaded: false, items: [], error: null })
  const [marking, setMarking] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    loadNotifications(1)
      .then(inbox => {
        if (!cancelled) setState({ loaded: true, items: inbox.items, error: null })
      })
      .catch(error => {
        if (!cancelled) {
          setState({
            loaded: true,
            items: [],
            error: error instanceof ApiError ? error.message : 'Chưa tải được hộp thư thông báo.',
          })
        }
      })
    return () => { cancelled = true }
  }, [])

  const unreadCount = state.items.filter(item => !isNotificationRead(item)).length

  async function handleReadAll() {
    if (marking || unreadCount === 0) return
    setMarking(true)
    setActionError(null)
    try {
      await markAllNotificationsRead()
      const now = new Date().toISOString()
      setState(prev => ({
        ...prev,
        items: prev.items.map(item => ({ ...item, read: true, readAt: item.readAt ?? now })),
      }))
    } catch (error) {
      setActionError(error instanceof ApiError ? error.message : 'Chưa đánh dấu đã đọc được.')
    } finally {
      setMarking(false)
    }
  }

  if (!state.loaded) {
    return <p className="muted" role="status">Đang tải thông báo…</p>
  }

  if (state.error) {
    return <p className="card card-wrong" role="alert">{state.error}</p>
  }

  return (
    <section className="preview-stack">
      <button
        type="button"
        className="btn btn-secondary"
        onClick={() => { void handleReadAll() }}
        disabled={marking || unreadCount === 0}
      >
        {marking ? 'Đang cập nhật…' : unreadCount === 0 ? 'Đã đánh dấu tất cả' : 'Đánh dấu tất cả đã đọc'}
      </button>
      {actionError && <p className="card card-wrong" role="alert">{actionError}</p>}
      {state.items.length === 0 ? (
        <p className="card muted">Bạn chưa có thông báo nào.</p>
      ) : (
        state.items.map(item => {
          const unread = !isNotificationRead(item)
          const content = (
            <>
              <strong>{unread ? '• ' : ''}{item.title}</strong>
              <p className="muted">{item.body}</p>
            </>
          )
          return item.actionUrl ? (
            <a className="card preview-stack" key={item.id} href={item.actionUrl} onClick={onNavigate}>
              {content}
            </a>
          ) : (
            <article className="card preview-stack" key={item.id}>
              {content}
            </article>
          )
        })
      )}
    </section>
  )
}

export function Overlays({
  overlay,
  close,
  user,
  tutorContext,
}: {
  overlay: Overlay
  close: () => void
  user: UserPublicDTO
  tutorContext?: TutorContext
}) {
  const [avatar, setAvatar] = useState(() => readPreviewAvatar(user.id) || '★')
  return (
    <Dialog title={titles[overlay]} onClose={close} dock={overlay === 'tutor'}>
      {overlay === 'glossary' && (
        <ul className="preview-list">
          {demo.courseGlossary.items.map(term => (
            <li className="card preview-stack" key={term.id}>
              <h3>{term.term}</h3>
              <p>{term.definition}</p>
              <p className="caption muted">{term.example}</p>
              <a href={'/lesson/' + demo.lesson.id}>{term.lessonTitle}</a>
            </li>
          ))}
        </ul>
      )}
      {(overlay === 'tutor' || overlay === 'globalTutor') && (
        <Tutor global={overlay === 'globalTutor'} context={tutorContext} />
      )}
      {overlay === 'notifications' && <NotificationInbox onNavigate={close} />}
      {overlay === 'avatar' && (
        <div className="preview-stack">
          <div className="preview-chips">
            {['★', '☺', '✦', '✿', '♥'].map(symbol => (
              <button
                className={'btn ' + (symbol === avatar ? 'btn-light' : 'btn-secondary')}
                type="button"
                key={symbol}
                aria-pressed={symbol === avatar}
                onClick={() => setAvatar(symbol)}
              >
                {symbol}
              </button>
            ))}
          </div>
          <button
            className="btn btn-light"
            onClick={() => {
              writePreviewAvatar(user.id, avatar)
              close()
            }}
          >
            Lưu ảnh đại diện
          </button>
        </div>
      )}
    </Dialog>
  )
}
