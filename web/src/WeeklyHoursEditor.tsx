import { useState, type FormEvent } from 'react'

type Props = { id: number; name: string; hours: number; onCancel(): void; onSaved(): void }

export function WeeklyHoursEditor({ id, name, hours, onCancel, onSaved }: Props) {
  const [draft, setDraft] = useState(String(hours))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setSaving(true)
    setError(false)
    try {
      const response = await fetch('/api/people/' + id, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ weekly_hours: Number(draft) }),
      })
      if (!response.ok) throw new Error('Save failed')
      onSaved()
    } catch {
      setError(true)
      setSaving(false)
    }
  }

  return <form onSubmit={submit}>
    <input autoFocus aria-label={'Weekly hours for ' + name} type="number" step="any"
      aria-describedby={'hours-scope-' + id} required min="0" max="40" value={draft} disabled={saving}
      onChange={event => setDraft(event.target.value)} />
    <button disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
    <button type="button" disabled={saving} onClick={onCancel}>Cancel</button>
    <small id={'hours-scope-' + id}>0–40 hours per week. Applies to all weeks, including past weeks.</small>
    {error && <span role="alert">Could not confirm the save. Retry or cancel.</span>}
  </form>
}
