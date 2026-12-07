import type { Path } from 'react-router'

export type ProjectAccess = { projectId: string; editKey: string | null }

const KEY_PARAM = 'key'

export function customerPath(projectId: string): string {
  return `/p/${projectId}`
}

export function contractorPath(projectId: string, editKey: string): string {
  return `${customerPath(projectId)}${keyFragment(editKey)}`
}

export function editKeyIn({ hash }: Pick<Path, 'hash'>): string | null {
  return new URLSearchParams(hash.slice(1)).get(KEY_PARAM)
}

export function withKeyInFragment({ pathname, search, hash }: Path): Path | null {
  const query = new URLSearchParams(search)
  const editKey = query.get(KEY_PARAM)
  if (editKey === null) return null
  query.delete(KEY_PARAM)
  const rest = query.toString()
  const fragment = editKeyIn({ hash }) === null ? keyFragment(editKey) : hash
  return { pathname, search: rest === '' ? '' : `?${rest}`, hash: fragment }
}

function keyFragment(editKey: string): string {
  return `#${KEY_PARAM}=${encodeURIComponent(editKey)}`
}
