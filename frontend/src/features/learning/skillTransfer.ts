import type { KnowledgeMapDTO } from '@sopiskill/shared'

type Skill = KnowledgeMapDTO['skills'][number]
type Course = { courseId: string; courseTitle: string; knowledgeMap: KnowledgeMapDTO }

function terms(value: string) {
  return new Set(value.normalize('NFC').toLowerCase().match(/[\p{L}\p{N}]+/gu))
}

// Cosine on binary word vectors. Require context when identical names have different meanings.
export function similarity(a: Pick<Skill, 'name' | 'description'>, b: Pick<Skill, 'name' | 'description'>) {
  const left = terms(a.name + ' ' + (a.description ?? ''))
  const right = terms(b.name + ' ' + (b.description ?? ''))
  if (!left.size || !right.size) return 0
  const shared = [...left].filter(word => right.has(word)).length
  if (shared < 2) return 0
  return shared / Math.sqrt(left.size * right.size)
}

export function prerequisitesMet(skill: Skill, skills: Skill[]) {
  const byId = new Map(skills.map(item => [item.skillId, item]))
  const visiting = new Set<string>()
  const checked = new Set<string>()
  function check(current: Skill): boolean {
    if (visiting.has(current.skillId)) return false
    if (checked.has(current.skillId)) return true
    visiting.add(current.skillId)
    const ok = current.prerequisiteSkillIds.every(id => {
      const parent = byId.get(id)
      return parent?.masteryStatus === 'proficient' && check(parent)
    })
    visiting.delete(current.skillId)
    if (ok) checked.add(current.skillId)
    return ok
  }
  return check(skill)
}

export function transferSource(target: Skill, course: Course, courses: Course[]) {
  if (target.masteryStatus !== 'insufficient_data' || target.openMistakes.length ||
      !target.quizQuestions.length || !prerequisitesMet(target, course.knowledgeMap.skills)) return null
  let best: { courseTitle: string; name: string; score: number } | null = null
  for (const source of courses) {
    if (source.courseId === course.courseId) continue
    for (const known of source.knowledgeMap.skills) {
      if (known.masteryStatus !== 'proficient' || known.openMistakes.length) continue
      const score = similarity(target, known)
      if (score >= 0.82 && (!best || score > best.score)) {
        best = { courseTitle: source.courseTitle, name: known.name, score }
      }
    }
  }
  return best
}
