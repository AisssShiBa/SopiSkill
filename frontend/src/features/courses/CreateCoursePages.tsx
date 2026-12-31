import { useEffect, useRef, useState, type FormEvent } from 'react'
import * as z from 'zod'
import { type GenerationRequest } from '@sopiskill/shared'
import Icon from '../../handoff/Icon'
import demo from '../../handoff/demo.json'
import { ApiError, request } from '../../shared/api/client'
import { navigateTo } from '../../shared/navigation'
import { BackLink, DemoNote, Progress } from '../../shared/ui/primitives'
import { useAuth } from '../auth/auth-context'
import { readPreviewTopic, writePreviewTopic } from '../../shared/demo/previewProfile'
import {
  createDraft,
  loadCourse,
  startCourseInterview,
  submitCourseInterviewAnswers,
} from './api'
import {
  draftKey,
  interviewDraft,
  readDraft,
  submitGeneration,
  writeDraft,
  type InterviewQuestion,
} from './generationDraft'
import {
  clearSelectedSourceContext,
  readSelectedSourceContext,
  type SelectedSourceContext,
} from '../resources/api'

const sourceInterviewResponseSchema = z.object({
  data: z.object({
    questions: z.array(z.object({
      id: z.string(),
      prompt: z.string(),
      kind: z.enum(['single', 'multi', 'freeform']).optional(),
      choices: z.array(z.string()).optional(),
    })),
  }),
})

const TOPIC_SUGGESTIONS = [
  'Python cho người mới',
  'Kiến trúc Transformer',
  'Cấu trúc dữ liệu & Giải thuật',
  'Xác suất thống kê cơ bản',
  'SQL & Thiết kế cơ sở dữ liệu',
]

const YOUTUBE_URL_RE = /(?:https?:\/\/)?(?:www\.|m\.)?(?:youtube\.com|youtu\.be)\b/i

