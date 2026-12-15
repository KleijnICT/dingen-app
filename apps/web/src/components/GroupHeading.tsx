import { type Area, type Project, views } from '@dingen/core'
import { navigate } from '../router.js'
import { useWorkspace } from '../store/context.js'
import { AreaGlyph } from './AreaIcons.js'
import { ProgressCircle } from './Icons.js'

interface Props {
  /** The project of the group; null for an area group. */
  project: Project | null
  /** The area of an area group (ignored when `project` is set). */
  area: Area | null
  title: string
  href: string
  /** h2 in Anytime and Someday, h3 inside a section of Today. */
  level?: 2 | 3
}

/**
 * The heading of a group of tasks by project or area (Today "By project",
 * Anytime, Someday). It looks like the row in the sidebar: a project with its
 * progress circle, an area with its icon in its colour (spec §10.1).
 */
export function GroupHeading({ project, area, title, href, level = 2 }: Props) {
  const ws = useWorkspace()
  const Tag = level === 3 ? 'h3' : 'h2'
  return (
    <Tag className="group-title">
      <button type="button" className="group-link" onClick={() => navigate(href)}>
        {project ? (
          <ProgressCircle
            value={views.progress(project.id, ws.tasks)}
            someday={views.isSomeday(project)}
            size={16}
            className="group-glyph project"
          />
        ) : area ? (
          <AreaGlyph icon={area.icon} color={area.color} size={16} className="group-glyph area" />
        ) : null}
        <span>{title}</span>
      </button>
    </Tag>
  )
}
