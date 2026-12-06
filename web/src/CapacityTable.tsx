import { useLayoutEffect, useRef } from 'react'
import { weekLabel, type Range, type Sort, type SavedHours, type SortedPage } from './capacity'
import { SortHeader } from './SortHeader'
import { PersonCapacityRow } from './PersonCapacityRow'

type Props = {
  page: SortedPage
  range: Range
  busy: boolean
  locked: boolean
  editing: number | null
  onEdit(id: number | null): void
  onSaved(saved: SavedHours): void
  onSort(column: Sort['column'], week?: string): void
}

export function CapacityTable({ page, range, busy, locked, editing, onEdit, onSaved, onSort }: Props) {
  const viewport = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (viewport.current) viewport.current.scrollTop = 0
  }, [page.page, page.sort])
  function sortHeader(label: string, column: Sort['column'], hint: string, week?: string) {
    const applied = page.sort
    const active = applied.column === column && applied.week === week ? applied : undefined
    return <SortHeader key={week ?? column} label={label} active={active} hint={hint} disabled={editing !== null}
      onSort={() => onSort(column, week)} />
  }
  return <div ref={viewport} className="scroll" aria-busy={busy} tabIndex={0} role="region" aria-label="Capacity table">
    <table>
      <caption>Allocated / available hours · {range.from} to {range.to}. Partial weeks count selected weekdays. Select a week heading to sort by booking status.</caption>
      <thead>
        <tr>
          {sortHeader('Person', 'name', 'Sort by name')}
          {sortHeader('Weekly hours', 'weekly_hours', 'Sort by weekly hours')}
          {page.weeks.map(week => sortHeader(weekLabel(week, range), 'status', 'Sort by booking status for this week', week))}
        </tr>
      </thead>
      <tbody>
        {page.people.map(person => <PersonCapacityRow key={person.id} person={person} weeks={page.weeks}
          editing={editing} refreshing={locked} onEdit={onEdit} onSaved={onSaved} />)}
      </tbody>
    </table>
  </div>
}
