import { useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { nearFrom, type LonLat } from '../buildings/index.ts'
import { messageOf } from '../shared/http.ts'
import { displayAddress } from './address.ts'
import { createProject } from './api.ts'
import { contractorPath } from './links.ts'
import { PickBuildingDialog, type Miss } from './PickBuildingDialog.tsx'
import { forgetJob, recentJobs } from './recentJobs.ts'
import { SAMPLE_JOB_TITLE } from './sampleJob.ts'
import { StartDemo } from './StartDemo.tsx'
import { StartStory } from './StartStory.tsx'
import { Wordmark } from './Wordmark.tsx'
import './StartPage.css'

const LOOKUP_STEPS = [
  'The US Census matches the address.',
  'OpenStreetMap or the USA Structures map from FEMA gives the outline and the height.',
  'Roads from OpenStreetMap or the Census show which side faces the street.',
  'In Maryland, the property record gives the floors and the year built.',
]

const SAMPLE_ADDRESS = '7403 Dartmouth Ave, College Park, MD'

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
  const [jobs, setJobs] = useState(recentJobs)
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
    setAddress(SAMPLE_ADDRESS)
    setTitle(SAMPLE_JOB_TITLE)
  }

  return (
    <main className="start">
      <header className="start-top">
        <Wordmark />
        <nav aria-label="On this page">
          <a className="tap-target" href="#why">Why</a>
          <a className="tap-target" href="#how">How a job goes</a>
          <a className="tap-target" href="#questions">Questions</a>
        </nav>
      </header>
      <section className="start-hero">
        <div className="start-pitch">
          <h1>Put your quote on the customer's house</h1>
          <p className="start-lede">
            Type the address of the job and Chalkline draws the building in 3D from public records.
            Pin each line of your quote to the spot it covers, then send your customer a link to the
            same model. You both see what the price pays for before anyone signs.
          </p>
          <form className="start-form" onSubmit={start}>
            <label className="field">
              <span>Address of the job</span>
              <input
                ref={addressInput}
                value={address}
                onChange={(event) => setAddress(event.target.value)}
                placeholder={SAMPLE_ADDRESS}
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
              <summary className="tap-target">Add your company and the customer's name</summary>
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
            {failure !== null && miss === null && <p className="problem" role="alert">{failure}</p>}
            <div className="start-submit">
              <button type="submit" className="button button-primary button-big" disabled={finding}>
                {finding ? 'Building the model' : 'Build the model'}
              </button>
              <button type="button" className="link" onClick={useSample}>
                Fill in a sample address
              </button>
            </div>
            {finding && miss === null && (
              <div className="start-progress" role="status">
                <span className="start-progress-bar" aria-hidden="true" />
                <p>This usually takes a few seconds. Chalkline is reading public records:</p>
                <ul>
                  {LOOKUP_STEPS.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ul>
              </div>
            )}
          </form>
          {jobs.length > 0 && (
            <section className="start-jobs">
              <h2>Your recent jobs</h2>
              <p>
                Each one opens with editing on. Remove a job before you hand this device to a
                customer.
              </p>
              <ul>
                {jobs.map((job) => (
                  <li key={job.id}>
                    <a href={contractorPath(job.id, job.editKey)}>{job.title}</a>
                    <span>{displayAddress(job.address)}</span>
                    <button
                      type="button"
                      className="link"
                      aria-label={`Remove ${job.title} from this list`}
                      onClick={() => setJobs(forgetJob(job.id))}
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
        <StartDemo />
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
