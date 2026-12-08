import { createContext, useContext } from 'react'
import type { LineDraft } from './lineDraft.ts'
import type { RowState } from './useRowStates.ts'

export type ScopeActions = {
  changeRow: (lineId: string, changes: Partial<RowState>) => void
  select: (lineId: string | null) => void
  hover: (lineId: string | null) => void
  pin: (lineId: string) => void
  change: (lineId: string, draft: LineDraft) => Promise<boolean>
  remove: (lineId: string) => void
  ask: (lineId: string, text: string) => Promise<boolean>
  addPhoto: (lineId: string, photo: File) => void
  openPhoto: (lineId: string, photoId: string) => void
}

export const ScopeActionsContext = createContext<ScopeActions | null>(null)

export function useScopeActions(): ScopeActions {
  const actions = useContext(ScopeActionsContext)
  if (actions === null) throw new Error('Render the line inside `ScopeActionsContext`.')
  return actions
}
