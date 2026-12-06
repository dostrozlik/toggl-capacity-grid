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
