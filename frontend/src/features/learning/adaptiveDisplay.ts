import type {
  CourseSkillGraphDTO,
  LearnerSkillItemDTO,
  LearnerStateDTO,
  LessonSummaryDTO,
  MasteryStatus,
  PolicyAction,
  PolicyDecisionDTO,
  SkillPublicDTO,
} from '@sopiskill/shared'

export type MasteryDisplayMeta = {
  label: string
  badgeClass: string
}

export const MASTERY_DISPLAY: Record<MasteryStatus, MasteryDisplayMeta> = {
  insufficient_data: { label: 'Chưa đủ dữ liệu', badgeClass: 'badge badge-muted' },
  learning: { label: 'Đang học', badgeClass: 'badge' },
  proficient: { label: 'Thành thạo', badgeClass: 'badge badge-success' },
  needs_review: { label: 'Cần ôn lại', badgeClass: 'badge badge-danger' },
}

export const POLICY_ACTION_LABELS: Record<PolicyAction, string> = {
  review_skill: 'Ôn lại kỹ năng',
  practice_skill: 'Luyện tập kỹ năng',
  next_lesson: 'Học bước tiếp theo',
  mini_pretest: 'Làm thêm câu đánh giá',
  continue_learning: 'Tiếp tục học',
}

const REASONS: Record<string, string> = {
  OPEN_MISTAKE_DUE: 'Câu sai đến hạn',
  REVIEW_DUE: 'Đến lịch ôn',
  RECENT_ERRORS: 'Hai lần sai gần nhất',
  WEAK_SKILL_PREREQUISITES_MET: 'Đủ điều kiện luyện',
  PREREQUISITES_MASTERED: 'Đã học đủ nền tảng',
  SKILL_EVIDENCE_NEEDED: 'Cần thêm lượt làm',
  ALL_SKILLS_PROFICIENT: 'Đã thành thạo',
}

export function reasonLabel(code: string) {
  return REASONS[code] ?? 'Theo tiến độ học'
}

export type SkillNodeDisplay = {
  skillId: string
  skillKey: string
  name: string
  status: MasteryStatus
  prerequisites: SkillPublicDTO[]
}

/** Kết hợp đồ thị KC đã duyệt (KC-01) với trạng thái thành thạo hiện tại (LEARN-01). */
export function buildSkillDisplayList(
  skillGraph: CourseSkillGraphDTO | null,
  learnerState: LearnerStateDTO | null,
): SkillNodeDisplay[] {
  const skills = skillGraph?.skills ?? learnerState?.skills.map(item => ({
    id: item.skillId,
    skillKey: item.skillKey,
    name: item.name,
  })) ?? []

  const skillById = new Map<string, SkillPublicDTO>(skills.map(skill => [skill.id, skill]))
  const statusById = new Map<string, MasteryStatus>(
    (learnerState?.skills ?? []).map((item: LearnerSkillItemDTO) => [item.skillId, item.status]),
  )
  const prereqsBySkillId = new Map<string, SkillPublicDTO[]>()

  for (const edge of skillGraph?.prerequisites ?? []) {
    const prereqSkill = skillById.get(edge.prerequisiteSkillId)
    if (!prereqSkill) continue
    const list = prereqsBySkillId.get(edge.skillId) ?? []
    list.push(prereqSkill)
    prereqsBySkillId.set(edge.skillId, list)
  }

  return skills.map(skill => ({
    skillId: skill.id,
    skillKey: skill.skillKey,
    name: skill.name,
    status: statusById.get(skill.id) ?? 'insufficient_data',
    prerequisites: prereqsBySkillId.get(skill.id) ?? [],
  }))
}

export function resolveTargetSkill(
  decision: PolicyDecisionDTO | null,
  skillList: readonly SkillNodeDisplay[],
): SkillNodeDisplay | null {
  if (!decision?.targetSkillId) return null
  return skillList.find(skill => skill.skillId === decision.targetSkillId) ?? null
}

/**
 * Tìm bài học phù hợp nhất cho kỹ năng mục tiêu nếu tên bài học chứa tên kỹ năng
 * hoặc trùng thứ tự kỹ năng khi số bài bằng số kỹ năng; trả null nếu không chắc chắn.
 */
export function findLessonForSkill(
  targetSkill: SkillNodeDisplay | null,
  skillList: readonly SkillNodeDisplay[],
  lessons: readonly LessonSummaryDTO[],
): LessonSummaryDTO | null {
  if (!targetSkill || lessons.length === 0) return null
  const normalizedName = targetSkill.name.toLowerCase()
  const byTitle = lessons.find(lesson => lesson.title.toLowerCase().includes(normalizedName))
  if (byTitle) return byTitle

  if (skillList.length === lessons.length) {
    const skillIndex = skillList.findIndex(skill => skill.skillId === targetSkill.skillId)
    if (skillIndex >= 0) {
      return lessons[skillIndex] ?? null
    }
  }
  return null
}

