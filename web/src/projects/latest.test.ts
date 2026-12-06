import { expect, test } from 'vitest'
import { latestOf } from './latest.ts'
import { sampleLine, sampleProject } from './sampleProject.ts'
import type { Question } from './schemas.ts'

const QUESTION: Question = {
  id: 'q_1',
  author: 'customer',
  text: 'Is paint included?',
  created_at: '2026-12-05T21:40:00Z',
}

test('a higher revision replaces the project on screen', () => {
  const shown = sampleProject({ revision: 2 })
  const arrived = sampleProject({ revision: 3, lines: [] })

  expect(latestOf(shown, arrived)).toBe(arrived)
})

test('a lower revision never replaces the project on screen, whatever else it holds', () => {
  const shown = sampleProject({ revision: 3, lines: [] })
  const arrived = sampleProject({
    revision: 2,
    agreed_at: '2026-12-05T22:00:00Z',
    lines: [sampleLine({ questions: [QUESTION] })],
  })

  expect(latestOf(shown, arrived)).toBe(shown)
})

test('at the same revision the copy with fewer questions is the older one', () => {
  const asked = sampleProject({ lines: [sampleLine({ questions: [QUESTION] })] })
  const before = sampleProject()

  expect(latestOf(asked, before)).toBe(asked)
  expect(latestOf(before, asked)).toBe(asked)
})

test('at the same revision the copy without the agreement is the older one', () => {
  const agreed = sampleProject({ agreed_at: '2026-12-05T22:00:00Z' })
  const before = sampleProject()

  expect(latestOf(agreed, before)).toBe(agreed)
  expect(latestOf(before, agreed)).toBe(agreed)
})

test('at the same revision a later agreement replaces an earlier one', () => {
  const first = sampleProject({ agreed_at: '2026-12-05T22:00:00Z' })
  const again = sampleProject({ agreed_at: '2026-12-05T22:00:00.250000Z' })

  expect(latestOf(first, again)).toBe(again)
  expect(latestOf(again, first)).toBe(again)
})

test('a copy that is no older replaces the one on screen', () => {
  const shown = sampleProject()
  const arrived = sampleProject()

  expect(latestOf(shown, arrived)).toBe(arrived)
})
