import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { CapacityGrid } from './CapacityGrid'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })
const page = (capacity: number) => Response.json({
  weeks: ['2026-01-05'], next: null,
  people: [{ id: 4, name: 'Dee', weekly_hours: capacity, cells: [{allocated: 45, capacity}] }],
})

it('keeps a failed edit for retry and refreshes the hours after a confirmed save', async () => {
  const request = vi.fn().mockResolvedValueOnce(page(40))
    .mockResolvedValueOnce(new Response(null, {status: 503}))
    .mockResolvedValueOnce(Response.json({id: 4, weekly_hours: 32}))
    .mockResolvedValueOnce(page(32))
  vi.stubGlobal('fetch', request)
  render(<CapacityGrid from="2026-01-05" to="2026-01-11" />)
  await screen.findByText('5 h over')
  fireEvent.click(screen.getByRole('button', {name: 'Edit capacity for Dee'}))
  const input = screen.getByLabelText('Weekly hours for Dee') as HTMLInputElement
  fireEvent.change(input, {target: {value: '32'}})
  fireEvent.click(screen.getByText('Save'))
  await screen.findByRole('alert')
  expect(input.value).toBe('32')
  fireEvent.click(screen.getByText('Save'))
  await screen.findByText('45 / 32 h')
  expect(screen.queryByText('5 h over')).toBeNull()
})

it('moves the selected range by seven calendar days', async () => {
  const request = vi.fn().mockImplementation(() => Promise.resolve(page(40)))
  vi.stubGlobal('fetch', request)
  render(<CapacityGrid from="2025-12-29" to="2026-01-16" />)
  await screen.findByText('Dee')
  fireEvent.click(screen.getByText('Next week'))
  await waitFor(() => expect(String(request.mock.lastCall?.[0])).toContain('from=2026-01-05&to=2026-01-23'))
})

it('reports a committed edit when refreshing the grid fails and retries only the read', async () => {
  const request = vi.fn().mockResolvedValueOnce(page(40))
    .mockResolvedValueOnce(Response.json({ weekly_hours: 40 }))
    .mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(page(40))
  vi.stubGlobal('fetch', request)
  render(<CapacityGrid from="2026-01-05" to="2026-01-11" />)
  fireEvent.click(await screen.findByRole('button', {name: 'Edit capacity for Dee'}))
  fireEvent.click(screen.getByText('Save'))
  expect((await screen.findByRole('alert')).textContent).toContain('Saved, but the grid could not refresh')
  fireEvent.click(screen.getByText('Retry'))
  await screen.findByText('45 / 40 h')
  expect(request.mock.calls.filter(([, options]) => options?.method === 'PATCH')).toHaveLength(1)
})

it('blocks edits above 40 hours and explains that editing affects all weeks', async () => {
  const request = vi.fn().mockResolvedValueOnce(page(40))
  vi.stubGlobal('fetch', request)
  render(<CapacityGrid from="2026-01-05" to="2026-01-11" />)
  fireEvent.click(await screen.findByRole('button', {name: 'Edit capacity for Dee'}))
  const input = screen.getByRole('spinbutton') as HTMLInputElement
  fireEvent.change(input, {target: {value: '40.01'}})
  fireEvent.click(screen.getByText('Save'))
  expect(input.validity.rangeOverflow).toBe(true)
  expect(request).toHaveBeenCalledTimes(1)
  expect(screen.getByRole('spinbutton', {description: /all weeks/i})).toBe(input)
})

it('preserves the scrolled viewport and editing focus during the post-save refresh', async () => {
  let finishRefresh!: (response: Response) => void
  const refresh = new Promise<Response>(resolve => { finishRefresh = resolve })
  const request = vi.fn().mockResolvedValueOnce(page(40))
    .mockResolvedValueOnce(Response.json({ weekly_hours: 32 }))
    .mockReturnValueOnce(refresh)
  vi.stubGlobal('fetch', request)
  render(<CapacityGrid from="2026-01-05" to="2026-01-11" />)
  const viewport = await screen.findByRole('region', {name: 'Capacity table'})
  viewport.scrollTop = 500
  viewport.scrollLeft = 120
  fireEvent.click(screen.getByRole('button', {name: 'Edit capacity for Dee'}))
  fireEvent.change(screen.getByRole('spinbutton'), {target: {value: '32'}})
  fireEvent.click(screen.getByText('Save'))
  await waitFor(() => expect(request).toHaveBeenCalledTimes(3))
  expect(viewport.isConnected).toBe(true)
  finishRefresh(page(32))
  await screen.findByText('45 / 32 h')
  const current = screen.getByRole('region', {name: 'Capacity table'})
  expect([current.scrollTop, current.scrollLeft]).toEqual([500, 120])
  expect(document.activeElement).toBe(screen.getByRole('button', {name: 'Edit capacity for Dee'}))
})

it('shows how far each week is under, at or over capacity', async () => {
  const cases = [
    { delta: -4.25, tone: 'under-more', label: '4.25 h under' },
    { delta: -4, tone: 'under', label: '4 h under' },
    { delta: -0.5, tone: 'under', label: '0.5 h under' },
    { delta: 0, tone: 'balanced', label: 'At capacity' },
    { delta: 0.5, tone: 'over', label: '0.5 h over' },
    { delta: 4, tone: 'over', label: '4 h over' },
    { delta: 4.25, tone: 'over-8', label: '4.25 h over' },
    { delta: 8, tone: 'over-8', label: '8 h over' },
    { delta: 12, tone: 'over-12', label: '12 h over' },
    { delta: 16, tone: 'over-16', label: '16 h over' },
    { delta: 20, tone: 'over-high', label: '20 h over' },
  ]
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({
    weeks: ['2026-01-05'], next: null,
    people: cases.map(({delta}, id) => ({
      id, name: String(id), weekly_hours: 32, cells: [{allocated: 32 + delta, capacity: 32}],
    })),
  })))
  render(<CapacityGrid from="2026-01-05" to="2026-01-11" />)
  await screen.findByRole('table')
  for (const {tone, label} of cases) {
    expect(screen.getByText(label).closest('td')?.classList.contains(tone)).toBe(true)
  }
})

it('labels a partial week across New Year with its full Monday–Sunday date range', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({
    weeks: ['2025-12-29'], next: null,
    people: [{ id: 1, name: 'Ana', weekly_hours: 40, cells: [{allocated: 16, capacity: 16}] }],
  })))
  render(<CapacityGrid from="2025-12-31" to="2026-01-01" />)
  await screen.findByRole('columnheader', {name: '2025-12-29 - 2026-01-04'})
})
