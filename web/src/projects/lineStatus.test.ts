import { expect, test } from 'vitest'
import { groupByStatus, numberLines } from './lineStatus.ts'
import { sampleLine } from './sampleProject.ts'

test('groups lines as in the price, not in the price, then already done', () => {
  const done = sampleLine({ id: 'l_1', status: 'done', price_cents: null })
  const included = sampleLine({ id: 'l_2', status: 'included' })
  const excluded = sampleLine({ id: 'l_3', status: 'excluded', price_cents: null })

  expect(groupByStatus([done, included, excluded])).toEqual([
    { status: 'included', lines: [included] },
    { status: 'excluded', lines: [excluded] },
    { status: 'done', lines: [done] },
  ])
})

test('numbers lines from the top of the grouped list down', () => {
  const done = sampleLine({ id: 'l_1', status: 'done', price_cents: null })
  const included = sampleLine({ id: 'l_2', status: 'included' })

  expect([...numberLines([done, included])]).toEqual([
    ['l_2', 1],
    ['l_1', 2],
  ])
})
