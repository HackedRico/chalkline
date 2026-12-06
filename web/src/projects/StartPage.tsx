import { useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { nearFrom, type LonLat } from '../buildings/index.ts'
import { messageOf } from '../shared/http.ts'
import { displayAddress } from './address.ts'
import { createProject } from './api.ts'
import { contractorPath } from './links.ts'
import { PickBuildingDialog, type Miss } from './PickBuildingDialog.tsx'
import { recentJobs } from './recentJobs.ts'
import { StartStory } from './StartStory.tsx'
import './projects.css'
import './StartPage.css'

const LOOKUP_STEPS = [
  'The US Census matches the address.',
  'OpenStreetMap gives the outline of the building.',
  'The Maryland property record gives the floors and the year built.',
]

const SAMPLE = { address: '7403 Dartmouth Ave, College Park, MD', title: 'Trim and porch repair' }

function whatIsMissing(address: string, title: string): string | null {
  if (address.trim() === '') return 'Type the address of the job.'
  if (title.trim() === '') return 'Say what the job is, such as trim repair.'
  return null
}

export function StartPage() {
  const navigate = useNavigate()
  const [address, setAddress] = useState('')
  const [title, setTitle] = useState('')
  const [contractorName, setContractorName] = useState('')
  const [customerName, setCustomerName] = useState('')
  const [finding, setFinding] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [miss, setMiss] = useState<Miss | null>(null)
  const [jobs] = useState(recentJobs)
  const addressInput = useRef<HTMLInputElement>(null)

  async function start(event: FormEvent) {
    event.preventDefault()
    const missing = whatIsMissing(address, title)
    if (missing !== null) {
      setFailure(missing)
      return
    }
    await build()
  }

  async function build(picked?: LonLat) {
    setFinding(true)
    setFailure(null)
    try {
      const project = await createProject({
        address: address.trim(),
        title: title.trim(),
        contractor_name: contractorName.trim(),
        customer_name: customerName.trim(),
        picked,
      })
      await navigate(contractorPath(project.id, project.edit_key))
    } catch (error) {
      const near = picked === undefined ? nearFrom(error) : null
      if (near === null) setFailure(messageOf(error))
      else setMiss({ near, message: messageOf(error) })
      setFinding(false)
    }
  }

  function closePicker() {
    setMiss(null)
    setFailure(null)
  }

  function useSample() {
    setAddress(SAMPLE.address)
    setTitle(SAMPLE.title)
  }

  return (
    <main className="start">
      <header className="start-top">
        <span className="wordmark">
          <span className="wordmark-tape" aria-hidden="true" />
          Chalkline
        </span>
        <a href="#how">How a job goes</a>
      </header>
      <section className="start-hero">
        <h1>See the job on the building before anyone signs</h1>
        <div className="start-pitch">
          <p className="start-lede">
            Chalkline draws your customer's building in 3D from public records. You pin each line of
            the quote to the spot it is for, and your customer sees what the price covers and what
            it does not.
          </p>
          <form className="start-form" onSubmit={start}>
            <label className="field">
              <span>Address of the job</span>
              <input
                ref={addressInput}
                value={address}
                onChange={(event) => setAddress(event.target.value)}
                placeholder="7403 Dartmouth Ave, College Park, MD"
                autoComplete="street-address"
                required
                autoFocus
              />
            </label>
            <label className="field">
              <span>What is the job?</span>
              <input
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Trim repair, kitchen remodel, new roof"
                required
              />
            </label>
            <details className="start-names">
              <summary>Add your company and the customer's name</summary>
              <div className="field-row">
                <label className="field">
                  <span>Your company</span>
                  <input
                    value={contractorName}
                    onChange={(event) => setContractorName(event.target.value)}
                  />
                </label>
                <label className="field">
                  <span>Customer name</span>
                  <input
                    value={customerName}
                    onChange={(event) => setCustomerName(event.target.value)}
                  />
                </label>
              </div>
            </details>
            {failure !== null && miss === null && <p role="alert">{failure}</p>}
            <button type="submit" className="button button-primary button-big" disabled={finding}>
              {finding ? 'Building the model' : 'Build the model'}
            </button>
            {finding && miss === null && (
              <div className="start-progress" role="status">
                <span className="start-progress-bar" aria-hidden="true" />
                <p>This can take up to a minute. Chalkline is reading public records:</p>
                <ul>
                  {LOOKUP_STEPS.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ul>
              </div>
            )}
            <button type="button" className="link" onClick={useSample}>
              Fill in a sample address
            </button>
          </form>
          {jobs.length > 0 && (
            <section className="start-jobs">
              <h2>Your recent jobs</h2>
              <ul>
                {jobs.map((job) => (
                  <li key={job.id}>
                    <a href={contractorPath(job.id, job.editKey)}>{job.title}</a>
                    <span>{displayAddress(job.address)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
        <figure className="start-shot">
          <img
            src="/sample-job.jpg"
            alt="A two story house as a 3D model with numbered pins on the walls, beside a list of work with prices that add up to $1,550"
          />
          <figcaption>
            A real address in College Park. Blue pins are in the price, dashed pins are not.
          </figcaption>
        </figure>
      </section>
      <StartStory onStart={() => addressInput.current?.focus()} />
      {miss !== null && (
        <PickBuildingDialog
          miss={miss}
          finding={finding}
          failure={failure}
          onBuild={(picked) => void build(picked)}
          onClose={closePicker}
        />
      )}
    </main>
  )
}
