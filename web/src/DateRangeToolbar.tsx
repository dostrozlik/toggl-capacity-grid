import { useState } from 'react'
import { shiftedWeek, type Range } from './capacity'
import { RangeDatePicker } from './RangeDatePicker'

type Props = { range: Range; disabled: boolean; onApply(range: Range): void }

export function DateRangeToolbar({ range, disabled, onApply }: Props) {
  const [draft, setDraft] = useState(range)
  const previousWeek = shiftedWeek(range, -7)
  const nextWeek = shiftedWeek(range, 7)
  function showRange(next: Range) {
    setDraft(next)
    onApply(next)
  }
  return <form onSubmit={event => { event.preventDefault(); showRange(draft) }}>
    <fieldset disabled={disabled} className="toolbar">
      <legend>Date range</legend>
      <RangeDatePicker label="From" value={draft.from} max={draft.to} disabled={disabled}
        onChange={from => setDraft({ ...draft, from })} />
      <RangeDatePicker label="To" value={draft.to} min={draft.from} disabled={disabled}
        onChange={to => setDraft({ ...draft, to })} />
      <button disabled={!draft.from || !draft.to || draft.from > draft.to}>Apply range</button>
      <button type="button" disabled={!previousWeek} onClick={() => previousWeek && showRange(previousWeek)}>Previous week</button>
      <button type="button" disabled={!nextWeek} onClick={() => nextWeek && showRange(nextWeek)}>Next week</button>
    </fieldset>
  </form>
}
