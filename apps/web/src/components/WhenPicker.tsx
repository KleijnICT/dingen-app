import type { Daypart, When } from '@dingen/core'
import { eveningOnly, whenOptions } from '../dayparts.js'
import { useT } from '../i18n/index.js'
import { MoonIcon } from './Icons.js'
import { SheetSection } from './Menu.js'

interface Props {
  when: When
  daypart: Daypart | null
  today: string
  /**
   * A choice. `close` is false after a later date, so Evening can still be
   * picked underneath; anything else closes the picker.
   */
  onChange: (when: When, daypart: 'evening' | null, close: boolean) => void
  /** Projects have no Inbox and no evening. */
  forProject?: boolean
  /** Leave out the When heading where the sheet already says When (a menu's panel). */
  untitled?: boolean
}

/**
 * The one way to plan: Inbox, Today, This Evening, Tomorrow, Next week,
 * Anytime, Someday or a date. Today and This Evening are the two choices for
 * today; under a later date one switch plans the task for that evening.
 * Moving to another date keeps the evening; without a date there is none.
 */
export function WhenPicker({
  when,
  daypart,
  today,
  onChange,
  forProject = false,
  untitled = false,
}: Props) {
  const t = useT()
  const date = when.kind === 'date' ? when.date : null
  const evening = eveningOnly(daypart)

  return (
    <div className="when-picker-wrap">
      <SheetSection inset title={untitled ? undefined : t('when.label')}>
        <fieldset className="when-picker" aria-label={t('when.label')}>
          {whenOptions(when, today, forProject, daypart).map((o) => (
            <button
              type="button"
              key={o.key}
              className={`chip ${o.active ? 'active' : ''}`}
              aria-pressed={o.active}
              onClick={() =>
                onChange(o.when, o.daypart === undefined ? evening : o.daypart, o.close)
              }
            >
              {o.key === 'evening' && <MoonIcon size={14} />}
              {t(`when.${o.key}`)}
            </button>
          ))}
          <input
            type="date"
            className="chip date"
            value={date ?? ''}
            min={today}
            onChange={(e) => {
              if (e.target.value) {
                const picked = e.target.value
                // Today from the calendar is plain Today, as the Today choice is.
                onChange(
                  { kind: 'date', date: picked },
                  picked > today ? evening : null,
                  forProject || picked <= today,
                )
              }
            }}
            aria-label={t('when.pickDate')}
          />
        </fieldset>
      </SheetSection>
      {date !== null && date > today && !forProject && (
        <SheetSection inset>
          <div className="daypart-picker">
            <button
              type="button"
              className={`chip small ${evening ? 'active' : ''}`}
              aria-pressed={evening !== null}
              onClick={() => onChange(when, evening ? null : 'evening', true)}
            >
              <MoonIcon size={14} />
              {t('daypart.evening')}
            </button>
          </div>
        </SheetSection>
      )}
    </div>
  )
}
