import { z } from 'zod'

const STORAGE_KEY = 'chalkline.recentJobs'
const KEPT_JOBS = 6

const jobSchema = z.object({
  id: z.string(),
  editKey: z.string(),
  title: z.string(),
  address: z.string(),
})
const jobsSchema = z.array(jobSchema)

export type RecentJob = z.infer<typeof jobSchema>

function storedText(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY)
  } catch {
    return null
  }
}

function parsedJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

export function recentJobs(): RecentJob[] {
  const text = storedText()
  if (text === null) return []
  const parsed = jobsSchema.safeParse(parsedJson(text))
  return parsed.success ? parsed.data : []
}

export function rememberJob(job: RecentJob): void {
  const others = recentJobs().filter((kept) => kept.id !== job.id)
  const jobs = [job, ...others].slice(0, KEPT_JOBS)
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(jobs))
  } catch {
    return
  }
}
