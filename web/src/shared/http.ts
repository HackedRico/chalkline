import { z } from 'zod'

const validationProblemSchema = z.object({
  loc: z.array(z.union([z.string(), z.number()])),
  msg: z.string(),
})

const failureBodySchema = z.object({
  detail: z.union([z.string(), z.array(validationProblemSchema)]),
})

type ValidationProblem = z.infer<typeof validationProblemSchema>

const REQUEST_BODY = 'body'
const VALUE_ERROR_PREFIX = /^Value error, /
const SENTENCE_END = /[.!?]$/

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

function asSentence(text: string): string {
  return SENTENCE_END.test(text) ? text : `${text}.`
}

function problemSentence({ loc, msg }: ValidationProblem): string {
  const field = loc
    .filter((part) => part !== REQUEST_BODY)
    .join(' ')
    .replaceAll('_', ' ')
  const problem = asSentence(msg.replace(VALUE_ERROR_PREFIX, ''))
  return field === '' ? problem : `Check ${field}: ${problem}`
}

function validationMessage(problems: ValidationProblem[]): string {
  return ['Chalkline did not accept that.', ...problems.map(problemSentence)].join(' ')
}

function failureMessage(status: number, body: unknown): string {
  const parsed = failureBodySchema.safeParse(body)
  if (!parsed.success) {
    return `Chalkline answered with an error (status ${status}). Try again in a moment.`
  }
  const { detail } = parsed.data
  return typeof detail === 'string' ? detail : validationMessage(detail)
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
