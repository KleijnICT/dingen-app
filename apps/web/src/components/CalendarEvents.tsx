import { type CalendarEvent, eventSpan, eventsOnDay } from '@dingen/core'
import { filterEventsByArea } from '../areaFilter.js'
import { useCalendarData } from '../calendar.js'
import { useT } from '../i18n/index.js'
import { useWorkspace } from '../store/context.js'
import { areaColorVar } from './AreaIcons.js'

/**
 * The events of one day, compact above the tasks: all-day events first, then
 * by time. Read only; nothing can be clicked. No events, no block. In Today
 * and in Upcoming alike they stand together at the top of the day. With
 * `area` (Today's area filter) without the events of calendars that belong to
 * another area.
 */
export function DayEvents({ date, area = null }: { date: string; area?: string | null }) {
  const t = useT()
  const ws = useWorkspace()
  const data = useCalendarData()
  const { calendars } = data
  const events = filterEventsByArea(data.events, calendars, area, ws)
  const day = eventsOnDay(events, date)
  if (day.length === 0) return null
  const colorOf = new Map(calendars.map((c) => [c.id, c.color]))
  const nameOf = new Map(calendars.map((c) => [c.id, c.name]))

  function timeLabel(e: CalendarEvent): string {
    switch (eventSpan(e, date)) {
      case 'allDay':
      case 'middle':
        return t('calendar.allDay')
      case 'first':
        return `${e.startTime} →`
      case 'last':
        return `→ ${e.endTime}`
      case 'single':
        return e.startTime === e.endTime ? (e.startTime ?? '') : `${e.startTime}–${e.endTime}`
    }
  }

  return (
    <ul className="calendar-events" aria-label={t('calendar.events')}>
      {day.map((e) => (
        <li key={e.id} className="calendar-event" title={nameOf.get(e.calendarId) ?? undefined}>
          <span
            className="calendar-dot"
            style={{ background: areaColorVar(colorOf.get(e.calendarId) ?? null) }}
            aria-hidden="true"
          />
          <span className="calendar-time">{timeLabel(e)}</span>
          <span className="calendar-title">{e.title || t('calendar.untitled')}</span>
          {e.location && <span className="calendar-location">{e.location}</span>}
        </li>
      ))}
    </ul>
  )
}
