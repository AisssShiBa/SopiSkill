import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { CourseSummaryDTO, UserPublicDTO } from '@sopiskill/shared'
import Icon from '../handoff/Icon'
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

function Tutor({
  global,
  context,
  onNavigate,
}: {
  global: boolean
  context?: TutorContext
  onNavigate: () => void
}) {
  const needCoursePicker = global || !context?.courseId
  const [coursesRetry, setCoursesRetry] = useState(0)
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
  }, [needCoursePicker, context?.courseId, coursesRetry])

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
          <div className="card card-wrong preview-stack" role="alert">
            <p>{coursesState.error}</p>
            <div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setCoursesState({ loaded: false, items: [], error: null })
                  setCoursesRetry(value => value + 1)
                }}
              >
                Thử lại
              </button>
            </div>
          </div>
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
              <a className="btn btn-light btn-sm" href="/new" onClick={onNavigate}>Tạo khóa học mới</a>
            </div>
          </div>
        )
      )}

      {activeCourseId && (
        <>
          <div className="tutor-intro">
            <span className="tutor-avatar" aria-hidden="true">S</span>
            <p className="caption muted">
              Hỏi Sopi về phần đang học. Sopi gợi mở từng bước thay vì đưa thẳng đáp án.
            </p>
          </div>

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
            <div className="tutor-thread" aria-live="polite">
              {activeMessages.length === 0 && !streamingDraft ? (
                <div className="tutor-empty">
                  <span className="tutor-avatar" aria-hidden="true">S</span>
                  <p className="caption muted">
                    Chưa có tin nhắn nào trong phiên này. Chọn một gợi ý nhanh hoặc đặt câu hỏi bên dưới.
                  </p>
                </div>
              ) : (
                <>
                  {activeMessages.map((item, index) => (
                    item.role === 'user' ? (
                      <div key={`${item.createdAt}-${item.role}-${index}`} className="preview-bubble">
                        <p style={{ whiteSpace: 'pre-wrap', lineHeight: 1.55 }}>
                          <MathText text={item.content} />
                        </p>
                      </div>
                    ) : (
                      <div
                        key={`${item.createdAt}-${item.role}-${index}`}
                        className="tutor-msg-row"
                      >
                        <span className="tutor-avatar" aria-hidden="true">S</span>
                        <div className="tutor-msg-assistant preview-stack">
                          {item.kind === 'hint' && (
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
                      </div>
                    )
                  ))}
                  {streamingDraft && (
                    <>
                      <div className="preview-bubble">
                        <p>{streamingDraft.userText}</p>
                      </div>
                      <div className="tutor-msg-row" role="status">
                        <span className="tutor-avatar" aria-hidden="true">S</span>
                        <div className="tutor-msg-assistant preview-stack">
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

          <div className="tutor-chips-row" aria-label="Gợi ý câu hỏi nhanh">
            {dynamicSuggestions.map(prompt => (
              <button
                key={prompt}
                type="button"
                className="tutor-chip"
                disabled={!activeSession || sending}
                onClick={() => applyQuickPrompt(prompt)}
              >
                {prompt}
              </button>
            ))}
          </div>

          <form className="tutor-composer" onSubmit={event => { void handleSubmit(event) }}>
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
                className="btn btn-secondary btn-sm"
                onClick={() => { void handleStop() }}
              >
                Dừng
              </button>
            ) : (
              <button
                type="submit"
                className="btn btn-light btn-sm"
                disabled={!activeSession || !draft.trim()}
              >
                Gửi
              </button>
            )}
          </form>
          <p className="caption muted">
            <a className="link" href="/settings" onClick={onNavigate}>Quản lý trí nhớ học tập của Sopi</a>
          </p>
        </>
      )}
    </div>
  )
}

function NotificationInbox({ onNavigate }: { onNavigate: () => void }) {
  const [retryTick, setRetryTick] = useState(0)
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
  }, [retryTick])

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
    return (
      <div className="card card-wrong preview-stack" role="alert">
        <p>{state.error}</p>
        <div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              setState({ loaded: false, items: [], error: null })
              setRetryTick(value => value + 1)
            }}
          >
            Thử lại
          </button>
        </div>
      </div>
    )
  }

  function formatNotifTime(iso: string): string {
    try {
      return new Date(iso).toLocaleString('vi-VN', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
    } catch {
      return ''
    }
  }

  return (
    <section className="preview-stack">
      <div className="preview-row">
        <span className="pill">
          {unreadCount > 0 ? `${unreadCount} chưa đọc` : 'Đã đọc tất cả'}
        </span>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => { void handleReadAll() }}
          disabled={marking || unreadCount === 0}
        >
          <Icon name="check" size={15} />
          {marking ? 'Đang cập nhật…' : 'Đánh dấu tất cả đã đọc'}
        </button>
      </div>
      {actionError && <p className="card card-wrong" role="alert">{actionError}</p>}
      {state.items.length === 0 ? (
        <div className="notif-empty">
          <span className="notif-icon" aria-hidden="true"><Icon name="bell" size={22} /></span>
          <strong>Chưa có thông báo nào</strong>
          <p className="caption muted">
            Nhắc lịch ôn tập, tiến độ khóa học và cột mốc mới sẽ xuất hiện tại đây.
          </p>
        </div>
      ) : (
        <ul className="notif-list">
          {state.items.map(item => {
            const unread = !isNotificationRead(item)
            const timeLabel = formatNotifTime(item.createdAt)
            const iconName = item.kind?.includes('review')
              ? 'sparkle'
              : item.kind?.includes('milestone')
                ? 'trophy'
                : 'bell'
            const inner = (
              <>
                <span className={'notif-icon' + (unread ? ' is-unread' : '')} aria-hidden="true">
                  <Icon name={iconName} size={18} />
                </span>
                <div className="notif-body">
                  <div className="notif-title-row">
                    <strong className="notif-title">{item.title}</strong>
                    {unread && <span className="notif-dot" aria-label="Chưa đọc" />}
                  </div>
                  <p className="notif-copy">{item.body}</p>
                  {timeLabel && <span className="caption muted">{timeLabel}</span>}
                </div>
                {item.actionUrl && (
                  <span className="notif-arrow" aria-hidden="true">
                    <Icon name="arrowRight" size={16} />
                  </span>
                )}
              </>
            )
            return (
              <li key={item.id}>
                {item.actionUrl ? (
                  <a
                    className={'notif-item' + (unread ? ' is-unread' : '')}
                    href={item.actionUrl}
                    onClick={onNavigate}
                  >
                    {inner}
                  </a>
                ) : (
                  <article className={'notif-item' + (unread ? ' is-unread' : '')}>
                    {inner}
                  </article>
                )}
              </li>
            )
          })}
        </ul>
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
              <div>
                <a className="link" href={'/lesson/' + demo.lesson.id} onClick={close}>
                  {term.lessonTitle} →
                </a>
              </div>
            </li>
          ))}
        </ul>
      )}
      {(overlay === 'tutor' || overlay === 'globalTutor') && (
        <Tutor global={overlay === 'globalTutor'} context={tutorContext} onNavigate={close} />
      )}
      {overlay === 'notifications' && <NotificationInbox onNavigate={close} />}
      {overlay === 'avatar' && (
        <div className="avatar-picker preview-stack">
          <div className="avatar-preview-wrap">
            <span className="profile-avatar" aria-hidden="true">{avatar}</span>
            <p className="caption muted">Chọn biểu tượng hiển thị trên hồ sơ và thanh bên</p>
          </div>
          <div className="avatar-grid" role="group" aria-label="Chọn biểu tượng đại diện">
            {['★', '☺', '✦', '✿', '♥'].map(symbol => (
              <button
                className={'avatar-choice' + (symbol === avatar ? ' is-selected' : '')}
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
            type="button"
            className="btn btn-light btn-block"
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
