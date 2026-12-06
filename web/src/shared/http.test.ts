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

test('a list of validation problems becomes a sentence that names each field', async () => {
  const detail = [
    {
      type: 'string_too_short',
      loc: ['body', 'text'],
      msg: 'String should have at least 1 character',
      input: '',
      ctx: { min_length: 1 },
    },
    { type: 'greater_than', loc: ['body', 'width_m'], msg: 'Input should be greater than 0' },
  ]
  apiAnswers(JSON.stringify({ detail }), 422)

  const failure = await failureOf(requestJson(QUESTIONS_PATH, { method: 'POST' }))

  expect(failure.message).toBe(
    'Chalkline did not accept that. Check text: String should have at least 1 character. Check width m: Input should be greater than 0.',
  )
})

test('a validation problem about the whole request reads as its own sentence', async () => {
  const msg = 'Value error, Only included lines take a price, set `price_cents` to null.'
  apiAnswers(JSON.stringify({ detail: [{ type: 'value_error', loc: ['body'], msg }] }), 422)

  const failure = await failureOf(requestJson(QUESTIONS_PATH, { method: 'POST' }))

  expect(failure.message).toBe(
    'Chalkline did not accept that. Only included lines take a price, set `price_cents` to null.',
  )
})

test('a failure with no readable body never shows the request line', async () => {
  apiAnswers('Internal Server Error', 500)

  const failure = await failureOf(requestJson(QUESTIONS_PATH, { method: 'POST' }))

  expect(failure.message).toBe('Chalkline answered with an error (status 500). Try again in a moment.')
  expect(failure.message).not.toContain(QUESTIONS_PATH)
  expect(failure.message).not.toContain('POST')
})
