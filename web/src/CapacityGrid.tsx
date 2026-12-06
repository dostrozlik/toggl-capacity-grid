import { useEffect, useRef, useState } from 'react'
import { WeeklyHoursEditor } from './WeeklyHoursEditor'

type Range = { from: string; to: string }
type Cell = { allocated: number; capacity: number }
type Person = { id: number; name: string; weekly_hours: number; cells: Cell[] }
type Page = { weeks: string[]; people: Person[]; next: number | null }

function shiftDay(day: string, delta: number) {
  const date = new Date(day + 'T00:00:00Z')
  date.setUTCDate(date.getUTCDate() + delta)
  return date.toISOString().slice(0, 10)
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

export function CapacityGrid(initial: Range) {
  const [range, setRange] = useState(initial)
  const [draft, setDraft] = useState(initial)
  const [cursors, setCursors] = useState([0])
  const [revision, setRevision] = useState(0)
  const [editing, setEditing] = useState<number | null>(null)
  const [saved, setSaved] = useState(false)
  const [page, setPage] = useState<Page | null>(null)
  const [failed, setFailed] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const focusPerson = useRef<number | null>(null)
  const after = cursors[cursors.length - 1]
  useEffect(() => {
    const controller = new AbortController()
    setFailed(false)
    async function load() {
      const params = new URLSearchParams({ ...range, after: String(after) })
      const response = await fetch('/api/capacity?' + params, { signal: controller.signal })
      if (!response.ok) throw new Error('Capacity request failed')
      const data: Page = await response.json()
      if (!controller.signal.aborted) {
        setPage(data)
        setRefreshing(false)
      }
    }
    load().catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [range, after, revision])

  function showPage(next: number[]) {
    setCursors(next)
    setPage(null)
    setFailed(false)
    setSaved(false)
    setRefreshing(false)
  }
  function finishEditing(id: number) {
    focusPerson.current = id
    setEditing(null)
  }
  function showRange(next: Range) {
    if (after === 0 && next.from === range.from && next.to === range.to) return
    setRange(next)
    setDraft(next)
    showPage([0])
  }
  function shiftWeek(delta: number) {
    showRange({ from: shiftDay(range.from, delta), to: shiftDay(range.to, delta) })
  }
  return <section aria-label="Weekly capacity">
    <form onSubmit={event => { event.preventDefault(); showRange(draft) }}>
      <fieldset disabled={editing !== null} className="toolbar">
        <legend>Date range</legend>
        <label>From<input type="date" required value={draft.from} max={draft.to}
          onChange={event => setDraft({ ...draft, from: event.target.value })} /></label>
        <label>To<input type="date" required value={draft.to} min={draft.from}
          onChange={event => setDraft({ ...draft, to: event.target.value })} /></label>
        <button>Apply range</button>
        <button type="button" onClick={() => shiftWeek(-7)}>Previous week</button>
        <button type="button" onClick={() => shiftWeek(7)}>Next week</button>
      </fieldset>
    </form>
    {saved && !failed && <p role="status">{refreshing ? 'Weekly hours saved. Refreshing the grid…' : 'Weekly hours saved.'}</p>}
    {failed && <p role="alert">{saved ? 'Saved, but the grid could not refresh.' : 'Could not load capacity. Choose a range of up to two years or retry.'}
      {' '}<button onClick={() => setRevision(r => r + 1)}>Retry</button></p>}
    {!page ? (!failed && <p role="status">Loading capacity…</p>)
      : page.people.length === 0 ? <p>No people in this range.</p>
      : <div className="scroll" aria-busy={refreshing && !failed} tabIndex={0} role="region" aria-label="Capacity table">
        <table>
          <caption>Allocated / available hours · {range.from} to {range.to}. Partial weeks count selected weekdays.</caption>
          <thead><tr><th scope="col">Person</th><th scope="col">Weekly hours</th>
            {page.weeks.map(week => <th key={week} scope="col">{week} - {shiftDay(week, 6)}</th>)}</tr></thead>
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
      <button disabled={cursors.length === 1 || editing !== null}
        onClick={() => showPage(cursors.slice(0, -1))}>Previous people</button>
      <span>Page {cursors.length}</span>
      <button disabled={page?.next == null || editing !== null}
        onClick={() => { if (page?.next != null) showPage([...cursors, page.next]) }}>Next people</button>
    </nav>
  </section>
}
