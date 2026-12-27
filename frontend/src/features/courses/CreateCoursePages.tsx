import { useEffect, useState, type FormEvent } from 'react'
import * as z from 'zod'
import { type GenerationRequest } from '@sopiskill/shared'

const sourceInterviewResponseSchema = z.object({
  data: z.object({
    questions: z.array(z.object({
      id: z.string(),
      prompt: z.string(),
      choices: z.array(z.string()).optional(),
    })),
  }),
})
import demo from '../../handoff/demo.json'
import { ApiError, request } from '../../shared/api/client'
import { navigateTo } from '../../shared/navigation'
import { BackLink, DemoNote, Progress } from '../../shared/ui/primitives'
import { useAuth } from '../auth/auth-context'
import { readPreviewTopic, writePreviewTopic } from '../../shared/demo/previewProfile'
import { generateIdempotencyKey } from '../learning/api'
import {
  clearSelectedSourceContext,
  readSelectedSourceContext,
  type SelectedSourceContext,
} from '../resources/api'
import { createDraft, startGeneration } from './api'

const topicOptions = ['Python cho người mới', 'Kiến trúc Transformer', 'Toán rời rạc', 'Danh sách liên kết']

export function CreateCourse({ fromSource = false }: { fromSource?: boolean }) {
  const auth = useAuth()
  const [topic, setTopic] = useState('')
  const [language, setLanguage] = useState('vi')
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (auth.user) writePreviewTopic(auth.user.id, topic.trim())
    navigateTo('/new/interview')
  }
  return <section className="preview-form-page preview-stack">
    <BackLink href={fromSource ? '/new' : '/'} label={fromSource ? 'Quay lại tạo khóa' : 'Khóa học của bạn'} />
    <header><h1>{fromSource ? 'Tạo khóa học từ tài liệu' : 'Bạn muốn học gì?'}</h1><p className="muted">{fromSource ? 'Chọn một tài liệu mẫu để xem trước luồng tạo khóa học.' : 'Bắt đầu với chủ đề bất kỳ. Sopi sẽ hỏi vài câu để lên lộ trình phù hợp với bạn.'}</p></header>
    <form className={'preview-stack' + (fromSource ? ' card' : '')} onSubmit={submit}>
      <label className="field">{fromSource ? 'Tên hoặc chủ đề của tài liệu' : 'Chủ đề khóa học'}<input className="input" value={topic} onChange={event => setTopic(event.target.value)} placeholder={fromSource ? 'Để trống để dùng tài liệu mẫu' : 'Ví dụ: Python cho người mới'} required={!fromSource} /></label>
      {fromSource ? <><p className="caption muted">Tài liệu demo: {demo.sources.items[0].title}</p><label><input type="checkbox" required /> Tôi có quyền sử dụng tài liệu cho mục đích học tập.</label></> : <div className="field"><span>Ngôn ngữ bài học</span><div className="preview-chips">{[['vi', 'Tiếng Việt'], ['en', 'English']].map(([code, label]) => <button className={language === code ? 'btn btn-light btn-sm' : 'btn btn-secondary btn-sm'} aria-pressed={language === code} type="button" key={code} onClick={() => setLanguage(code)}>{label}</button>)}</div></div>}
      <button className="btn btn-light btn-block" type="submit" disabled={!fromSource && !topic.trim()}>Bắt đầu phỏng vấn</button>
    </form>
    {!fromSource && <><div className="preview-stack"><strong>Gợi ý chủ đề</strong><div className="preview-chips">{topicOptions.map(option => <button className="btn btn-secondary btn-sm" type="button" key={option} onClick={() => setTopic(option)}>{option}</button>)}</div></div><a href="/sources" className="card">Tạo khóa học từ tài liệu của bạn <span aria-hidden="true">›</span></a></>}
  </section>
}

type InterviewQuestion = {
  id: string
  prompt: string
  kind: 'single' | 'multi' | 'freeform'
  choices?: { value: string; label: string }[]
}

