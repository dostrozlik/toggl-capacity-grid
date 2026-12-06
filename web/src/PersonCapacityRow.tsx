import { useRef } from 'react'
import type { Person, SavedHours } from './capacity'
import { WeeklyCapacityCells } from './WeeklyCapacityCells'
import { WeeklyHoursEditor } from './WeeklyHoursEditor'

type Props = {
  person: Person
  weeks: string[]
  editing: number | null
  refreshing: boolean
  onEdit(id: number | null): void
  onSaved(saved: SavedHours): void
}

export function PersonCapacityRow({ person, weeks, editing, refreshing, onEdit, onSaved }: Props) {
  const restoreFocus = useRef(false)

  function closeEditor(action: () => void) {
    restoreFocus.current = true
    action()
  }

  return <tr>
    <th scope="row"><bdi>{person.name}</bdi></th>
    <td>
      {editing === person.id
        ? <WeeklyHoursEditor id={person.id} name={person.name} hours={person.weekly_hours}
            onCancel={() => closeEditor(() => onEdit(null))} onSaved={saved => closeEditor(() => onSaved(saved))} />
        : <button disabled={editing !== null} aria-disabled={refreshing || undefined}
            aria-label={'Edit capacity for ' + person.name}
            onClick={() => { if (!refreshing) onEdit(person.id) }}
            ref={button => {
              if (button && restoreFocus.current) {
                restoreFocus.current = false
                button.focus({ preventScroll: true })
              }
            }}>
            {person.weekly_hours} h · Edit
          </button>}
    </td>
    <WeeklyCapacityCells weeks={weeks} cells={person.cells} />
  </tr>
}
