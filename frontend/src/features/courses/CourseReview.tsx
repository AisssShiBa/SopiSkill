import { useEffect, useState } from 'react'
import type { CourseApprovalResultDTO, LessonSummaryDTO } from '@sopiskill/shared'
import { ApiError } from '../../shared/api/client'
import { loadLearnerState } from '../learning/api'
import { approveCourse, getGenerationJob } from './api'
import { CourseData } from './CourseData'
import {
  clearProposalCache,
  readProposalCache,
  saveProposalCache,
  type ProposalDTO,
} from './proposalStorage'

export function CourseReview({
  courseId,
  lessons,
  jobId,
  onApproved,
}: {
  courseId: string
  lessons: LessonSummaryDTO[]
  jobId?: string | null
  onApproved: (result: CourseApprovalResultDTO) => void
}) {
  const [approving, setApproving] = useState(false)
  const [error, setError] = useState('')
  const [proposal, setProposal] = useState<ProposalDTO | null>(() => readProposalCache(courseId))

  useEffect(() => {
    if (proposal || !jobId) return
    let cancelled = false
    getGenerationJob(jobId)
      .then(job => {
        if (cancelled || !job.proposal) return
        saveProposalCache(courseId, job.proposal)
        setProposal(job.proposal)
      })
      .catch(() => {
        // Giữ fallback danh sách bài học và kỹ năng hiện có nếu job không trả proposal.
      })
    return () => {
      cancelled = true
    }
  }, [courseId, jobId, proposal])

  async function approve() {
    if (approving) return
    setApproving(true)
    setError('')
    try {
      const result = await approveCourse(courseId)
      if (result.status === 'ready') {
        clearProposalCache(courseId)
      }
      onApproved(result)
    } catch (error) {
      setError(error instanceof ApiError ? error.message : 'Chưa duyệt được đề cương. Vui lòng thử lại.')
      setApproving(false)
    }
  }

  const proposalLessons = proposal?.lessons ?? null
  const proposalSkills = proposal?.skills ?? null

  return (
    <section className="card preview-stack">
      <div className="preview-stack">
        <p className="eyebrow">Đề cương đề xuất (Proposal &amp; KC Graph)</p>
        <h2>Duyệt đề cương</h2>
        <p className="muted">
          Xem trước danh sách bài học và đồ thị kỹ năng trước khi duyệt. Sau khi duyệt, hệ thống sẽ ưu tiên sinh chi tiết Bài 1 trước (Lesson-1-First) để bạn bắt đầu học ngay.
        </p>
      </div>

      <div className="preview-stack">
        <h3>Bài học ({proposalLessons ? proposalLessons.length : lessons.length})</h3>
        {proposalLessons && proposalLessons.length > 0 ? (
          <ol className="preview-list">
            {proposalLessons.map(item => (
              <li key={item.position} className="card preview-stack">
                <strong>Bài {item.position}: {item.title}</strong>
                <p className="caption muted">{item.summary}</p>
              </li>
            ))}
          </ol>
        ) : lessons.length > 0 ? (
          <ol className="preview-list">
            {lessons.map(lesson => (
              <li key={lesson.id} className="card">
                <strong>Bài {lesson.position}: {lesson.title}</strong>
              </li>
            ))}
          </ol>
        ) : (
          <p className="muted">Đề cương chưa có bài học.</p>
        )}
      </div>

      {proposalSkills && proposalSkills.length > 0 ? (
        <div className="preview-stack">
          <h3>Kỹ năng ({proposalSkills.length})</h3>
          <ul className="preview-list">
            {proposalSkills.map(skill => (
              <li key={skill.skillKey} className="card preview-stack">
                <strong>{skill.skillKey} · {skill.name}</strong>
                <span className="caption muted">
                  {skill.prerequisites.length > 0
                    ? `Tiên quyết: ${skill.prerequisites.join(', ')}`
                    : 'Kỹ năng nền tảng (không có tiên quyết)'}
                </span>
              </li>
            ))}
          </ul>
          {error && <p className="card card-wrong" role="alert">{error}</p>}
          <div>
            <button
              type="button"
              className="btn btn-light"
              disabled={approving || !(proposalLessons?.length || lessons.length)}
              onClick={() => { void approve() }}
            >
              {approving ? 'Đang duyệt…' : 'Duyệt khóa học'}
            </button>
          </div>
        </div>
      ) : (
        <CourseData id={courseId} load={loadLearnerState}>
          {({ skills }) => (
            <div className="preview-stack">
              <h3>Kỹ năng ({skills.length})</h3>
              {skills.length > 0 ? (
                <ul className="preview-list">
                  {skills.map(skill => (
                    <li key={skill.skillId} className="card">
                      {skill.skillKey} · {skill.name}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">Đề cương chưa có kỹ năng.</p>
              )}
              {error && <p className="card card-wrong" role="alert">{error}</p>}
              <div>
                <button
                  type="button"
                  className="btn btn-light"
                  disabled={approving || !lessons.length || !skills.length}
                  onClick={() => { void approve() }}
                >
                  {approving ? 'Đang duyệt…' : 'Duyệt khóa học'}
                </button>
              </div>
            </div>
          )}
        </CourseData>
      )}
    </section>
  )
}