const INTERVIEW_QUESTIONS: InterviewQuestion[] = [
  {
    id: 'level',
    prompt: 'Trình độ hiện tại của bạn với chủ đề này ở mức nào?',
    kind: 'single',
    choices: [
      { value: 'beginner', label: 'Mới bắt đầu (Cơ bản)' },
      { value: 'intermediate', label: 'Đã biết nền tảng (Trung cấp)' },
      { value: 'advanced', label: 'Muốn đào sâu & tối ưu (Nâng cao)' },
    ],
  },
  {
    id: 'focus',
    prompt: 'Bạn muốn khóa học tập trung vào những gì?',
    kind: 'multi',
    choices: [
      { value: 'Hiểu rõ bản chất & khái niệm cốt lõi', label: 'Hiểu rõ bản chất & khái niệm cốt lõi' },
      { value: 'Làm nhiều bài tập & luyện phản xạ', label: 'Làm nhiều bài tập & luyện phản xạ' },
      { value: 'Ứng dụng vào dự án thực tế', label: 'Ứng dụng vào dự án thực tế' },
      { value: 'Ôn tập hệ thống & lấp lỗ hổng kiến thức', label: 'Ôn tập hệ thống & lấp lỗ hổng kiến thức' },
    ],
  },
  {
    id: 'length',
    prompt: 'Bạn muốn lộ trình gồm khoảng bao nhiêu bài học?',
    kind: 'single',
    choices: [
      { value: '3', label: '3 bài · Học nhanh trọng tâm' },
      { value: '5', label: '5 bài · Tiêu chuẩn cân bằng' },
      { value: '8', label: '8 bài · Chuyên sâu từng kỹ năng' },
      { value: '10', label: '10 bài · Lộ trình toàn diện' },
    ],
  },
  {
    id: 'note',
    prompt: 'Có yêu cầu riêng nào cho Sopi không? (Có thể để trống)',
    kind: 'freeform',
  },
]

