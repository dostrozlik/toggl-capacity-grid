import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { CapacityGrid } from './CapacityGrid'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })
const page = (capacity: number) => Response.json({
  weeks: ['2026-01-05'], next: null, page: 1, total_pages: 1,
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
  const error = await screen.findByRole('alert')
  expect(input.closest('form')?.contains(error)).toBe(true)
  expect(error.textContent).toContain('Select Save to try again')
  expect(input.value).toBe('32')
  fireEvent.click(screen.getByText('Save'))
  await screen.findByText('45 / 32 h')
  expect(screen.queryByText('5 h over')).toBeNull()
  const confirmation = screen.getByRole('status')
  expect(confirmation.textContent).toContain('Weekly hours saved')
  expect(confirmation.textContent).toContain('Dee · 32 h/week')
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
  const input = screen.getByRole('spinbutton', {name: 'Weekly hours for Dee'}) as HTMLInputElement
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
  fireEvent.change(screen.getByRole('spinbutton', {name: 'Weekly hours for Dee'}), {target: {value: '32'}})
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
    weeks: ['2026-01-05'], next: null, page: 1, total_pages: 1,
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

it.each([
  {
    from: '2025-12-10', to: '2025-12-12', weeks: ['2025-12-08'],
    labels: ['2025-12-10 - 2025-12-12'],
  },
  {
    from: '2025-12-28', to: '2026-01-05', weeks: ['2025-12-22', '2025-12-29', '2026-01-05'],
    labels: ['2025-12-28 - 2025-12-28', '2025-12-29 - 2026-01-04', '2026-01-05 - 2026-01-05'],
  },
])('labels only the selected dates from $from to $to and sorts by the underlying week', async ({ from, to, weeks, labels }) => {
  const request = vi.fn().mockImplementation(async () => Response.json({
    weeks, page: 1, total_pages: 1,
    people: [{ id: 1, name: 'Ana', weekly_hours: 40, cells: weeks.map(() => ({ allocated: 0, capacity: 0 })) }],
  }))
  vi.stubGlobal('fetch', request)
  render(<CapacityGrid from={from} to={to} />)
  await screen.findByText('Ana')
  for (const label of labels) expect(screen.getByRole('columnheader', {name: label})).toBeTruthy()
  fireEvent.click(screen.getByRole('button', {name: labels[0]}))
  await waitFor(() => expect(request.mock.lastCall?.[0]).toContain('week=' + weeks[0]))
})

it('sorts from page one, reverses direction, and retains the sort on week navigation', async () => {
  const request = vi.fn().mockImplementation(async (url: string) => {
    const data = await page(40).json()
    return Response.json({ ...data, page: Number(new URL(url, 'http://localhost').searchParams.get('page')), total_pages: 10 })
  })
  vi.stubGlobal('fetch', request)
  render(<CapacityGrid from="2026-01-05" to="2026-01-11" />)
  await screen.findByText('Dee')
  fireEvent.click(screen.getByText('Next people'))
  await screen.findByText('Dee')
  for (const [label, order, direction] of [
    ['Person', '-name', 'descending'], ['Person', 'name', 'ascending'],
    ['Weekly hours', 'weekly_hours', 'ascending'], ['Weekly hours', '-weekly_hours', 'descending'],
  ]) {
    fireEvent.click(screen.getByRole('button', {name: label}))
    await screen.findByText('Dee')
    const params = new URL(String(request.mock.lastCall?.[0]), 'http://localhost').searchParams
    expect(params.get('sort')).toBe(order)
    expect(params.get('page')).toBe('1')
    expect(screen.getByRole('columnheader', {name: label}).getAttribute('aria-sort')).toBe(direction)
  }
  fireEvent.click(screen.getByText('Next week'))
  await screen.findByText('Dee')
  expect(String(request.mock.lastCall?.[0])).toContain('sort=-weekly_hours')
})

it('jumps directly to the entered page and continues navigating from there', async () => {
  const request = vi.fn().mockImplementation(async (url: string) => {
    const current = Number(new URL(url, 'http://localhost').searchParams.get('page'))
    const data = await page(40).json()
    return Response.json({ ...data, page: current, total_pages: 10 })
  })
  vi.stubGlobal('fetch', request)
  render(<CapacityGrid from="2026-01-05" to="2026-01-11" />)
  await screen.findByText('Dee')
  fireEvent.change(screen.getByRole('spinbutton', {name: 'Page'}), {target: {value: '8'}})
  fireEvent.click(screen.getByRole('button', {name: 'Go'}))
  await screen.findByText('Dee')
  expect(request.mock.calls).toHaveLength(2)
  expect(request.mock.lastCall?.[0]).toContain('page=8')
  fireEvent.click(screen.getByText('Previous people'))
  await screen.findByText('Dee')
  expect(request.mock.lastCall?.[0]).toContain('page=7')
})

it('sorts by the chosen week’s status, most overbooked first, and reverses it', async () => {
  const request = vi.fn().mockImplementation(async (_url: string) => page(40))
  vi.stubGlobal('fetch', request)
  render(<CapacityGrid from="2026-01-05" to="2026-01-11" />)
  for (const [sort, direction] of [['-status', 'descending'], ['status', 'ascending']]) {
    fireEvent.click(await screen.findByRole('button', {name: '2026-01-05 - 2026-01-11'}))
    await screen.findByText('Dee')
    const params = new URL(String(request.mock.lastCall?.[0]), 'http://localhost').searchParams
    expect(params.get('week')).toBe('2026-01-05')
    expect(params.get('sort')).toBe(sort)
    expect(screen.getByRole('columnheader', {name: '2026-01-05 - 2026-01-11'}).getAttribute('aria-sort')).toBe(direction)
  }
})

it('keeps the displayed sort accurate if loading a new order fails', async () => {
  const request = vi.fn().mockResolvedValueOnce(page(40)).mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(page(40))
  vi.stubGlobal('fetch', request)
  render(<CapacityGrid from="2026-01-05" to="2026-01-11" />)
  fireEvent.click(await screen.findByRole('button', {name: 'Person'}))
  await screen.findByRole('alert')
  expect(screen.getByRole('columnheader', {name: 'Person'}).getAttribute('aria-sort')).toBe('ascending')
  fireEvent.click(screen.getByText('Retry'))
  await waitFor(() => expect(screen.getByRole('columnheader', {name: 'Person'}).getAttribute('aria-sort')).toBe('descending'))
})

it('resets an unsubmitted page number when sorting the roster', async () => {
  vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => Response.json({
    ...await page(40).json(), total_pages: 10,
  })))
  render(<CapacityGrid from="2026-01-05" to="2026-01-11" />)
  await screen.findByText('Dee')
  fireEvent.change(screen.getByRole('spinbutton', {name: 'Page'}), {target: {value: '8'}})
  fireEvent.click(screen.getByRole('button', {name: 'Person'}))
  await waitFor(() => expect(screen.getByRole('columnheader', {name: 'Person'}).getAttribute('aria-sort')).toBe('descending'))
  expect((screen.getByRole('spinbutton', {name: 'Page'}) as HTMLInputElement).value).toBe('1')
})

