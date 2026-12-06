import { useEffect, useState } from 'react'
import { defaultSort, shiftDay, type Page, type Range, type SavedHours, type Sort, type SortedPage } from './capacity'
import { FeedbackNotice } from './FeedbackNotice'
import { CapacityTable } from './CapacityTable'
import { DateRangeToolbar } from './DateRangeToolbar'
import { PeoplePagination } from './PeoplePagination'

export function CapacityGrid(initial: Range) {
  const [range, setRange] = useState(initial)
  const [pageNumber, setPageNumber] = useState(1)
  const [sort, setSort] = useState<Sort>(defaultSort)
  const [revision, setRevision] = useState(0)
  const [editing, setEditing] = useState<number | null>(null)
  const [saved, setSaved] = useState<SavedHours | null>(null)
  const [page, setPage] = useState<SortedPage | null>(null)
  const [failed, setFailed] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const currentPage = page?.page ?? pageNumber
  useEffect(() => {
    const controller = new AbortController()
    setFailed(false)
    async function load() {
      const params = new URLSearchParams({ ...range, page: String(pageNumber) })
      params.set('sort', (sort.descending ? '-' : '') + sort.column)
      if (sort.week) params.set('week', sort.week)
      const response = await fetch('/api/capacity?' + params, { signal: controller.signal })
      if (!response.ok) throw new Error('Capacity request failed')
      const data: Page = await response.json()
      if (!controller.signal.aborted) {
        setPage({ ...data, sort })
        setRefreshing(false)
      }
    }
    load().catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [range, pageNumber, sort, revision])

  function showPage(next: number) {
    setPageNumber(next)
    setFailed(false)
    setSaved(null)
    setRefreshing(true)
  }
  function showRange(next: Range) {
    if (currentPage === 1 && next.from === range.from && next.to === range.to) return
    setRange(next)
    if (sort.week && (sort.week > next.to || (shiftDay(sort.week, 6) ?? next.to) < next.from)) setSort(defaultSort)
    setPage(null)
    showPage(1)
  }
  function changeSort(column: Sort['column'], week?: string) {
    const previous = failed ? page?.sort : sort
    const sameColumn = previous?.column === column && previous.week === week
    setSort({ column, week, descending: sameColumn ? !previous.descending : column === 'status' })
    showPage(1)
  }

  function finishSave(hours: SavedHours) {
    setEditing(null)
    setRefreshing(true)
    setSaved(hours)
    setRevision(r => r + 1)
  }

  return <section aria-label="Weekly capacity">
    <DateRangeToolbar range={range} disabled={editing !== null} onApply={showRange} />
    {saved && !failed && <FeedbackNotice tone="success" title="Weekly hours saved.">
      <bdi>{saved.name}</bdi> · {saved.weekly_hours} h/week{refreshing && ' · Refreshing the grid…'}
    </FeedbackNotice>}
    {failed && <FeedbackNotice tone={saved ? 'warning' : 'error'}
      title={saved ? 'Saved, but the grid could not refresh.' : 'Could not load capacity.'}
      onRetry={() => setRevision(r => r + 1)}>
      {saved ? 'Retry to see the updated totals.' : 'Retry or choose a range of up to two years.'}
    </FeedbackNotice>}
    {!page ? (!failed && <p role="status">Loading capacity…</p>)
      : page.people.length === 0 ? <p>No people in this range.</p>
      : <CapacityTable page={page} range={range} editing={editing} locked={refreshing} busy={refreshing && !failed}
          onSort={changeSort} onEdit={id => { setSaved(null); setEditing(id) }} onSaved={finishSave} />}
    <PeoplePagination page={page} requested={pageNumber} disabled={editing !== null || refreshing} onPage={showPage} />
  </section>
}
