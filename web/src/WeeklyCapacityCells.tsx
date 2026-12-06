import { memo } from 'react'
import type { Cell } from './capacity'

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

export const WeeklyCapacityCells = memo(function WeeklyCapacityCells({ weeks, cells }: { weeks: string[]; cells: Cell[] }) {
  return <>{cells.map((cell, index) => <WeekCell key={weeks[index]} {...cell} />)}</>
})
