import { useEffect, useState } from 'react'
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

function WeekCell({ allocated, capacity }: Cell) {
  const over = allocated > capacity
  return <td className={over ? 'over' : undefined}>
    <span>{allocated} / {capacity} h</span>
    {over && <strong>{Number((allocated - capacity).toPrecision(12))} h over</strong>}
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
  const after = cursors[cursors.length - 1]
  useEffect(() => {
    const controller = new AbortController()
    setPage(null)
    setFailed(false)
    async function load() {
      const params = new URLSearchParams({ ...range, after: String(after) })
      const response = await fetch('/api/capacity?' + params, { signal: controller.signal })
      if (!response.ok) throw new Error('Capacity request failed')
      const data: Page = await response.json()
      if (!controller.signal.aborted) setPage(data)
    }
    load().catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [range, after, revision])

  function showRange(next: Range) {
    setRange(next)
    setDraft(next)
    setSaved(false)
    setCursors([0])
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
    {saved && <p role="status">Weekly hours saved.</p>}
    {failed ? <p role="alert">{saved ? 'Saved, but the grid could not refresh.' : 'Could not load capacity. Choose a range of up to two years or retry.'}
      {' '}<button onClick={() => setRevision(r => r + 1)}>Retry</button></p>
      : !page ? <p role="status">Loading capacity…</p>
      : page.people.length === 0 ? <p>No people in this range.</p>
      : <div className="scroll" tabIndex={0} role="region" aria-label="Capacity table">
        <table>
          <caption>Allocated / available hours · {range.from} to {range.to}. Partial weeks count selected weekdays.</caption>
          <thead><tr><th scope="col">Person</th><th scope="col">Weekly hours</th>
            {page.weeks.map(week => <th key={week} scope="col">Week of {week}</th>)}</tr></thead>
          <tbody>{page.people.map(person => <tr key={person.id}>
            <th scope="row"><bdi>{person.name}</bdi></th>
            <td>{editing === person.id ? <WeeklyHoursEditor id={person.id} name={person.name} hours={person.weekly_hours}
              onCancel={() => setEditing(null)} onSaved={() => {
                setEditing(null); setPage(null); setSaved(true); setRevision(r => r + 1)
              }} /> : <button disabled={editing !== null} aria-label={'Edit capacity for ' + person.name}
              onClick={() => { setSaved(false); setEditing(person.id) }}>{person.weekly_hours} h · Edit</button>}</td>
            {person.cells.map((cell, index) => <WeekCell key={page.weeks[index]} {...cell} />)}
          </tr>)}</tbody>
        </table>
      </div>}
    <nav aria-label="People pages">
      <button disabled={cursors.length === 1 || editing !== null}
        onClick={() => { setSaved(false); setCursors(cursors.slice(0, -1)) }}>Previous people</button>
      <span>Page {cursors.length}</span>
      <button disabled={page?.next == null || editing !== null}
        onClick={() => { if (page?.next != null) { setSaved(false); setCursors([...cursors, page.next]) } }}>Next people</button>
    </nav>
  </section>
}
