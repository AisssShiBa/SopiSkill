import type { LessonSummaryDTO } from '@sopiskill/shared'
import Icon from '../../handoff/Icon'
import type { CourseAdaptiveOverview } from './api'
import {
  buildSkillDisplayList,
  findLessonForSkill,
  MASTERY_DISPLAY,
  POLICY_ACTION_LABELS,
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
  const targetSkill = resolveTargetSkill(decision, skillList)
  const targetLesson = findLessonForSkill(targetSkill, skillList, lessons)

  return <section className="preview-stack" aria-label="Gợi ý học thích ứng và mức thành thạo">
    <div className={decision ? 'course-next-card preview-stack' : 'card preview-stack'}>
      <div className="preview-row">
        <span className="eyebrow">
          Gợi ý tiếp theo · {decision?.policyVersion ?? 'adaptive-v1'}
        </span>
        {decision && <span className="pill">{decision.reasonCode}</span>}
      </div>

      {decision ? <>
        <h3 className="course-next-title">
          {POLICY_ACTION_LABELS[decision.action]}
          {targetSkill ? `: ${targetSkill.skillKey} · ${targetSkill.name}` : ''}
        </h3>
        <p className="course-copy">{decision.message}</p>
        {targetLesson && targetLesson.id !== currentLessonId && (
          <div>
            <a className="course-next-cta" href={'/lesson/' + targetLesson.id}>
              <Icon name="play" /> Mở Bài {targetLesson.position}: {targetLesson.title}
            </a>
          </div>
        )}
      </> : (
        <p className="muted">
          Chưa có gợi ý học tập (data: null). Hãy làm câu hỏi kiểm tra trong bài học để hệ thống đánh giá mức thành thạo.
        </p>
      )}
    </div>

    <div className="card preview-stack">
      <div className="preview-row">
        <div>
          <h3>Đồ thị kỹ năng &amp; Mức thành thạo</h3>
          <p className="caption muted">
            Mô hình: {overview.learnerState.modelVersion}
            {overview.skillGraph ? ` · Mapping v${overview.skillGraph.mappingVersionNumber}` : ''}
          </p>
        </div>
      </div>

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
                className={'card preview-row' + (isTarget ? ' preview-selected' : '')}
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
  </section>
}

