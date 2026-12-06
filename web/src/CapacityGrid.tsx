import { useEffect, useRef, useState } from 'react'
import { RangeDatePicker } from './RangeDatePicker'
import { WeeklyHoursEditor } from './WeeklyHoursEditor'

type Range = { from: string; to: string }
type Cell = { allocated: number; capacity: number }
type Person = { id: number; name: string; weekly_hours: number; cells: Cell[] }
type Page = { weeks: string[]; people: Person[]; page: number; total_pages: number }

function shiftDay(day: string, delta: number) {
  const date = new Date(day + 'T00:00:00Z')
  date.setUTCDate(date.getUTCDate() + delta)
  if (date.getUTCFullYear() < 1 || date.getUTCFullYear() > 9999) return null
  return date.toISOString().slice(0, 10)
}

function shiftedWeek(range: Range, days: number) {
  const from = shiftDay(range.from, days)
  const to = shiftDay(range.to, days)
  return from && to ? { from, to } : null
}

function weekLabel(monday: string, range: Range) {
  const sunday = shiftDay(monday, 6) ?? range.to
  const first = monday < range.from ? range.from : monday
  const last = sunday > range.to ? range.to : sunday
  return first + ' - ' + last
}

function capacityTone(delta: number) {
  if (delta < -4) return 'under-more'
  if (delta < 0) return 'under'
  if (delta === 0) return 'balanced'
  if (delta <= 4) return 'over'
  if (delta <= 8) return 'over-8'
  if (delta <= 12) return 'over-12'
  if (delta <= 16) return 'over-16'
  return 'over-high'
}

function WeekCell({ allocated, capacity }: Cell) {
  const delta = Number((allocated - capacity).toPrecision(12))
  const status = delta === 0 ? 'At capacity' : `${Math.abs(delta)} h ${delta > 0 ? 'over' : 'under'}`
  return <td className={`week-cell ${capacityTone(delta)}`}>
    <span>{allocated} / {capacity} h</span>
    <strong>{status}</strong>
  </td>
}

type Sort = { column: 'name' | 'weekly_hours' | 'status'; descending: boolean; week?: string }

function SortHeader({ label, active, onSort, disabled, hint }: {
  label: string; active?: Sort; onSort: () => void; disabled: boolean; hint: string
}) {
  const direction = active && (active.descending ? 'descending' : 'ascending')
  return <th scope="col" aria-sort={direction}>
    <button type="button" className="sort" title={hint} disabled={disabled} onClick={onSort}>
      {label} <span aria-hidden="true">{active ? (active.descending ? '↓' : '↑') : '↕'}</span>
    </button>
  </th>
}

