import { afterEach, expect, test, vi } from 'vitest'
import { HttpError, requestJson } from './http.ts'

const QUESTIONS_PATH = '/api/projects/p_x/lines/l_y/questions'

function apiAnswers(body: string, status: number) {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(body, { status })))
}

async function failureOf(request: Promise<unknown>): Promise<HttpError> {
  const failure: unknown = await request.catch((error: unknown) => error)
  if (!(failure instanceof HttpError)) throw new Error('The request did not fail.')
  return failure
}

afterEach(() => {
  vi.unstubAllGlobals()
})

test('a plain detail from the API is the message', async () => {
  apiAnswers(JSON.stringify({ detail: 'Project p_x not found, check the project id.' }), 404)

  const failure = await failureOf(requestJson('/api/projects/p_x'))

  expect(failure.message).toBe('Project p_x not found, check the project id.')
  expect(failure.status).toBe(404)
})

test('a request the API turns down for its fields shows the sentence the API wrote', async () => {
  const detail = 'Only included lines take a price, set `price_cents` to null.'
  apiAnswers(JSON.stringify({ detail }), 422)

  const failure = await failureOf(requestJson(QUESTIONS_PATH, { method: 'POST' }))

  expect(failure.message).toBe(detail)
  expect(failure.status).toBe(422)
})

test('a failure with no readable body never shows the request line', async () => {
  apiAnswers('Internal Server Error', 500)

  const failure = await failureOf(requestJson(QUESTIONS_PATH, { method: 'POST' }))

  expect(failure.message).toBe('Chalkline answered with an error (status 500). Try again in a moment.')
  expect(failure.message).not.toContain(QUESTIONS_PATH)
  expect(failure.message).not.toContain('POST')
})
