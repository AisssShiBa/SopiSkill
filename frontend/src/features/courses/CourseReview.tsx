import { useState } from 'react'
import type { LessonSummaryDTO } from '@sopiskill/shared'
import { ApiError } from '../../shared/api/client'
import { loadLearnerState } from '../learning/api'
import { approveCourse } from './api'
import { CourseData } from './CourseData'

export function CourseReview({ courseId, lessons, onApproved }: {
  courseId: string
  lessons: LessonSummaryDTO[]
  onApproved: () => void
}) {
  const [approving, setApproving] = useState(false)
  const [error, setError] = useState('')

  async function approve() {
    if (approving) return
    setApproving(true)
    setError('')
    try {
      await approveCourse(courseId)
      onApproved()
    } catch (error) {
      setError(error instanceof ApiError ? error.message : 'Chưa duyệt được đề cương. Vui lòng thử lại.')
      setApproving(false)
    }
  }

  return <section className="card preview-stack"><h2>Duyệt đề cương</h2>
    <h3>Bài học ({lessons.length})</h3>
    {lessons.length ? <ol>{lessons.map(lesson => <li key={lesson.id}>{lesson.title}</li>)}</ol>
      : <p>Đề cương chưa có bài học.</p>}
    <CourseData id={courseId} load={loadLearnerState}>{({ skills }) => <>
      <h3>Kỹ năng ({skills.length})</h3>
      {skills.length ? <ul>{skills.map(skill => <li key={skill.skillId}>{skill.skillKey} · {skill.name}</li>)}</ul>
        : <p>Đề cương chưa có kỹ năng.</p>}
      {error && <p role="alert">{error}</p>}
      <button className="btn btn-light" disabled={approving || !lessons.length || !skills.length}
        onClick={approve}>{approving ? 'Đang duyệt…' : 'Duyệt khóa học'}</button>
    </>}</CourseData>
  </section>
}
