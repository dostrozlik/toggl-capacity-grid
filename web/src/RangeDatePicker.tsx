import { parseDate } from '@internationalized/date'
import {
  Button, Calendar, CalendarCell, CalendarGrid, DateInput, DatePicker, DateSegment,
  Dialog, Group, Heading, Label, Popover,
} from 'react-aria-components'

type Props = {
  label: string
  value: string
  min?: string
  max?: string
  disabled: boolean
  onChange(value: string): void
}

export function RangeDatePicker({ label, value, min, max, disabled, onChange }: Props) {
  return <DatePicker className="range-date" isRequired isDisabled={disabled}
    value={value ? parseDate(value) : null} onChange={date => onChange(date?.toString() ?? '')}
    minValue={min ? parseDate(min) : undefined} maxValue={max ? parseDate(max) : undefined}>
    <Label>{label}</Label>
    <Group className="date-field">
      <DateInput>{segment => <DateSegment segment={segment} />}</DateInput>
      <Button>▾</Button>
    </Group>
    <Popover className="date-popover" placement="bottom start">
      <Dialog aria-label={label + ' calendar'}>
        <Calendar firstDayOfWeek="mon">
          <header>
            <Button slot="previous">‹</Button>
            <Heading />
            <Button slot="next">›</Button>
          </header>
          <CalendarGrid weekdayStyle="short">{date => <CalendarCell date={date} />}</CalendarGrid>
        </Calendar>
      </Dialog>
    </Popover>
  </DatePicker>
}