export function CreateCourse({ userId }: { userId: string }) {
  const [selectedSource, setSelectedSource] = useState<SelectedSourceContext | null>(() =>
    readSelectedSourceContext(userId),
  )
  const [topic, setTopic] = useState('')
  const [language, setLanguage] = useState<'vi' | 'en'>('vi')
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState('')

  async function handleStart(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (creating) return
    const cleanTopic = topic.trim()
    if (!cleanTopic) return
    if (YOUTUBE_URL_RE.test(cleanTopic)) {
      setError('Hiện chưa hỗ trợ tạo khóa trực tiếp từ liên kết YouTube. Hãy nhập chủ đề hoặc tải tệp tài liệu.')
      return
    }
    setCreating(true)
    setError('')
    try {
      clearSelectedSourceContext(userId)
      const draft = await createDraft({ title: cleanTopic.slice(0, 200) })
      writeDraft(draftKey(userId, null, 'interview'), null)
      navigateTo(`/new/interview?courseId=${encodeURIComponent(draft.id)}&lang=${language}`)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Chưa khởi tạo được khóa học. Vui lòng thử lại.')
      setCreating(false)
    }
  }

  return (
    <section className="create-entry preview-stack">
      <BackLink href="/" label="Khóa học của bạn" />

      <header className="preview-stack" style={{ gap: 'var(--space-sm)' }}>
        <h1 className="display-xl">Bạn muốn học gì?</h1>
        <p className="lede">
          Nhập tên khóa học hoặc chủ đề bất kỳ. Sopi sẽ hỏi vài câu sát với đúng chủ đề đó rồi thiết kế lộ trình phù hợp với bạn.
        </p>
      </header>

      {selectedSource && (
        <div className="card card-accent preview-stack" role="status" style={{ gap: 'var(--space-md)' }}>
          <div className="source-card-head">
            <span className="source-type-badge" aria-hidden="true">
              <Icon name="file" size={18} />
            </span>
            <div className="preview-stack" style={{ gap: '2px', minWidth: 0, overflowWrap: 'anywhere' }}>
              <span className="eyebrow">Tài liệu nguồn đang chọn</span>
              <strong>{selectedSource.sourceTitle}</strong>
              <span className="caption muted">
                {selectedSource.selectedSectionAnchors.length > 0
                  ? `${selectedSource.selectedSectionAnchors.length} chương/mục đã chọn`
                  : 'Toàn bộ tài liệu'}
              </span>
            </div>
          </div>
          <div className="preview-chips">
            <a className="btn btn-light btn-sm" href="/new/interview">
              Phỏng vấn theo tài liệu
            </a>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                clearSelectedSourceContext(userId)
                setSelectedSource(null)
              }}
            >
              Bỏ chọn
            </button>
          </div>
        </div>
      )}

      <form className="card preview-stack" onSubmit={event => { void handleStart(event) }}>
        <label className="field">
          Chủ đề khóa học
          <input
            id="topic-input"
            className="input"
            type="text"
            maxLength={200}
            disabled={creating}
            placeholder="Ví dụ: Python cho người mới, Kiến trúc Transformer…"
            value={topic}
            onChange={event => {
              setTopic(event.target.value)
              if (error) setError('')
            }}
            required
          />
        </label>

        <div className="field" role="group" aria-label="Ngôn ngữ khóa học">
          <span>Ngôn ngữ khóa học</span>
          <div className="preview-chips">
            {([
              ['vi', 'Tiếng Việt'],
              ['en', 'English'],
            ] as const).map(([code, label]) => (
              <button
                key={code}
                type="button"
                disabled={creating}
                aria-pressed={language === code}
                className={'btn btn-sm ' + (language === code ? 'btn-light' : 'btn-secondary')}
                onClick={() => setLanguage(code)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {error && <p className="card card-wrong" role="alert">{error}</p>}

        <button
          type="submit"
          className="btn btn-light btn-lg btn-block"
          disabled={creating || !topic.trim()}
        >
          {creating ? 'Đang chuẩn bị câu hỏi phỏng vấn…' : 'Bắt đầu'}
        </button>
      </form>

      <div className="preview-stack" style={{ gap: 'var(--space-sm)' }}>
        <span className="eyebrow">Cần gợi ý?</span>
        <div className="preview-chips">
          {TOPIC_SUGGESTIONS.map(option => (
            <button
              key={option}
              type="button"
              className="tutor-chip"
              disabled={creating}
              onClick={() => {
                setTopic(option)
                setError('')
              }}
            >
              {option}
            </button>
          ))}
        </div>
      </div>

      <a className="create-mode-card" href="/sources">
        <span className="source-type-badge" aria-hidden="true">
          <Icon name="file" size={18} />
        </span>
        <div style={{ flex: 1 }}>
          <strong>Tạo khóa học từ tài liệu của bạn</strong>
          <p className="caption muted">
            Tải lên PDF, Word (.docx), EPUB, Markdown hoặc TXT và chọn đúng chương muốn học.
          </p>
        </div>
        <span className="notif-arrow" aria-hidden="true">
          <Icon name="arrowRight" size={18} />
        </span>
      </a>

      <p className="caption muted">
        Muốn bỏ qua phỏng vấn?{' '}
        <a className="link" href="/new/quick">Tạo nhanh bằng biểu mẫu</a>
        {' · '}
        <a className="link" href="/new/draft">Tạo bản nháp thủ công</a>
      </p>
    </section>
  )
}

function inferTargetLevel(answers: Record<string, string>, questions: InterviewQuestion[]): GenerationRequest['targetLevel'] {
  const joined = questions.map(q => answers[q.id] ?? '').join(' ').toLowerCase()
  if (/(nâng cao|đào sâu|tối ưu|advanced|hands-on experience|deeper mastery|production)/i.test(joined)) {
    return 'advanced'
  }
  if (/(trung cấp|đã biết.*cơ bản|hệ thống.*lại|intermediate|know basic|structured fundamentals)/i.test(joined)) {
    return 'intermediate'
  }
  return 'beginner'
}

function inferLessonCount(
  topic: string,
  answers: Record<string, string>,
  questions: InterviewQuestion[],
  isQuickSkip: boolean,
): number {
  const topicMatch = /\b(\d{1,2})\s*(bài|chương|lesson|lessons)\b/i.exec(topic)
  if (topicMatch) {
    const parsed = Number(topicMatch[1])
    if (parsed >= 1 && parsed <= 20) return parsed
  }
  if (isQuickSkip) return 3
  for (const q of questions) {
    const val = answers[q.id] ?? ''
    const match = /\b(\d{1,2})\s*(bài|lesson)/i.exec(val)
    if (match) {
      const parsed = Number(match[1])
      if (parsed >= 1 && parsed <= 20) return parsed
    }
  }
  return 5
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function Interview({ userId }: { userId: string }) {
  const searchParams = new URLSearchParams(window.location.search)
  const rawCourseId = searchParams.get('courseId')
  const courseId = rawCourseId && UUID_RE.test(rawCourseId) ? rawCourseId : null
  const language: 'vi' | 'en' = searchParams.get('lang') === 'en' ? 'en' : 'vi'

  const [selectedSource] = useState<SelectedSourceContext | null>(() =>
    courseId ? null : readSelectedSourceContext(userId),
  )

  const storageKey = courseId
    ? `sopiskill.generation.${userId}.interview.course.${courseId}`
    : draftKey(userId, selectedSource, 'interview')

  const [saved] = useState(() => readDraft(storageKey, interviewDraft))
  const [topic, setTopic] = useState(
    saved?.topic ?? (selectedSource ? `Học trọng tâm từ tài liệu: ${selectedSource.sourceTitle}` : ''),
  )
  const [step, setStep] = useState(saved?.step ?? 0)
  const [answers, setAnswers] = useState<Record<string, string>>(saved?.answers ?? {})
  const [otherActive, setOtherActive] = useState<Record<string, boolean>>({})
  const [otherText, setOtherText] = useState<Record<string, string>>({})
  const [questions, setQuestions] = useState<InterviewQuestion[]>(saved?.questions ?? [])
  const [loadingQuestions, setLoadingQuestions] = useState(
    Boolean((courseId || selectedSource) && !saved),
  )
  const [loadError, setLoadError] = useState('')
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!loadingQuestions && questions.length > 0) {
      writeDraft(storageKey, { topic, step: Math.min(step, questions.length - 1), answers, questions })
    }
  }, [storageKey, topic, step, answers, questions, loadingQuestions])

  const inFlightRef = useRef<{
    key: string
    promise: Promise<{ title?: string; questions: InterviewQuestion[] }>
  } | null>(null)
  useEffect(() => {
    if (saved && questions.length > 0) return
    if (!courseId && !selectedSource) return
    const key = `${courseId ?? ''}:${selectedSource?.sourceId ?? ''}:${loadAttempt}`

    if (inFlightRef.current?.key !== key) {
      const promise = courseId
        ? Promise.all([loadCourse(courseId), startCourseInterview(courseId, language)]).then(
            ([{ course }, serverQuestions]) => ({
              title: course.title,
              questions: serverQuestions.map(q => ({
                id: q.id,
                prompt: q.prompt,
                kind: q.choices && q.choices.length >= 2 ? (q.kind ?? 'single') : ('freeform' as const),
                choices: q.choices?.map(c => ({ value: c, label: c })),
              })),
            }),
          )
        : request(
            `/sources/${selectedSource!.sourceId}/interview-questions`,
            sourceInterviewResponseSchema,
            {
              method: 'POST',
              auth: true,
              csrf: true,
              body: { sectionAnchors: selectedSource!.selectedSectionAnchors },
            },
          ).then(res => ({
            questions: res.data.questions.map(q => ({
              id: q.id,
              prompt: q.prompt,
              kind: q.choices && q.choices.length >= 2 ? (q.kind ?? 'single') : ('freeform' as const),
              choices: q.choices?.map(c => ({ value: c, label: c })),
            })),
          }))
      inFlightRef.current = { key, promise }
    }

    let active = true
    inFlightRef.current.promise
      .then(result => {
        if (!active) return
        if (result.title) setTopic(result.title)
        setQuestions(result.questions)
        setStep(0)
      })
      .catch(err => {
        if (!active) return
        setLoadError(
          err instanceof ApiError
            ? err.message
            : 'Chưa tạo được câu hỏi phỏng vấn. Vui lòng thử lại.',
        )
      })
      .finally(() => {
        if (active) setLoadingQuestions(false)
      })

    return () => { active = false }
  }, [courseId, selectedSource, language, saved, questions.length, loadAttempt])

  if (!courseId && !selectedSource) {
    return (
      <section className="create-entry preview-stack">
        <BackLink href="/new" label="Tạo khóa học" />
        <div className="card preview-stack">
          <h1>Chọn chủ đề trước khi phỏng vấn</h1>
          <p className="muted">
            Hãy nhập tên khóa học hoặc chọn một tài liệu để Sopi tạo bộ câu hỏi phỏng vấn sát với nội dung bạn muốn học.
          </p>
          <div className="preview-chips">
            <a className="btn btn-light" href="/new">Nhập chủ đề khóa học</a>
            <a className="btn btn-secondary" href="/sources">Chọn từ tài liệu</a>
          </div>
        </div>
      </section>
    )
  }

  const safeStep = questions.length > 0 ? Math.min(step, questions.length - 1) : 0
  const question = questions[safeStep]

  function getSelectedChoices(q: InterviewQuestion): string[] {
    const raw = answers[q.id] ?? ''
    if (!raw || !q.choices?.length) return []
    const valid = new Set(q.choices.map(c => c.value))
    return raw.split(' · ').filter(part => valid.has(part))
  }

  function composeQuestionAnswer(q: InterviewQuestion, nextChoices: string[], useOther: boolean, custom: string): string {
    const cleanCustom = custom.trim()
    if (q.kind === 'multi') {
      const parts = [...nextChoices]
      if (useOther && cleanCustom) parts.push(cleanCustom)
      return parts.join(' · ')
    }
    if (useOther) return cleanCustom
    return nextChoices[0] ?? ''
  }

  function handleSelectChoice(q: InterviewQuestion, value: string) {
    const currentChoices = getSelectedChoices(q)
    if (q.kind === 'multi') {
      const nextChoices = currentChoices.includes(value)
        ? currentChoices.filter(item => item !== value)
        : [...currentChoices, value]
      const nextText = composeQuestionAnswer(q, nextChoices, Boolean(otherActive[q.id]), otherText[q.id] ?? '')
      setAnswers(prev => ({ ...prev, [q.id]: nextText }))
    } else {
      setOtherActive(prev => ({ ...prev, [q.id]: false }))
      setAnswers(prev => ({ ...prev, [q.id]: value }))
    }
  }

  function handleToggleOther(q: InterviewQuestion) {
    const nextUseOther = q.kind === 'multi' ? !otherActive[q.id] : true
    setOtherActive(prev => ({ ...prev, [q.id]: nextUseOther }))
    const currentChoices = q.kind === 'multi' ? getSelectedChoices(q) : []
    const nextText = composeQuestionAnswer(q, currentChoices, nextUseOther, otherText[q.id] ?? '')
    setAnswers(prev => ({ ...prev, [q.id]: nextText }))
  }

  function handleOtherInput(q: InterviewQuestion, value: string) {
    setOtherText(prev => ({ ...prev, [q.id]: value }))
    setOtherActive(prev => ({ ...prev, [q.id]: true }))
    const currentChoices = q.kind === 'multi' ? getSelectedChoices(q) : []
    const nextText = composeQuestionAnswer(q, currentChoices, true, value)
    setAnswers(prev => ({ ...prev, [q.id]: nextText }))
  }

  async function launchProposalGeneration(isQuickSkip: boolean) {
    if (submitting) return
    const cleanTopic = topic.trim() || 'Khóa học mới'
    setSubmitting(true)
    setError('')
    try {
      const answeredPairs = questions
        .map(q => ({ questionId: q.id, prompt: q.prompt, text: (answers[q.id] ?? '').trim() }))
        .filter(item => item.text.length > 0)

      if (courseId) {
        const validAnswers = answeredPairs
          .filter(item => UUID_RE.test(item.questionId))
          .slice(0, 5)
          .map(item => ({ questionId: item.questionId, text: item.text.slice(0, 500) }))
        await submitCourseInterviewAnswers(
          courseId,
          isQuickSkip || validAnswers.length === 0
            ? { answers: [], skip: true }
            : { answers: validAnswers },
        ).catch(() => undefined)
      }

      const targetLevel = isQuickSkip ? 'beginner' : inferTargetLevel(answers, questions)
      const lessonCount = inferLessonCount(cleanTopic, answers, questions, isQuickSkip)
      const details = isQuickSkip
        ? []
        : answeredPairs.map(item => `${item.prompt} -> ${item.text}`)
      const langNote = language === 'en' ? 'Language: English' : ''
      const learningGoal = [cleanTopic, langNote, ...details].filter(Boolean).join('\n').slice(0, 2000)

      const job = await submitGeneration(
        userId,
        selectedSource,
        { learningGoal, targetLevel, lessonCount },
        {
          title: cleanTopic.slice(0, 200),
          description: details.length > 0 ? details.join(' · ').slice(0, 2000) : undefined,
        },
        courseId ?? undefined,
      )
      writeDraft(storageKey, null)
      navigateTo('/new/generating/' + encodeURIComponent(job.jobId))
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Chưa thể tạo đề cương. Vui lòng thử lại.')
      setSubmitting(false)
    }
  }

  const currentAnswer = question ? (answers[question.id] ?? '').trim() : ''
  const isLastStep = questions.length > 0 && safeStep + 1 === questions.length
  const canProceed = Boolean(question && (question.kind === 'freeform' || currentAnswer.length > 0))
  const progressPct = questions.length > 0 ? Math.round(((safeStep + 1) / questions.length) * 100) : 15

  return (
    <section className="interview-shell preview-stack">
      <header className="interview-topbar">
        <BackLink href="/new" label="Đổi chủ đề" />
        <div className="interview-topbar-center">
          <h1>Phỏng vấn ngắn</h1>
          <span className="caption muted">
            {questions.length > 0 ? `Câu ${safeStep + 1}/${questions.length}` : 'Đang chuẩn bị'}
            {topic ? ` · ${topic}` : ''}
          </span>
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={submitting || loadingQuestions}
          onClick={() => { void launchProposalGeneration(true) }}
        >
          {submitting ? 'Đang tạo…' : 'Bỏ qua & tạo ngay'}
        </button>
      </header>

      <Progress value={progressPct} label="Tiến độ phỏng vấn" animated={loadingQuestions || submitting} />

      {selectedSource && (
        <div className="card card-tint preview-row" style={{ flexWrap: 'wrap' }}>
          <span className="caption muted" style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
            Tài liệu đính kèm: <strong>{selectedSource.sourceTitle}</strong>
            {' · '}
            {selectedSource.selectedSectionAnchors.length
              ? `${selectedSource.selectedSectionAnchors.length} mục đã chọn`
              : 'Toàn bộ tài liệu'}
          </span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              clearSelectedSourceContext(userId)
              navigateTo('/new')
            }}
          >
            Bỏ tài liệu
          </button>
        </div>
      )}

      {loadingQuestions && (
        <div className="card preview-stack" role="status">
          <div className="tutor-intro">
            <span className="tutor-avatar" aria-hidden="true">S</span>
            <div>
              <strong>Sopi đang soạn câu hỏi riêng cho khóa học của bạn…</strong>
              <p className="caption muted">
                {topic ? `Đang phân tích chủ đề «${topic}» để hỏi đúng trọng tâm.` : 'Vui lòng chờ trong giây lát.'}
              </p>
            </div>
          </div>
        </div>
      )}

      {loadError && (
        <div className="card card-wrong preview-stack" role="alert">
          <p>{loadError}</p>
          <div className="preview-chips">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                inFlightRef.current = null
                setLoadingQuestions(true)
                setLoadError('')
                setLoadAttempt(value => value + 1)
              }}
            >
              Thử lại
            </button>
            <a className="btn btn-secondary btn-sm" href="/new">Quay lại</a>
          </div>
        </div>
      )}

      {!loadingQuestions && !loadError && question && (
        <div className="interview-chat preview-stack">
          {questions.slice(0, safeStep).map((prevQ, idx) => (
            <div key={prevQ.id} className="interview-turn-past preview-stack">
              <div className="interview-q-bubble">
                <span className="caption muted">Câu {idx + 1}</span>
                <p>{prevQ.prompt}</p>
              </div>
              {answers[prevQ.id] && (
                <div className="interview-a-bubble">
                  <div className="interview-a-head">
                    <span>Bạn</span>
                    <button
                      type="button"
                      className="interview-edit-btn"
                      disabled={submitting}
                      onClick={() => setStep(idx)}
                    >
                      Sửa
                    </button>
                  </div>
                  <p>{answers[prevQ.id]}</p>
                </div>
              )}
            </div>
          ))}

          <div className="interview-q-bubble is-current">
            <span className="eyebrow">Câu {safeStep + 1} / {questions.length}</span>
            <h2>{question.prompt}</h2>
          </div>

          {question.choices && question.choices.length > 0 && question.kind !== 'freeform' ? (
            <div className="preview-stack" style={{ gap: 'var(--space-sm)' }}>
              <span className="caption muted">
                {question.kind === 'multi'
                  ? 'Chọn một hoặc nhiều phương án phù hợp:'
                  : 'Chọn một phương án phù hợp nhất:'}
              </span>
              <div className="preview-options">
                {question.choices.map((option, optIdx) => {
                  const selected = getSelectedChoices(question).includes(option.value)
                  return (
                    <button
                      type="button"
                      key={option.value}
                      disabled={submitting}
                      className={'quiz-option' + (selected ? ' selected' : '')}
                      aria-pressed={selected}
                      onClick={() => handleSelectChoice(question, option.value)}
                    >
                      <span className="option-letter" aria-hidden="true">
                        {selected ? '✓' : String.fromCharCode(65 + optIdx)}
                      </span>
                      <span>{option.label}</span>
                    </button>
                  )
                })}

                <button
                  type="button"
                  disabled={submitting}
                  className={'quiz-option interview-other-option' + (otherActive[question.id] ? ' selected' : '')}
                  aria-pressed={Boolean(otherActive[question.id])}
                  onClick={() => handleToggleOther(question)}
                >
                  <span className="option-letter" aria-hidden="true">
                    {otherActive[question.id] ? '✓' : '+'}
                  </span>
                  <span>Khác (tự nhập)</span>
                </button>
              </div>

              {otherActive[question.id] && (
                <label className="field">
                  Câu trả lời của bạn
                  <textarea
                    className="input"
                    rows={2}
                    maxLength={500}
                    disabled={submitting}
                    placeholder="Nhập câu trả lời cụ thể của bạn…"
                    value={otherText[question.id] ?? ''}
                    onChange={event => handleOtherInput(question, event.target.value)}
                  />
                </label>
              )}
            </div>
          ) : (
            <label className="field">
              Câu trả lời của bạn
              <textarea
                className="input"
                rows={3}
                maxLength={500}
                disabled={submitting}
                placeholder="Nhập câu trả lời của bạn…"
                value={answers[question.id] ?? ''}
                onChange={event =>
                  setAnswers(prev => ({ ...prev, [question.id]: event.target.value }))
                }
              />
            </label>
          )}

          {error && <p className="card card-wrong" role="alert">{error}</p>}

          <div className="interview-actions">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={safeStep === 0 || submitting}
              onClick={() => setStep(Math.max(0, safeStep - 1))}
            >
              Câu trước
            </button>
            {isLastStep ? (
              <button
                type="button"
                className="btn btn-light btn-lg interview-next-btn"
                disabled={!canProceed || submitting}
                onClick={() => { void launchProposalGeneration(false) }}
              >
                {submitting ? 'Đang tạo đề cương…' : 'Hoàn thành & Tạo đề cương'}
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-light btn-lg interview-next-btn"
                disabled={!canProceed || submitting}
                onClick={() => setStep(Math.min(questions.length - 1, safeStep + 1))}
              >
                Câu tiếp theo
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  )
}

export function Proposal() {
  const proposal = demo.proposal.payload
  const auth = useAuth()
  const [title, setTitle] = useState(() => auth.user ? readPreviewTopic(auth.user.id) ?? proposal.name : proposal.name)
  const [editing, setEditing] = useState(false)
  return <section className="preview-form-page preview-stack">
    <div className="preview-row">
      <BackLink href="/new/interview" label="Về phỏng vấn" />
      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditing(!editing)}>{editing ? 'Xong' : 'Chỉnh sửa'}</button>
    </div>
    <section className="card preview-stack"><p className="eyebrow">Kế hoạch học tập</p>{editing ? <label className="field">Tên khóa<input className="input" value={title} onChange={event => { setTitle(event.target.value); if (auth.user) writePreviewTopic(auth.user.id, event.target.value) }} /></label> : <h1>{title || proposal.name}</h1>}<p>{proposal.objective}</p>
      <div className="preview-metrics"><div className="card card-tint"><strong>{proposal.units.length}</strong><span>Chương</span></div><div className="card card-tint"><strong>{proposal.units.flatMap(unit => unit.lessonTitles).length}</strong><span>Bài học</span></div><div className="card card-tint"><strong>{proposal.outcomes.length}</strong><span>Mục tiêu</span></div></div>
      <h3>Kết quả sau khi học</h3><ul>{proposal.outcomes.map(outcome => <li key={outcome}>{outcome}</li>)}</ul>
    </section>
    <section className="card preview-stack"><h2>Lộ trình dự kiến</h2>{proposal.units.map(unit => <details key={unit.title} open><summary>{unit.title}</summary><ol>{unit.lessonTitles.map(title => <li key={title}>{title}</li>)}</ol></details>)}</section>
    <a className="btn btn-light btn-lg" href="/new/generating">Duyệt và tạo khóa học</a><DemoNote>Đề cương minh họa từ gói bàn giao.</DemoNote>
  </section>
}

export function Generating() {
  const { lessonsDone, lessonsTotal } = demo.generation
  return <section className="preview-form-page preview-stack">
    <BackLink href="/" label="Khóa học của bạn" />
    <header><p className="eyebrow">Tạo khóa học</p><h1>Đang soạn bài học</h1><p className="muted">Sopi đang chuẩn bị nội dung theo đề cương đã duyệt.</p></header>
    <div className="card preview-stack"><Progress value={Math.round(lessonsDone / lessonsTotal * 100)} label="Tiến độ tạo khóa mẫu" animated /><strong>{lessonsDone}/{lessonsTotal} bài đã sẵn sàng</strong><ul className="preview-list">{['Đọc câu trả lời', 'Chuẩn bị kiến thức nền', 'Lên đề cương', 'Soạn bài học'].map((stage, index) => <li key={stage}>{index < 3 ? '✓' : '•'} {stage}</li>)}</ul></div>
    <a className="btn btn-light" href={'/course/' + demo.courseDetail.id}>Mở khóa học mẫu</a><DemoNote>Trạng thái minh họa. Không chạy tác vụ AI.</DemoNote>
  </section>
}
