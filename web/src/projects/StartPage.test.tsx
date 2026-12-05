import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { sampleProject } from './sampleProject.ts'
import { StartPage } from './StartPage.tsx'

function openStartPage() {
  render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<StartPage />} />
        <Route path="/p/:projectId" element={<p>The project workspace</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

async function fillAndSubmit() {
  await userEvent.type(screen.getByLabelText('Address of the job'), '7400 Baltimore Ave')
  await userEvent.type(screen.getByLabelText('What is the job?'), 'Trim repair')
  await userEvent.click(screen.getByRole('button', { name: 'Build the model' }))
}

beforeEach(() => {
  window.localStorage.clear()
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

test('an address and a job title open the new project', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(new Response(JSON.stringify(sampleProject()), { status: 201 })),
  )
  openStartPage()

  await fillAndSubmit()

  expect(await screen.findByText('The project workspace')).toBeDefined()
})

test('an address no source can match shows what to check', async () => {
  const detail = 'No building matched. Check the street number and city.'
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(new Response(JSON.stringify({ detail }), { status: 422 })),
  )
  openStartPage()

  await fillAndSubmit()

  expect((await screen.findByRole('alert')).textContent).toBe(detail)
  expect(screen.getByRole('button', { name: 'Build the model' })).toBeDefined()
})

test('lists the jobs this browser opened before', () => {
  window.localStorage.setItem(
    'dryfit.recentJobs',
    JSON.stringify([{ id: 'p_9', title: 'Kitchen remodel', address: '12 MAIN ST, LAUREL, MD, 20707' }]),
  )

  openStartPage()

  expect(screen.getByRole('link', { name: 'Kitchen remodel' }).getAttribute('href')).toBe('/p/p_9')
  expect(screen.getByText('12 Main St, Laurel, MD 20707')).toBeDefined()
})
