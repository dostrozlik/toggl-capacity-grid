export type Range = { from: string; to: string }
export type Cell = { allocated: number; capacity: number }
export type Person = { id: number; name: string; weekly_hours: number; cells: Cell[] }
export type SavedHours = Pick<Person, 'name' | 'weekly_hours'>
export type Page = { weeks: string[]; people: Person[]; page: number; total_pages: number }

export function shiftDay(day: string, delta: number) {
  const date = new Date(day + 'T00:00:00Z')
  date.setUTCDate(date.getUTCDate() + delta)
  if (date.getUTCFullYear() < 1 || date.getUTCFullYear() > 9999) return null
  return date.toISOString().slice(0, 10)
}

export function shiftedWeek(range: Range, days: number) {
  const from = shiftDay(range.from, days)
  const to = shiftDay(range.to, days)
  return from && to ? { from, to } : null
}

export function weekLabel(monday: string, range: Range) {
  const sunday = shiftDay(monday, 6) ?? range.to
  const first = monday < range.from ? range.from : monday
  const last = sunday > range.to ? range.to : sunday
  return first + ' - ' + last
}

export type Sort = { column: 'name' | 'weekly_hours' | 'status'; descending: boolean; week?: string }

export type SortedPage = Page & { sort: Sort }
export const defaultSort: Sort = { column: 'name', descending: false }
