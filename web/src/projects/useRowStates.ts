import { useState } from 'react'
import type { LineFormValues } from './lineDraft.ts'
import { NO_UPLOAD, type PhotoUpload } from './photoUpload.ts'

export type RowMode =
  | { kind: 'reading' }
  | { kind: 'editing'; values: LineFormValues }
  | { kind: 'removing' }

export type RowState = { question: string; mode: RowMode; upload: PhotoUpload }

export const READING: RowMode = { kind: 'reading' }

const UNTOUCHED: RowState = { question: '', mode: READING, upload: NO_UPLOAD }

export function isUnfinished(row: RowState): boolean {
  return row.question !== '' || row.mode.kind !== 'reading'
}

export function useRowStates(): {
  rowOf: (lineId: string) => RowState
  changeRow: (lineId: string, changes: Partial<RowState>) => void
} {
  const [rows, setRows] = useState<ReadonlyMap<string, RowState>>(new Map())

  function rowOf(lineId: string): RowState {
    return rows.get(lineId) ?? UNTOUCHED
  }

  function changeRow(lineId: string, changes: Partial<RowState>) {
    setRows((current) =>
      new Map(current).set(lineId, { ...(current.get(lineId) ?? UNTOUCHED), ...changes }),
    )
  }

  return { rowOf, changeRow }
}
