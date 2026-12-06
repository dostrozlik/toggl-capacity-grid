import { useState } from 'react'
import type { Page } from './capacity'

type Props = { page: Page | null; requested: number; disabled: boolean; onPage(number: number): void }

export function PeoplePagination({ page, requested, disabled, onPage }: Props) {
  const current = page?.page ?? requested
  const [draft, setDraft] = useState<{ page: Page | null; value: string }>()
  const pageDraft = draft?.page === page ? draft.value : String(current)
  return <nav aria-label="People pages">
    <button disabled={!page || current <= 1 || disabled}
      onClick={() => onPage(current - 1)}>Previous people</button>
    <form className="page-picker" onSubmit={event => {
      event.preventDefault()
      const number = Number(pageDraft)
      if (page && number !== current) onPage(number)
    }}>
      <label>Page <input name="page" type="number" min="1" max={page?.total_pages}
        required value={pageDraft} onChange={event => setDraft({ page, value: event.target.value })} disabled={!page?.total_pages || disabled} /></label>
      <span>of {page?.total_pages ?? '…'}</span>
      <button disabled={!page?.total_pages || disabled}>Go</button>
    </form>
    <button disabled={!page || current >= page.total_pages || disabled}
      onClick={() => onPage(current + 1)}>Next people</button>
  </nav>
}
