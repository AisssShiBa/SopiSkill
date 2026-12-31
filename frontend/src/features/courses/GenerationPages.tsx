import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  generationRequestSchema, type GenerationJobPublicDTO, type GenerationRequest,
} from '@sopiskill/shared'
import Icon from '../../handoff/Icon'
import { ApiError } from '../../shared/api/client'
import { navigateTo } from '../../shared/navigation'
import { BackLink, Progress } from '../../shared/ui/primitives'
import { draftKey, formDraft, readDraft, submitGeneration, writeDraft } from './generationDraft'
import {
  clearSelectedSourceContext,
  readSelectedSourceContext,
  type SelectedSourceContext,
} from '../resources/api'
import { getGenerationJob, loadCourse, retryGeneration } from './api'
import { saveProposalCache } from './proposalStorage'

export function GenerationForm({ userId }: { userId: string }) {
  const [selectedSource, setSelectedSource] = useState<SelectedSourceContext | null>(() =>
    readSelectedSourceContext(userId),
  )
  const storageKey = draftKey(userId, selectedSource, 'form')
  const [saved] = useState(() => readDraft(storageKey, formDraft))
  const [goal, setGoal] = useState(saved?.goal ??
    (selectedSource ? `Học trọng tâm từ tài liệu: ${selectedSource.sourceTitle}` : ''))
  const [level, setLevel] = useState<GenerationRequest['targetLevel']>(saved?.level ?? 'beginner')
  const [count, setCount] = useState(saved?.count ?? '3')
  useEffect(() => {
    writeDraft(storageKey, { goal, level, count })
  }, [storageKey, goal, level, count])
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
      const title = input.learningGoal.slice(0, 200)
      const job = await submitGeneration(userId, selectedSource, input, {
        title, description: title === input.learningGoal ? undefined : input.learningGoal,
      })
      if (mounted.current) navigateTo('/new/generating/' + job.jobId)
    } catch (error) {
      setError(error instanceof ApiError ? error.message : 'Chưa gửi được yêu cầu. Vui lòng thử lại.')
    } finally {
      setBusy(false)
    }
  }

  return <section className="preview-form-page preview-stack">
    <BackLink href="/" label="Khóa học của bạn" />
    <header className="preview-row">
      <div>
        <p className="eyebrow">Khởi tạo lộ trình học tập</p>
        <h1 className="page-title">Tạo khóa học mới</h1>
      </div>
      <a className="btn btn-secondary btn-sm" href="/new/interview">
        <Icon name="sparkle" size={16} /> Phỏng vấn nhanh
      </a>
    </header>

    <div className="create-mode-grid">
      <a className="create-mode-card" href="/new/interview">
        <span className="source-type-badge" aria-hidden="true"><Icon name="sparkle" size={18} /></span>
        <div>
          <strong>Phỏng vấn cá nhân hóa</strong>
          <p className="caption muted">Trả lời 4 câu ngắn để Sopi dựng lộ trình phù hợp trình độ</p>
        </div>
      </a>
      <a className="create-mode-card" href="/sources">
        <span className="source-type-badge" aria-hidden="true"><Icon name="file" size={18} /></span>
        <div>
          <strong>Tạo từ tài liệu nguồn</strong>
          <p className="caption muted">Chọn PDF, DOCX hoặc ghi chú và tick đúng chương cần học</p>
        </div>
      </a>
    </div>

    {selectedSource && (
      <div className="card card-accent preview-row" role="status">
        <div className="source-card-head">
          <span className="source-type-badge" aria-hidden="true"><Icon name="file" size={18} /></span>
          <div className="preview-stack" style={{ gap: '2px' }}>
            <span className="eyebrow">Tài liệu nguồn đã chọn</span>
            <strong>{selectedSource.sourceTitle}</strong>
            <span className="caption muted">
              {selectedSource.selectedSectionAnchors.length > 0
                ? `Phạm vi: ${selectedSource.selectedSectionAnchors.length} chương/mục đã chọn`
                : 'Toàn bộ tài liệu'}
            </span>
          </div>
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => {
            clearSelectedSourceContext(userId)
            setSelectedSource(null)
            const previous = readDraft(draftKey(userId, null, 'form'), formDraft)
            setGoal(previous?.goal ?? '')
            setCount(previous?.count ?? '3')
            setLevel(previous?.level ?? 'beginner')
          }}
        >
          Bỏ chọn
        </button>
      </div>
    )}

    <form className="card preview-stack" onSubmit={submit}>
      <fieldset className="preview-stack" disabled={busy}>
        <legend className="sr-only">Thông tin tạo khóa học</legend>
        <label className="field">
          Mục tiêu học tập
          <textarea
            className="input"
            required
            maxLength={2000}
            rows={3}
            placeholder="Ví dụ: Nắm vững ngăn xếp, hàng đợi và danh sách liên kết trong C++ kèm bài tập thực hành…"
            value={goal}
            onChange={e => setGoal(e.target.value)}
          />
        </label>
        <div className="field">
          <span>Trình độ mục tiêu</span>
          <div className="preview-chips" role="group" aria-label="Chọn trình độ mục tiêu">
            {([
              ['beginner', 'Cơ bản'],
              ['intermediate', 'Trung cấp'],
              ['advanced', 'Nâng cao'],
            ] as const).map(([val, lbl]) => (
              <button
                key={val}
                type="button"
                aria-pressed={level === val}
                className={'btn btn-sm ' + (level === val ? 'btn-light' : 'btn-secondary')}
                onClick={() => setLevel(val)}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>
        <div className="field">
          <span>Số bài học</span>
          <div className="preview-chips">
            {['3', '5', '8', '10'].map(preset => (
              <button
                key={preset}
                type="button"
                aria-pressed={count === preset}
                className={'btn btn-sm ' + (count === preset ? 'btn-light' : 'btn-secondary')}
                onClick={() => setCount(preset)}
              >
                {preset} bài
              </button>
            ))}
            <input
              className="input lesson-count-input"
              type="number"
              aria-label="Số bài học tùy chỉnh"
              required
              min={1}
              max={20}
              value={count}
              onChange={e => setCount(e.target.value)}
            />
          </div>
        </div>
      </fieldset>
      {error && <p className="card card-wrong" role="alert">{error}</p>}
      <button type="submit" className="btn btn-light btn-lg btn-block" disabled={busy || !goal.trim()}>
        {busy ? 'Đang gửi…' : 'Tạo đề cương khóa học'}
      </button>
    </form>

    <p className="caption muted">
      Muốn tự nhập khóa học thủ công? <a className="link" href="/new/draft">Tạo bản nháp thủ công</a>
    </p>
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

      {job?.errorCode === 'INVALID_CITATION' && (
        <p role="alert" className="card card-wrong">
          Không xác minh được trích dẫn cho bài học. <a href="/sources">Kiểm tra tài liệu và chọn lại chương</a>
        </p>
      )}
      {job?.errorCode && job.errorCode !== 'INVALID_CITATION' && terminalError && (
        <p role="alert" className="card card-wrong">
          {job.errorCode === 'INVALID_GENERATION_OUTPUT'
            ? 'Phản hồi từ AI bị cắt ngắn hoặc sai định dạng JSON. Hãy bấm «Tạo lại» để hệ thống tự động sinh lại.'
            : job.errorCode === 'LLM_PROVIDER_ERROR'
              ? 'Kết nối tới nhà cung cấp AI tạm gián đoạn hoặc quá thời gian chờ. Vui lòng bấm «Tạo lại».'
              : `Quá trình tạo khóa học gặp lỗi (${job.errorCode}). Bạn có thể bấm «Tạo lại».`}
        </p>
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
