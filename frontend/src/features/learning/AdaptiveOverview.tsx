import type { LessonSummaryDTO } from '@sopiskill/shared'
import Icon from '../../handoff/Icon'
import type { CourseAdaptiveOverview } from './api'
import {
  buildSkillDisplayList,
  findLessonForSkill,
  MASTERY_DISPLAY,
  POLICY_ACTION_LABELS,
  reasonLabel,
  resolveTargetSkill,
} from './adaptiveDisplay'

export function AdaptiveRecommendationPanel({
  overview,
  lessons = [],
  currentLessonId,
}: {
  overview: CourseAdaptiveOverview
  lessons?: readonly LessonSummaryDTO[]
  currentLessonId?: string
}) {
  const skillList = buildSkillDisplayList(overview.skillGraph, overview.learnerState)
  const decision = overview.nextAction
  const reviewDue = decision?.reasonCode === 'OPEN_MISTAKE_DUE' || decision?.reasonCode === 'REVIEW_DUE'
  const targetSkill = resolveTargetSkill(decision, skillList)
  const targetLesson = findLessonForSkill(targetSkill, skillList, lessons)

  return <section className="preview-stack adaptive-panel" aria-label="Gợi ý học thích ứng và mức thành thạo">
    <div className={decision ? 'course-next-card preview-stack' : 'card preview-stack'}>
      <div className="preview-row">
        <span className="eyebrow">
          Gợi ý tiếp theo
        </span>
        {decision && <span className="pill" title={decision.reasonCode}>{reasonLabel(decision.reasonCode)}</span>}
      </div>

      {decision ? <>
        <h3 className="course-next-title">
          {POLICY_ACTION_LABELS[decision.action]}
          {targetSkill ? `: ${targetSkill.skillKey} · ${targetSkill.name}` : ''}
        </h3>
        <p className="course-copy">{decision.message}</p>
        {reviewDue && <div><a className="course-next-cta" href="/review">Mở thẻ đến hạn</a></div>}
        {!reviewDue && targetLesson && targetLesson.id !== currentLessonId && (
          <div>
            <a className="course-next-cta" href={'/lesson/' + targetLesson.id}>
              <Icon name="play" /> Mở Bài {targetLesson.position}: {targetLesson.title}
            </a>
          </div>
        )}
      </> : (
        <p className="muted">
          Chưa có gợi ý học tập. Hãy làm câu hỏi kiểm tra trong bài học để hệ thống đánh giá mức thành thạo.
        </p>
      )}
    </div>

    <details className="course-disclosure" open={skillList.length <= 6}>
      <summary>
        <span>Đồ thị kỹ năng &amp; Mức thành thạo ({skillList.length})</span>
      </summary>
      <div className="preview-stack" style={{ marginTop: 'var(--space-md)' }}>
        <p className="caption muted">
          Mô hình: {overview.learnerState.modelVersion}
          {overview.skillGraph ? ` · Mapping v${overview.skillGraph.mappingVersionNumber}` : ''}
        </p>

        {overview.mappingNotice && (
          <p className="caption muted" role="status">{overview.mappingNotice}</p>
        )}

        {skillList.length > 0 ? (
          <ul className="preview-list">
            {skillList.map(skill => {
              const mastery = MASTERY_DISPLAY[skill.status]
              const isTarget = decision?.targetSkillId === skill.skillId
              return (
                <li
                  key={skill.skillId}
                  className={'card preview-row skill-state-row' + (isTarget ? ' preview-selected' : '')}
                >
                  <div className="preview-stack">
                    <strong>{skill.skillKey} · {skill.name}</strong>
                    <span className="caption muted">
                      {skill.prerequisites.length > 0
                        ? `Tiên quyết: ${skill.prerequisites.map(p => `${p.skillKey} (${p.name})`).join(', ')}`
                        : 'Kỹ năng nền tảng (không có tiên quyết)'}
                    </span>
                  </div>
                  <span className={mastery.badgeClass}>{mastery.label}</span>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="caption muted">Khóa học này chưa có kỹ năng (KC) được cấu hình.</p>
        )}
      </div>
    </details>
  </section>
}

