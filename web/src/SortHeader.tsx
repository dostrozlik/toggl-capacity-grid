import type { Sort } from './capacity'

export function SortHeader({ label, active, onSort, disabled, hint }: {
  label: string; active?: Sort; onSort: () => void; disabled: boolean; hint: string
}) {
  const direction = active && (active.descending ? 'descending' : 'ascending')
  return <th scope="col" aria-sort={direction}>
    <button type="button" className="sort" title={hint} disabled={disabled} onClick={onSort}>
      {label} <span aria-hidden="true">{active ? (active.descending ? '↓' : '↑') : '↕'}</span>
    </button>
  </th>
}
