import { useEffect } from 'react'
import { useParams, useSearchParams } from 'react-router'
import { rememberJob } from './recentJobs.ts'
import type { Role } from './schemas.ts'
import { useProject } from './useProject.ts'
import { Workspace } from './Workspace.tsx'
import './projects.css'

function roleFrom(searchParams: URLSearchParams): Role {
  return searchParams.get('as') === 'customer' ? 'customer' : 'contractor'
}

function LoadedProject({ projectId, role }: { projectId: string; role: Role }) {
  const { project, failure, offline, apply, dismissFailure } = useProject(projectId)
  const title = project?.title
  const address = project?.building.address

  useEffect(() => {
    if (role === 'contractor' && title !== undefined && address !== undefined) {
      rememberJob({ id: projectId, title, address })
    }
  }, [role, projectId, title, address])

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
      <Workspace project={project} role={role} apply={apply} />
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
  return <LoadedProject key={projectId} projectId={projectId} role={roleFrom(searchParams)} />
}
