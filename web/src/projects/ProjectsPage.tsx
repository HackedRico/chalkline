import { useEffect } from 'react'
import { useParams, useSearchParams } from 'react-router'
import type { ProjectAccess } from './links.ts'
import { rememberJob } from './recentJobs.ts'
import { useProject } from './useProject.ts'
import { Workspace } from './Workspace.tsx'
import './projects.css'

function LoadedProject({ projectId, editKey }: ProjectAccess) {
  const { project, failure, offline, apply, dismissFailure } = useProject({ projectId, editKey })
  const title = project?.title
  const address = project?.building.address
  const canEdit = project?.can_edit === true

  useEffect(() => {
    if (canEdit && editKey !== null && title !== undefined && address !== undefined) {
      rememberJob({ id: projectId, editKey, title, address })
    }
  }, [canEdit, projectId, editKey, title, address])

  if (project === null) {
    return (
      <main className="notice">
        {failure === null ? (
          <p>Opening the project.</p>
        ) : (
          <p role="alert">{`This project could not be opened. ${failure}`}</p>
        )}
      </main>
    )
  }

  return (
    <>
      {failure !== null && (
        <p className="failure" role="alert">
          {`That did not save. ${failure}`}
          <button type="button" className="link" onClick={dismissFailure}>
            Dismiss
          </button>
        </p>
      )}
      {failure === null && offline && (
        <p className="failure" role="status">
          No connection to Dry Fit right now. What you see may be out of date.
        </p>
      )}
      {failure === null && !offline && editKey !== null && !canEdit && (
        <p className="failure" role="status">
          This edit link is not complete, so you can view the scope but not change it. Copy the
          whole link again.
        </p>
      )}
      <Workspace project={project} editKey={editKey} apply={apply} />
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
  return <LoadedProject key={projectId} projectId={projectId} editKey={searchParams.get('key')} />
}
