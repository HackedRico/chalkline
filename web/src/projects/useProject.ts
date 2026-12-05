import { useCallback, useEffect, useState } from 'react'
import { messageOf } from '../shared/http.ts'
import { getProject } from './api.ts'
import type { ProjectAccess } from './links.ts'
import type { Project } from './schemas.ts'

const REFRESH_MS = 4000

export type ApplyChange = (change: Promise<Project>) => Promise<Project | null>

export function useProject({ projectId, editKey }: ProjectAccess): {
  project: Project | null
  failure: string | null
  offline: boolean
  apply: ApplyChange
  dismissFailure: () => void
} {
  const [project, setProject] = useState<Project | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [offline, setOffline] = useState(false)

  useEffect(() => {
    let watching = true
    const refresh = (firstLoad: boolean) =>
      getProject({ projectId, editKey }).then(
        (loaded) => {
          if (!watching) return
          setProject(loaded)
          setOffline(false)
        },
        (error: unknown) => {
          if (!watching) return
          if (firstLoad) setFailure(messageOf(error))
          else setOffline(true)
        },
      )
    void refresh(true)
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh(false)
    }, REFRESH_MS)
    return () => {
      watching = false
      window.clearInterval(timer)
    }
  }, [projectId, editKey])

  const apply = useCallback<ApplyChange>(async (change) => {
    try {
      const updated = await change
      setProject(updated)
      setFailure(null)
      setOffline(false)
      return updated
    } catch (error) {
      setFailure(messageOf(error))
      return null
    }
  }, [])

  const dismissFailure = useCallback(() => setFailure(null), [])

  return { project, failure, offline, apply, dismissFailure }
}