it('reverses a requested sort when clicked again before the response arrives', async () => {
  const request = vi.fn().mockResolvedValueOnce(page(40)).mockImplementationOnce(() => new Promise(() => {}))
    .mockResolvedValueOnce(page(40))
  vi.stubGlobal('fetch', request)
  render(<CapacityGrid from="2026-01-05" to="2026-01-11" />)
  const heading = await screen.findByRole('button', {name: 'Weekly hours'})
  fireEvent.click(heading)
  fireEvent.click(heading)
  await waitFor(() => expect(screen.getByRole('columnheader', {name: 'Weekly hours'}).getAttribute('aria-sort')).toBe('descending'))
})

it('opens both date pickers Monday-first and applies a Saturday–Sunday range', async () => {
  const request = vi.fn().mockImplementation(async () => page(40))
  vi.stubGlobal('fetch', request)
  render(<CapacityGrid from="2026-01-05" to="2026-01-16" />)
  await screen.findByText('Dee')
  for (const [label, day, column] of [['From', '10', 5], ['To', '11', 6]] as const) {
    fireEvent.click(within(screen.getByRole('group', {name: label})).getByRole('button'))
    const calendar = within(await screen.findByRole('dialog'))
    expect(calendar.getAllByRole('columnheader', {hidden: true}).map(th => th.textContent)).toEqual(
      ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'])
    const date = calendar.getByText(day)
    expect(date.closest('td')?.cellIndex).toBe(column)
    fireEvent.click(date)
  }
  expect(request).toHaveBeenCalledTimes(1)
  fireEvent.click(screen.getByText('Apply range'))
  await waitFor(() => expect(request.mock.lastCall?.[0]).toContain('from=2026-01-10&to=2026-01-11'))
})

it.each([
  {from: '0001-01-01', to: '0001-01-07', week: '0001-01-01', direction: 'Previous'},
  {from: '9999-12-27', to: '9999-12-31', week: '9999-12-27', direction: 'Next'},
])('stops $direction week at the supported calendar boundary', async ({from, to, week, direction}) => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({
    weeks: [week], page: 1, total_pages: 1,
    people: [{id: 1, name: 'Ana', weekly_hours: 40, cells: [{allocated: 0, capacity: 40}]}],
  })))
  render(<CapacityGrid from={from} to={to} />)
  await screen.findByText('Ana')
  expect((screen.getByRole('button', {name: direction + ' week'}) as HTMLButtonElement).disabled).toBe(true)
  expect(screen.getByRole('columnheader', {name: from + ' - ' + to})).toBeTruthy()
})

it('opens the roster in ascending name order', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(page(40)))
  render(<CapacityGrid from="2026-01-05" to="2026-01-11" />)
  await screen.findByText('Dee')
  expect(screen.getByRole('columnheader', {name: 'Person'}).getAttribute('aria-sort')).toBe('ascending')
})