export function Interview() {
  const auth = useAuth()
  const [selectedSource, setSelectedSource] = useState<SelectedSourceContext | null>(() =>
    readSelectedSourceContext(),
  )
  const [topic, setTopic] = useState(() => {
    const saved = auth.user ? readPreviewTopic(auth.user.id) : null
    if (saved) return saved
    const src = readSelectedSourceContext()
    return src ? `Học trọng tâm từ tài liệu: ${src.sourceTitle}` : ''
  })
  const [step, setStep] = useState(0)
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [questions, setQuestions] = useState<InterviewQuestion[]>(INTERVIEW_QUESTIONS)
  const [loadingQuestions, setLoadingQuestions] = useState(Boolean(selectedSource))
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!selectedSource) return
    let active = true
    setLoadingQuestions(true)
    request(
      `/sources/${selectedSource.sourceId}/interview-questions`,
      sourceInterviewResponseSchema,
      {
        method: 'POST',
        auth: true,
        csrf: true,
        body: { sectionAnchors: selectedSource.selectedSectionAnchors },
      },
    )
      .then((res) => {
        if (!active || !res.data?.questions?.length) return
        setQuestions(
          res.data.questions.map((q) => ({
            id: q.id,
            prompt: q.prompt,
            kind: q.choices && q.choices.length >= 2 ? ('single' as const) : ('freeform' as const),
            choices: q.choices?.map((c) => ({ value: c, label: c })),
          })),
        )
        setStep(0)
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoadingQuestions(false)
      })
    return () => { active = false }
  }, [selectedSource?.sourceId])

  const question = questions[step] ?? questions[0]
  const currentAnswer = answers[question.id] ?? ''
  const selectedValues = currentAnswer ? currentAnswer.split(' · ') : []

  function choose(value: string) {
    if (question.kind === 'multi') {
      const next = selectedValues.includes(value)
        ? selectedValues.filter(item => item !== value)
        : [...selectedValues, value]
      setAnswers(prev => ({ ...prev, [question.id]: next.join(' · ') }))
    } else {
      setAnswers(prev => ({ ...prev, [question.id]: value }))
    }
  }

  async function launchProposalGeneration(isQuickSkip: boolean) {
    if (submitting) return
    const cleanTopic = topic.trim()
    if (!cleanTopic) {
      setError('Vui lòng nhập chủ đề bạn muốn học trước khi tạo đề cương.')
      return
    }

    setSubmitting(true)
    setError('')
    try {
      if (auth.user) writePreviewTopic(auth.user.id, cleanTopic)

      const rawLevel = answers.level
      const targetLevel: GenerationRequest['targetLevel'] =
        rawLevel === 'intermediate' || rawLevel === 'advanced' ? rawLevel : 'beginner'
      const parsedCount = Number(answers.length ?? 3)
      const lessonCount = Number.isInteger(parsedCount) && parsedCount >= 1 && parsedCount <= 20
        ? parsedCount
        : 3

      const details: string[] = []
      if (!isQuickSkip) {
        if (answers.focus?.trim()) details.push(`Trọng tâm: ${answers.focus.trim()}`)
        if (answers.note?.trim()) details.push(`Ghi chú thêm: ${answers.note.trim()}`)
        for (const q of questions) {
          if (q.id !== 'level' && q.id !== 'length' && q.id !== 'focus' && q.id !== 'note') {
            const ans = answers[q.id]?.trim()
            if (ans) details.push(`${q.prompt} -> ${ans}`)
          }
        }
      }
      const learningGoal = details.length > 0
        ? `${cleanTopic}\n${details.join('\n')}`.slice(0, 2000)
        : cleanTopic.slice(0, 2000)

      const draft = await createDraft({
        title: cleanTopic.slice(0, 200),
        description: details.length > 0 ? details.join(' · ').slice(0, 2000) : undefined,
      })

      const generationBody = selectedSource
        ? {
            learningGoal,
            targetLevel,
            lessonCount,
            sourceId: selectedSource.sourceId,
            ...(selectedSource.selectedSectionAnchors.length > 0
              ? { selectedSectionAnchors: selectedSource.selectedSectionAnchors }
              : {}),
          }
        : { learningGoal, targetLevel, lessonCount }

      const job = await startGeneration(draft.id, generationBody, generateIdempotencyKey())
      clearSelectedSourceContext()
      sessionStorage.setItem('sopiskill.generation.job.' + job.courseId, job.jobId)
      navigateTo('/new/generating/' + encodeURIComponent(job.jobId))
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Chưa thể tạo đề cương. Vui lòng thử lại.')
      setSubmitting(false)
    }
  }

  const isLastStep = step + 1 === questions.length
  const canProceedStep = question.kind === 'freeform' || Boolean(currentAnswer.trim())

  return <section className="preview-form-page preview-stack">
    <div className="preview-row">
      <BackLink href="/new" label="Tạo khóa học" />
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        disabled={submitting || !topic.trim()}
        onClick={() => { void launchProposalGeneration(true) }}
      >
        {submitting ? 'Đang tạo…' : 'Bỏ qua nhanh & Tạo đề cương'}
      </button>
    </div>

    <header className="preview-row">
      <div>
        <p className="eyebrow">Phỏng vấn cá nhân hóa</p>
        <h1>Thiết kế lộ trình học</h1>
      </div>
      <span className="pill">{step + 1}/{questions.length}</span>
    </header>

    <Progress
      value={Math.round(((step + 1) / questions.length) * 100)}
      label="Tiến độ phỏng vấn"
      animated={submitting}
    />

    <div className="card preview-stack">
      <label className="field">
        Chủ đề muốn học
        <input
          className="input"
          value={topic}
          maxLength={200}
          disabled={submitting}
          placeholder="Ví dụ: Python cho người mới, Kiến trúc Transformer…"
          onChange={event => {
            setTopic(event.target.value)
            if (error) setError('')
          }}
        />
      </label>
      {!topic.trim() && (
        <div className="preview-chips">
          {topicOptions.map(option => (
            <button
              key={option}
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setTopic(option)}
            >
              {option}
            </button>
          ))}
        </div>
      )}
      {selectedSource && (
        <div className="preview-row">
          <span className="caption muted">Tài liệu đính kèm: <strong>{selectedSource.sourceTitle}</strong></span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              clearSelectedSourceContext()
              setSelectedSource(null)
            }}
          >
            Bỏ tài liệu
          </button>
        </div>
      )}
    </div>

    <section className="card preview-stack">
      {loadingQuestions ? (
        <p className="muted" role="status" style={{ padding: 'var(--space-md) 0' }}>
          Sopi đang đọc tài liệu để chuẩn bị câu hỏi phù hợp...
        </p>
      ) : (
        <>
          <p className="caption muted">Câu {step + 1} / {questions.length}</p>
          <h3>{question.prompt}</h3>

          {question.kind === 'freeform' || !question.choices?.length ? (
            <label className="field">
              Ghi chú cho Sopi (tùy chọn)
              <textarea
                className="input"
                rows={3}
                maxLength={500}
                disabled={submitting}
                placeholder="Ví dụ: ưu tiên giải thích bằng ví dụ trực quan, có bài tập trắc nghiệm cuối bài…"
                value={currentAnswer}
                onChange={event => setAnswers(prev => ({ ...prev, [question.id]: event.target.value }))}
              />
            </label>
          ) : (
            <div className="preview-options">
              {question.choices.map(option => {
                const isSelected = selectedValues.includes(option.value)
                return (
                  <button
                    type="button"
                    key={option.value}
                    disabled={submitting}
                    className={'card preview-option' + (isSelected ? ' is-selected' : '')}
                    aria-pressed={isSelected}
                    onClick={() => choose(option.value)}
                  >
                    {option.label}
                  </button>
                )
              })}
            </div>
          )}
        </>
      )}
    </section>

    {error && <p className="card card-wrong" role="alert">{error}</p>}

    <div className="preview-row">
      <button
        type="button"
        className="btn btn-secondary"
        disabled={step === 0 || submitting}
        onClick={() => setStep(step - 1)}
      >
        Câu trước
      </button>
      {isLastStep ? (
        <button
          type="button"
          className="btn btn-light"
          disabled={submitting || !topic.trim()}
          onClick={() => { void launchProposalGeneration(false) }}
        >
          {submitting ? 'Đang gửi tạo Proposal…' : 'Hoàn thành & Tạo đề cương'}
        </button>
      ) : (
        <button
          type="button"
          className="btn btn-light"
          disabled={!canProceedStep || submitting}
          onClick={() => setStep(step + 1)}
        >
          Câu tiếp theo
        </button>
      )}
    </div>
  </section>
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
