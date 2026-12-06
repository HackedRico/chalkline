import { useEffect } from 'react'
import { useParams, useSearchParams } from 'react-router'
import type { ProjectAccess } from './links.ts'
import { rememberJob } from './recentJobs.ts'
import { useProject, type Notice } from './useProject.ts'
import { Workspace } from './Workspace.tsx'
import './projects.css'

function NoticeBanner({ notice, onDismiss }: { notice: Notice; onDismiss: () => void }) {
  if (notice.kind === 'none') return null
  return (
    <p className="failure" role="alert">
      {notice.kind === 'not-saved' ? `That did not save. ${notice.reason}` : notice.message}
      <button type="button" className="link" onClick={onDismiss}>
        Dismiss
      </button>
    </p>
  )
}

function LoadedProject({ projectId, editKey }: ProjectAccess) {
  const { view, apply, dismissNotice } = useProject({ projectId, editKey })
  const project = view.status === 'open' ? view.project : null
  const title = project?.title
  const address = project?.building.address
  const canEdit = project?.can_edit === true

  useEffect(() => {
    if (canEdit && editKey !== null && title !== undefined && address !== undefined) {
      rememberJob({ id: projectId, editKey, title, address })
    }
  }, [canEdit, projectId, editKey, title, address])

  if (view.status !== 'open') {
    return (
      <main className="notice">
        {view.status === 'opening' ? (
          <p>Opening the project.</p>
        ) : (
          <p role="alert">{`This project could not be opened. ${view.reason}`}</p>
        )}
      </main>
    )
  }

  const quiet = view.notice.kind === 'none'
  return (
    <>
      <NoticeBanner notice={view.notice} onDismiss={dismissNotice} />
      {quiet && view.offline && (
        <p className="failure" role="status">
          No connection to Chalkline right now. What you see may be out of date.
        </p>
      )}
      {quiet && !view.offline && editKey !== null && !canEdit && (
        <p className="failure" role="status">
          This edit link is not complete, so you can view the scope but not change it. Copy the
          whole link again.
        </p>
      )}
      <Workspace project={view.project} editKey={editKey} apply={apply} />
    </>
  )
}

export function ProjectsPage() {
  const { projectId } = useParams()
  const [searchParams] = useSearchParams()

  if (projectId === undefined) {
    return (
      <main className="notice">
        <p role="alert">This link has no project in it. Check the link and try again.</p>
      </main>
    )
  }
  const editKey = searchParams.get('key')
  return (
    <LoadedProject key={`${projectId}?${editKey}`} projectId={projectId} editKey={editKey} />
  )
}
