import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  generationRequestSchema, uuidSchema, type GenerationJobPublicDTO, type GenerationRequest,
} from '@sopiskill/shared'
import { ApiError } from '../../shared/api/client'
import { navigateTo } from '../../shared/navigation'
import { BackLink, Progress } from '../../shared/ui/primitives'
import { generateIdempotencyKey } from '../learning/api'
import {
  clearSelectedSourceContext,
  readSelectedSourceContext,
  type SelectedSourceContext,
} from '../resources/api'
import { createDraft, getGenerationJob, loadCourse, retryGeneration, startGeneration } from './api'
import { saveProposalCache } from './proposalStorage'

type PendingRequest = { courseId: string; key: string; input: GenerationRequest }

function readPending(storageKey: string): PendingRequest | null {
  try {
    const stored = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null')
    if (!stored) return null
    return {
      courseId: uuidSchema.parse(stored.courseId),
      key: uuidSchema.parse(stored.key),
      input: generationRequestSchema.parse(stored.input),
    }
  } catch {
    return null
  }
}

export function GenerationForm({ userId }: { userId: string }) {
  const storageKey = 'sopiskill.generation.pending.' + userId
  const [pending, setPending] = useState(() => readPending(storageKey))
  const [selectedSource, setSelectedSource] = useState<SelectedSourceContext | null>(() =>
    readSelectedSourceContext(),
  )
  const [goal, setGoal] = useState(
    pending?.input.learningGoal ??
      (selectedSource ? `Học trọng tâm từ tài liệu: ${selectedSource.sourceTitle}` : ''),
  )
  const [level, setLevel] = useState<GenerationRequest['targetLevel']>(pending?.input.targetLevel ?? 'beginner')
  const [count, setCount] = useState(String(pending?.input.lessonCount ?? 3))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const mounted = useRef(false)

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const parsed = generationRequestSchema.safeParse({ learningGoal: goal, targetLevel: level, lessonCount: Number(count) })
    if (!parsed.success) {
      setError('Nhập mục tiêu tối đa 2000 ký tự và chọn từ 1 đến 20 bài học.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const input = parsed.data
      let attempt = pending
      if (!attempt || attempt.input.learningGoal !== input.learningGoal ||
          attempt.input.targetLevel !== level || attempt.input.lessonCount !== input.lessonCount) {
        const title = input.learningGoal.slice(0, 200)
        const draft = await createDraft({ title, description: title === input.learningGoal ? undefined : input.learningGoal })
        attempt = { courseId: draft.id, input, key: generateIdempotencyKey() }
        sessionStorage.setItem(storageKey, JSON.stringify(attempt))
        setPending(attempt)
      }
      const generationBody = selectedSource
        ? {
            ...input,
            sourceId: selectedSource.sourceId,
            ...(selectedSource.selectedSectionAnchors.length > 0
              ? { selectedSectionAnchors: selectedSource.selectedSectionAnchors }
              : {}),
          }
        : input
      const job = await startGeneration(attempt.courseId, generationBody, attempt.key)
      sessionStorage.removeItem(storageKey)
      clearSelectedSourceContext()
      sessionStorage.setItem('sopiskill.generation.job.' + job.courseId, job.jobId)
      if (mounted.current) navigateTo('/new/generating/' + job.jobId)
    } catch (error) {
      setError(error instanceof ApiError ? error.message : 'Chưa gửi được yêu cầu. Vui lòng thử lại.')
    } finally {
      setBusy(false)
    }
  }

  return <section className="preview-form-page preview-stack">
    <BackLink href="/" label="Khóa học của bạn" />
    <div className="preview-row">
      <h1>Tạo khóa học</h1>
      <a className="btn btn-secondary btn-sm" href="/new/interview">Phỏng vấn nhanh</a>
    </div>
    {selectedSource && (
      <div className="card preview-row" role="status">
        <div className="preview-stack">
          <span className="eyebrow">Tài liệu nguồn đã chọn</span>
          <strong>{selectedSource.sourceTitle}</strong>
          <span className="caption muted">
            {selectedSource.selectedSectionAnchors.length > 0
              ? `Phạm vi: ${selectedSource.selectedSectionAnchors.length} chương/mục đã tick`
              : 'Toàn bộ tài liệu'}
          </span>
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => {
            clearSelectedSourceContext()
            setSelectedSource(null)
          }}
        >
          Bỏ chọn
        </button>
      </div>
    )}
    <form className="card preview-stack" onSubmit={submit}>
      <fieldset className="preview-stack" disabled={busy}>
        <label className="field">Mục tiêu học tập<textarea className="input" required maxLength={2000} rows={3}
          value={goal} onChange={e => setGoal(e.target.value)} /></label>
        <label className="field">Trình độ mục tiêu<select className="input" value={level}
          onChange={e => setLevel(generationRequestSchema.shape.targetLevel.parse(e.target.value))}>
          <option value="beginner">Cơ bản</option><option value="intermediate">Trung cấp</option><option value="advanced">Nâng cao</option>
        </select></label>
        <label className="field">Số bài học<input className="input" type="number" required min={1} max={20}
          value={count} onChange={e => setCount(e.target.value)} /></label>
      </fieldset>
      {error && <p className="card card-wrong" role="alert">{error}</p>}
      <button className="btn btn-light" disabled={busy || !goal.trim()}>{busy ? 'Đang gửi…' : 'Tạo đề cương'}</button>
    </form>
    <div className="preview-chips">
      <a className="btn btn-secondary btn-sm" href="/new/interview">Phỏng vấn cá nhân hóa lộ trình</a>
      <a className="btn btn-secondary btn-sm" href="/new/draft">Tạo bản nháp thủ công</a>
    </div>
  </section>
}

