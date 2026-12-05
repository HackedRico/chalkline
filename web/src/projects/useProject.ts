import { useCallback, useEffect, useReducer } from 'react'
import { HttpError, messageOf } from '../shared/http.ts'
import { getProject } from './api.ts'
import { latestOf } from './latest.ts'
import type { ProjectAccess } from './links.ts'
import type { Project } from './schemas.ts'

const REFRESH_MS = 4000
const CONFLICT = 409

export type Notice =
  | { kind: 'none' }
  | { kind: 'not-saved'; reason: string }
  | { kind: 'scope-changed'; message: string }

export type ProjectView =
  | { status: 'opening' }
  | { status: 'unopened'; reason: string }
  | { status: 'open'; project: Project; offline: boolean; notice: Notice }

export type Applied =
  | { status: 'saved'; project: Project }
  | { status: 'not-saved' }
  | { status: 'scope-changed' }

export type ApplyChange = (change: Promise<Project>) => Promise<Applied>

type Happened =
  | { kind: 'loaded'; project: Project }
  | { kind: 'load-failed'; reason: string }
  | { kind: 'saved'; project: Project }
  | { kind: 'noticed'; notice: Notice }

const NO_NOTICE: Notice = { kind: 'none' }

function showing(view: ProjectView, arrived: Project, notice: Notice): ProjectView {
  const project = view.status === 'open' ? latestOf(view.project, arrived) : arrived
  return { status: 'open', project, offline: false, notice }
}

function after(view: ProjectView, happened: Happened): ProjectView {
  switch (happened.kind) {
    case 'loaded':
      return showing(view, happened.project, view.status === 'open' ? view.notice : NO_NOTICE)
    case 'saved':
      return showing(view, happened.project, NO_NOTICE)
    case 'load-failed':
      return view.status === 'open'
        ? { ...view, offline: true }
        : { status: 'unopened', reason: happened.reason }
    case 'noticed':
      return view.status === 'open' ? { ...view, notice: happened.notice } : view
    default: {
      const _exhaustive: never = happened
      return _exhaustive
    }
  }
}

export function useProject({ projectId, editKey }: ProjectAccess): {
  view: ProjectView
  apply: ApplyChange
  dismissNotice: () => void
} {
  const [view, dispatch] = useReducer(after, { status: 'opening' })

  const refresh = useCallback(async () => {
    try {
      dispatch({ kind: 'loaded', project: await getProject({ projectId, editKey }) })
    } catch (error) {
      dispatch({ kind: 'load-failed', reason: messageOf(error) })
    }
  }, [projectId, editKey])

  useEffect(() => {
    const refreshWhileVisible = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    void refresh()
    const timer = window.setInterval(refreshWhileVisible, REFRESH_MS)
    document.addEventListener('visibilitychange', refreshWhileVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refreshWhileVisible)
    }
  }, [refresh])

  const apply = useCallback<ApplyChange>(
    async (change) => {
      try {
        const project = await change
        dispatch({ kind: 'saved', project })
        return { status: 'saved', project }
      } catch (error) {
        if (error instanceof HttpError && error.status === CONFLICT) {
          dispatch({ kind: 'noticed', notice: { kind: 'scope-changed', message: error.message } })
          await refresh()
          return { status: 'scope-changed' }
        }
        dispatch({ kind: 'noticed', notice: { kind: 'not-saved', reason: messageOf(error) } })
        return { status: 'not-saved' }
      }
    },
    [refresh],
  )

  const dismissNotice = useCallback(() => dispatch({ kind: 'noticed', notice: NO_NOTICE }), [])

  return { view, apply, dismissNotice }
}
