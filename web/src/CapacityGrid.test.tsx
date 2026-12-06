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
    .mockResolvedValueOnce(Response.json({id: 4, weekly_hours: 50}))
    .mockResolvedValueOnce(page(50))
  vi.stubGlobal('fetch', request)
  render(<CapacityGrid from="2026-01-05" to="2026-01-11" />)
  await screen.findByText('5 h over')
  fireEvent.click(screen.getByRole('button', {name: 'Edit capacity for Dee'}))
  const input = screen.getByLabelText('Weekly hours for Dee') as HTMLInputElement
  fireEvent.change(input, {target: {value: '50'}})
  fireEvent.click(screen.getByText('Save'))
  await screen.findByRole('alert')
  expect(input.value).toBe('50')
  fireEvent.click(screen.getByText('Save'))
  await screen.findByText('45 / 50 h')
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
