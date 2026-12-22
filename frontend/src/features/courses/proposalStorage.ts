import { proposalSchema } from '@sopiskill/shared'

export type ProposalDTO = ReturnType<typeof proposalSchema.parse>

function proposalKey(courseId: string): string {
  return 'sopiskill.generation.proposal.' + courseId
}

export function saveProposalCache(courseId: string, proposal: ProposalDTO): void {
  if (typeof sessionStorage === 'undefined') return
  try {
    sessionStorage.setItem(proposalKey(courseId), JSON.stringify(proposal))
  } catch {
    // Ignore storage quota errors.
  }
}

export function readProposalCache(courseId: string): ProposalDTO | null {
  if (typeof sessionStorage === 'undefined') return null
  try {
    const raw = sessionStorage.getItem(proposalKey(courseId))
    if (!raw) return null
    const parsed = proposalSchema.safeParse(JSON.parse(raw))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

export function clearProposalCache(courseId: string): void {
  if (typeof sessionStorage === 'undefined') return
  try {
    sessionStorage.removeItem(proposalKey(courseId))
  } catch {
    // Ignore storage errors.
  }
}