export function CapacityGrid(initial: Range) {
  const [range, setRange] = useState(initial)
  const [draft, setDraft] = useState(initial)
  const [pageNumber, setPageNumber] = useState(1)
  const [pageDraft, setPageDraft] = useState('1')
  const [sort, setSort] = useState<Sort>()
  const [revision, setRevision] = useState(0)
  const [editing, setEditing] = useState<number | null>(null)
  const [saved, setSaved] = useState(false)
  const [page, setPage] = useState<(Page & { sort?: Sort }) | null>(null)
  const [failed, setFailed] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const focusPerson = useRef<number | null>(null)
  const viewport = useRef<HTMLDivElement>(null)
  const currentPage = page?.page ?? pageNumber
  useEffect(() => {
    const controller = new AbortController()
    setFailed(false)
    async function load() {
      const params = new URLSearchParams({ ...range, page: String(pageNumber) })
      if (sort) {
        params.set('sort', (sort.descending ? '-' : '') + sort.column)
        if (sort.week) params.set('week', sort.week)
      }
      const response = await fetch('/api/capacity?' + params, { signal: controller.signal })
      if (!response.ok) throw new Error('Capacity request failed')
      const data: Page = await response.json()
      if (!controller.signal.aborted) {
        setPage({ ...data, sort })
        setPageDraft(String(data.page))
        setRefreshing(false)
      }
    }
    load().catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [range, pageNumber, sort, revision])

  function showPage(next: number) {
    setPageNumber(next)
    if (viewport.current) viewport.current.scrollTop = 0
    setFailed(false)
    setSaved(false)
    setRefreshing(true)
  }
  function finishEditing(id: number) {
    focusPerson.current = id
    setEditing(null)
  }
  function showRange(next: Range) {
    if (currentPage === 1 && next.from === range.from && next.to === range.to) return
    setRange(next)
    setDraft(next)
    if (sort?.week && (sort.week > next.to || (shiftDay(sort.week, 6) ?? next.to) < next.from)) setSort(undefined)
    setPage(null)
    showPage(1)
  }
  const previousWeek = shiftedWeek(range, -7)
  const nextWeek = shiftedWeek(range, 7)
  function sortHeader(label: string, column: Sort['column'], hint: string, week?: string) {
    const applied = page?.sort
    const active = applied?.column === column && applied.week === week ? applied : undefined
    return <SortHeader key={week ?? column} label={label} active={active} hint={hint} disabled={editing !== null}
      onSort={() => {
        const previous = failed ? applied : sort
        const sameColumn = previous?.column === column && previous.week === week
        setSort({ column, week, descending: sameColumn ? !previous.descending : column === 'status' })
        showPage(1)
      }} />
  }
  return <section aria-label="Weekly capacity">
    <form onSubmit={event => { event.preventDefault(); showRange(draft) }}>
      <fieldset disabled={editing !== null} className="toolbar">
        <legend>Date range</legend>
        <RangeDatePicker label="From" value={draft.from} max={draft.to} disabled={editing !== null}
          onChange={from => setDraft({ ...draft, from })} />
        <RangeDatePicker label="To" value={draft.to} min={draft.from} disabled={editing !== null}
          onChange={to => setDraft({ ...draft, to })} />
        <button disabled={!draft.from || !draft.to || draft.from > draft.to}>Apply range</button>
        <button type="button" disabled={!previousWeek} onClick={() => previousWeek && showRange(previousWeek)}>Previous week</button>
        <button type="button" disabled={!nextWeek} onClick={() => nextWeek && showRange(nextWeek)}>Next week</button>
      </fieldset>
    </form>
    {saved && !failed && <p role="status">{refreshing ? 'Weekly hours saved. Refreshing the grid…' : 'Weekly hours saved.'}</p>}
    {failed && <p role="alert">{saved ? 'Saved, but the grid could not refresh.' : 'Could not load capacity. Choose a range of up to two years or retry.'}
      {' '}<button onClick={() => setRevision(r => r + 1)}>Retry</button></p>}
    {!page ? (!failed && <p role="status">Loading capacity…</p>)
      : page.people.length === 0 ? <p>No people in this range.</p>
      : <div ref={viewport} className="scroll" aria-busy={refreshing && !failed} tabIndex={0} role="region" aria-label="Capacity table">
        <table>
          <caption>Allocated / available hours · {range.from} to {range.to}. Partial weeks count selected weekdays. Select a week heading to sort by booking status.</caption>
          <thead><tr>{sortHeader('Person', 'name', 'Sort by name')}
            {sortHeader('Weekly hours', 'weekly_hours', 'Sort by weekly hours')}
            {page.weeks.map(week => sortHeader(weekLabel(week, range), 'status', 'Sort by booking status for this week', week))}</tr></thead>
          <tbody>{page.people.map(person => <tr key={person.id}>
            <th scope="row"><bdi>{person.name}</bdi></th>
            <td>{editing === person.id ? <WeeklyHoursEditor id={person.id} name={person.name} hours={person.weekly_hours}
              onCancel={() => finishEditing(person.id)} onSaved={() => {
                finishEditing(person.id); setRefreshing(true); setSaved(true); setRevision(r => r + 1)
              }} /> : <button disabled={editing !== null} aria-disabled={refreshing || undefined}
              ref={button => {
                if (button && focusPerson.current === person.id) {
                  focusPerson.current = null
                  button.focus({ preventScroll: true })
                }
              }} aria-label={'Edit capacity for ' + person.name}
              onClick={() => { if (!refreshing) { setSaved(false); setEditing(person.id) } }}>{person.weekly_hours} h · Edit</button>}</td>
            {person.cells.map((cell, index) => <WeekCell key={page.weeks[index]} {...cell} />)}
          </tr>)}</tbody>
        </table>
      </div>}
    <nav aria-label="People pages">
      <button disabled={!page || currentPage <= 1 || editing !== null || refreshing}
        onClick={() => showPage(currentPage - 1)}>Previous people</button>
      <form className="page-picker" onSubmit={event => {
        event.preventDefault()
        const number = Number(pageDraft)
        if (page && number !== currentPage) showPage(number)
      }}>
        <label>Page <input name="page" type="number" min="1" max={page?.total_pages}
          required value={pageDraft} onChange={event => setPageDraft(event.target.value)} disabled={!page?.total_pages || editing !== null || refreshing} /></label>
        <span>of {page?.total_pages ?? '…'}</span>
        <button disabled={!page?.total_pages || editing !== null || refreshing}>Go</button>
      </form>
      <button disabled={!page || currentPage >= page.total_pages || editing !== null || refreshing}
        onClick={() => showPage(currentPage + 1)}>Next people</button>
    </nav>
  </section>
}
