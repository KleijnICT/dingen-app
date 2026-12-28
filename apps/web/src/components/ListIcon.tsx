import { ListRestart } from 'lucide-react'
import type { ReactElement } from 'react'
import type { ListId } from '../lists.js'
import {
  AnytimeIcon,
  CalendarIcon,
  InboxIcon,
  LogbookIcon,
  SomedayIcon,
  TodayIcon,
} from './Icons.js'

type IconComponent = (p: { size?: number; className?: string }) => ReactElement

/** The icon of each fixed list, as in its sidebar row; its colour comes from the list's class. */
export const LIST_ICONS: Record<ListId | 'review', IconComponent> = {
  inbox: InboxIcon,
  today: TodayIcon,
  upcoming: CalendarIcon,
  anytime: AnytimeIcon,
  someday: SomedayIcon,
  logbook: LogbookIcon,
  review: ({ size = 18, className }) => (
    <ListRestart size={size} className={className} aria-hidden="true" />
  ),
}

/**
 * The icon before the page title of a fixed list (spec/entities.md §10.2): the same icon in
 * the same colour as the list's row in the sidebar, as large as an area's icon in its title.
 */
export function ListTitleIcon({ list }: { list: ListId | 'review' }) {
  const Icon = LIST_ICONS[list]
  return <Icon size={26} className={`page-title-icon ${list}`} />
}
