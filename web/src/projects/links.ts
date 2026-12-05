export type ProjectAccess = { projectId: string; editKey: string | null }

export function customerPath(projectId: string): string {
  return `/p/${projectId}`
}

export function contractorPath(projectId: string, editKey: string): string {
  return `${customerPath(projectId)}?key=${encodeURIComponent(editKey)}`
}
