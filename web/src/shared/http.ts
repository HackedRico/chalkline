import { z } from 'zod'

const failureBodySchema = z.object({ detail: z.string() })

export class HttpError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'HttpError'
    this.status = status
  }
}

async function failureMessage(response: Response, fallback: string): Promise<string> {
  const body: unknown = await response.json().catch(() => null)
  const parsed = failureBodySchema.safeParse(body)
  return parsed.success ? parsed.data.detail : fallback
}

export async function requestJson(path: string, init?: RequestInit): Promise<unknown> {
  const response = await fetch(path, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  })
  if (!response.ok) {
    const fallback = `${init?.method ?? 'GET'} ${path} failed with status ${response.status}`
    throw new HttpError(await failureMessage(response, fallback), response.status)
  }
  return response.json()
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
