import { z } from 'zod'

const failureBodySchema = z.object({ detail: z.string() })

export class HttpError extends Error {
  readonly status: number
  readonly body: unknown

  constructor(message: string, status: number, body: unknown = null) {
    super(message)
    this.name = 'HttpError'
    this.status = status
    this.body = body
  }
}

function failureMessage(status: number, body: unknown): string {
  const parsed = failureBodySchema.safeParse(body)
  return parsed.success
    ? parsed.data.detail
    : `Chalkline answered with an error (status ${status}). Try again in a moment.`
}

export async function requestJson(path: string, init?: RequestInit): Promise<unknown> {
  const response = await fetch(path, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  })
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null)
    throw new HttpError(failureMessage(response.status, body), response.status, body)
  }
  return response.json()
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
