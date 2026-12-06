import type { Project, Role } from './schemas.ts'

export const ROLE_LABELS: Record<Role, string> = { customer: 'Customer', contractor: 'Contractor' }

function partyPhrase(project: Project, role: Role): string | null {
  if (role === 'contractor') {
    return project.contractor_name === '' ? null : `from ${project.contractor_name}`
  }
  return project.customer_name === '' ? null : `for ${project.customer_name}`
}

export function partiesLine(project: Project, roles: readonly Role[]): string | null {
  const phrases = roles.flatMap((role) => partyPhrase(project, role) ?? [])
  if (phrases.length === 0) return null
  const line = phrases.join(' ')
  return line.charAt(0).toUpperCase() + line.slice(1)
}
