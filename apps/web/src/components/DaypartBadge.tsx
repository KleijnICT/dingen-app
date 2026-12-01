import { isEvening, type Task } from '@dingen/core'
import { useT } from '../i18n/index.js'
import { MoonIcon } from './Icons.js'

/** The small evening mark of a dated task in its row; nothing for the rest. */
export function DaypartBadge({ task }: { task: Pick<Task, 'when' | 'daypart'> }) {
  const t = useT()
  if (!isEvening(task)) return null
  return (
    <span className="meta-daypart">
      <MoonIcon size={12} />
      {t('daypart.evening').toLocaleLowerCase()}
    </span>
  )
}
