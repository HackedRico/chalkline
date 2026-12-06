import type { Project } from './schemas.ts'

const NEVER_AGREED = 0

function questionCount(project: Project): number {
  return project.lines.reduce((count, line) => count + line.questions.length, 0)
}

function agreedAtMs(project: Project): number {
  return project.agreed_at === null ? NEVER_AGREED : Date.parse(project.agreed_at)
}

function isOlder(arrived: Project, shown: Project): boolean {
  if (arrived.revision !== shown.revision) return arrived.revision < shown.revision
  return (
    questionCount(arrived) < questionCount(shown) || agreedAtMs(arrived) < agreedAtMs(shown)
  )
}

export function latestOf(shown: Project, arrived: Project): Project {
  return isOlder(arrived, shown) ? shown : arrived
}