const jobLabels: Record<GenerationJobPublicDTO['status'], string> = {
  queued: 'Đang chờ xử lý',
  running: 'Đang lập đề cương (Proposal & KC Graph)',
  succeeded: 'Đã tạo đề cương',
  failed: 'Tạo khóa học thất bại',
  cancelled: 'Yêu cầu đã bị hủy',
}

const GENERATION_STAGES = [
  { key: 'queued', label: 'Tiếp nhận yêu cầu & chuẩn bị ngữ cảnh' },
  { key: 'running', label: 'Xây dựng đồ thị kỹ năng (KC) và đề cương bài học' },
  { key: 'succeeded', label: 'Hoàn tất đề cương sẵn sàng phê duyệt' },
] as const

export function GenerationJob({ jobId }: { jobId: string }) {
  const [job, setJob] = useState<GenerationJobPublicDTO>()
  const [courseStatus, setCourseStatus] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const [recreating, setRecreating] = useState(false)
  const [recreateError, setRecreateError] = useState('')

  useEffect(() => {
    let active = true
    let timer: ReturnType<typeof setTimeout>
    async function poll() {
      try {
        const next = await getGenerationJob(jobId)
        if (!active) return
        setJob(next)
        if (next.proposal) {
          saveProposalCache(next.courseId, next.proposal)
        }
        if (next.status === 'failed' || next.status === 'cancelled') {
          loadCourse(next.courseId)
            .then(({ course }) => { if (active) setCourseStatus(course.status) })
            .catch(() => { /* Keep null if course status cannot be fetched */ })
        }
        if (next.status === 'succeeded') {
          setCourseStatus('ready')
          navigateTo('/course/' + next.courseId, { replace: true })
        } else if (next.status === 'queued' || next.status === 'running') {
          timer = setTimeout(poll, 1500)
        }
      } catch (error) {
        if (active) setError(error instanceof ApiError ? error.message : 'Chưa đọc được trạng thái tạo khóa học.')
      }
    }
    void poll()
    return () => { active = false; clearTimeout(timer) }
  }, [jobId, retry])

  const isRunning = !job || job.status === 'queued' || job.status === 'running'
  const terminalError = job?.status === 'failed' || job?.status === 'cancelled'
  const isCourseReady = job?.status === 'succeeded' || courseStatus === 'ready'
  const showRecreateButton = Boolean(job && terminalError && !isCourseReady)
  const displayProgress = job?.progress != null
    ? (isRunning ? Math.max(job.progress, 8) : job.progress)
    : 12
  const activeStageIndex = !job || job.status === 'queued'
    ? 0
    : job.status === 'running'
      ? 1
      : job.status === 'succeeded'
        ? 2
        : 1

  async function handleRecreate() {
    if (!job || recreating || isCourseReady) return
    setRecreating(true)
    setRecreateError('')
    try {
      const accepted = await retryGeneration(job.courseId)
      sessionStorage.setItem('sopiskill.generation.job.' + job.courseId, accepted.jobId)
      navigateTo('/new/generating/' + encodeURIComponent(accepted.jobId), { replace: true })
    } catch (err) {
      setRecreateError(err instanceof ApiError ? err.message : 'Chưa tạo lại được khóa học. Vui lòng thử lại.')
      setRecreating(false)
    }
  }

  return <section className="preview-form-page preview-stack">
    <BackLink href="/" label="Khóa học của bạn" />
    <h1>Tiến độ tạo khóa học</h1>
    <div className="card preview-stack">
      <div className="preview-row">
        <strong role={terminalError ? 'alert' : 'status'}>
          {job ? jobLabels[job.status] : 'Đang đọc trạng thái…'}
        </strong>
        {job?.progress != null && <span className="pill">{job.progress}%</span>}
      </div>

      <Progress value={displayProgress} label="Tiến độ tạo khóa học" animated={isRunning} />

      <ul className="generation-stages" aria-label="Các bước xử lý">
        {GENERATION_STAGES.map((stage, idx) => {
          const done = !terminalError && (job?.status === 'succeeded' || idx < activeStageIndex)
          const active = isRunning && idx === activeStageIndex
          return (
            <li
              key={stage.key}
              className={'generation-stage' + (done ? ' is-done' : active ? ' is-active' : '')}
            >
              <span aria-hidden="true">{done ? '✓' : active ? '●' : '○'}</span>
              <span>{stage.label}</span>
            </li>
          )
        })}
      </ul>

      {job?.proposal && (
        <div className="preview-takeaway">
          <strong>Đã có bản đề cương sơ bộ</strong>
          <p>{job.proposal.lessons.length} bài học · {job.proposal.skills.length} kỹ năng (KC). Bạn sẽ xem và duyệt trước khi hệ thống sinh chi tiết bài.</p>
        </div>
      )}

      {recreateError && <p className="card card-wrong" role="alert">{recreateError}</p>}

      {showRecreateButton && (
        <div className="preview-chips">
          <button
            type="button"
            className="btn btn-light"
            disabled={recreating}
            onClick={() => { void handleRecreate() }}
          >
            {recreating ? 'Đang tạo lại…' : 'Tạo lại'}
          </button>
          <a className="btn btn-secondary" href="/new">Tạo yêu cầu mới</a>
        </div>
      )}

      {error && (
        <div className="preview-stack">
          <p className="card card-wrong" role="alert">{error}</p>
          <div>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => { setError(''); setRetry(retry + 1) }}
            >
              Thử lại
            </button>
          </div>
        </div>
      )}
    </div>
  </section>
}
