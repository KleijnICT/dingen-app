import {
  AREA_COLORS,
  AREA_ICONS,
  type Area,
  addDays,
  type ChecklistItem,
  cancelTask,
  commitTask,
  convertTaskToProject,
  type Daypart,
  daysBetween,
  deleteArea,
  deleteHeading,
  deleteProject,
  deleteTag,
  deleteTask,
  eveningOnly,
  fitsDuration,
  type Heading,
  levelFor,
  MAX_DURATION,
  mirrorChecklist,
  moveFields,
  nameIssue,
  newArea,
  newChecklistItem,
  newHeading,
  newProject,
  newTag,
  newTask,
  normalizeTagTitle,
  orderBetween,
  type Place,
  type Project,
  parseMemberId,
  type Reminder,
  Repeat,
  reviewEveryOf,
  type Snapshot,
  SYNC_PROTOCOL,
  sameReminder,
  sameTagTitle,
  setRepeat,
  stopRepeat,
  type Tag,
  type Task,
  toggleProject,
  toggleTask,
  upgradeTaskFields,
  views,
  type When,
} from '@dingen/core'
import { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'
import { registerActivityTool } from './activity-tool.js'
import type { DingenClient } from './client.js'
import { areaRow, ReviewEveryInput, registerReviewTools } from './review-tools.js'

/**
 * The MCP tools. Every tool refreshes the replica, works on a snapshot with
 * the same functions as the web app, and pushes the changes before it answers.
 */

const WhenInput = z
  .string()
  .describe("'inbox', 'anytime', 'someday', 'today', 'tomorrow' or a date YYYY-MM-DD")
const DateInput = z.string().describe("A date YYYY-MM-DD, or 'today' / 'tomorrow'")
const Ref = z.string().describe('Id or exact title (case-insensitive)')
const HeadingRef = z
  .string()
  .describe(
    "Heading id (from the project's headings in overview), or its exact title (case-insensitive)",
  )
const TaskId = z
  .string()
  .describe(
    'Task id, from list_tasks, search or get_task. A title is not accepted: titles of tasks need not be unique.',
  )
const ListName = z.enum(['inbox', 'today', 'upcoming', 'anytime', 'someday', 'logbook'])

const RepeatInput = z
  .object({
    unit: z.enum(['day', 'week', 'month', 'year']),
    every: z.number().int().min(1).default(1),
    basis: z.enum(['schedule', 'completion']).default('schedule'),
    weekdays: z
      .array(z.number().int().min(0).max(6))
      .default([])
      .describe('For weekly on a schedule: 0 = Sunday … 6 = Saturday'),
    start: DateInput.optional().describe('First occurrence; default today'),
    until: DateInput.nullable().default(null),
    deadlineDays: z.number().int().min(0).nullable().default(null),
  })
  .describe('A repeat rule; null removes the repetition')

const ChecklistInput = z
  .array(
    z.object({
      id: z.string().optional().describe('Keep an existing item; omit to add a new one'),
      title: z.string(),
      done: z.boolean().default(false),
    }),
  )
  .describe('The whole checklist in order; items not listed are removed')

// --- dagdelen en duur (plan 25) ---
const DaypartInput = z
  .enum(['evening'])
  .describe(
    "'evening' plans the task for the evening of its date (This Evening when that is today); null for none. Needs a date in `when`. A task has no exact time; for a notification at an exact time use `reminder`.",
  )
const DurationInput = z
  .number()
  .int()
  .min(1)
  .max(MAX_DURATION)
  .describe('Estimated duration in whole minutes (1 to 1440); null removes it')

// --- herinneringen ---
const ReminderInput = z
  .string()
  .describe(
    "An exact notification moment: 'HH:MM' on the task's date, or 'YYYY-MM-DD HH:MM' on or before it; null removes it. Needs a date in `when`.",
  )

const AssigneeInput = z
  .string()
  .nullable()
  .describe(
    "Member id (from the members in `overview`), 'me' for whoever calls, or null to unassign. Only members who can see the task.",
  )
const AssignedToInput = z
  .string()
  .describe("Only tasks assigned to this member: 'me' or a member id")

class ToolError extends Error {}

/** A member id from tool input: 'me', an id from the member list, or null. */
async function resolveAssignee(client: DingenClient, input: string | null): Promise<string | null> {
  if (input === null) return null
  const ref = input.trim()
  if (ref.toLowerCase() === 'me') return client.me()
  const members = await client.members()
  const byName = members.filter((m) => m.name.toLowerCase() === ref.toLowerCase())
  if (!parseMemberId(ref)) {
    if (byName.length === 1) return (byName[0] as { id: string }).id
    throw new ToolError(`No member "${input}"; use 'me' or a member id from overview`)
  }
  if (members.length > 0 && !members.some((m) => m.id === ref))
    throw new ToolError(`No member ${ref}`)
  return ref
}

export interface McpServerOptions {
  /** The Dingen version to report; the sync protocol is added as build metadata. */
  version?: string
}

/**
 * The server info an MCP client sees: the Dingen version with the sync
 * protocol as semver build metadata, for example `1.0.0-beta.1+protocol.4`.
 */
export function serverInfo(version = '0.0.0'): { name: string; title: string; version: string } {
  return { name: 'dingen', title: 'Dingen', version: `${version}+protocol.${SYNC_PROTOCOL}` }
}

export function createMcpServer(client: DingenClient, options: McpServerOptions = {}): McpServer {
  const server = new McpServer(serverInfo(options.version))

  const run = async <T>(fn: (ws: Snapshot) => T | Promise<T>) => {
    try {
      await client.refresh()
      const result = await fn(client.snapshot())
      await client.flush()
      return { content: [{ type: 'text' as const, text: JSON.stringify(result, null, 1) }] }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      return { content: [{ type: 'text' as const, text: `Error: ${message}` }], isError: true }
    }
  }

  server.registerTool(
    'overview',
    {
      title: 'Overview of the structure',
      description:
        'Areas, projects (with headings and review frequency), tags and the number of tasks per list. Call this first in a session; use the ids it returns.',
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true },
    },
    () =>
      run(async (ws) => ({
        today: ws.today,
        me: await client.me().catch(() => null),
        members: (await client.members()).map((m) => ({ id: m.id, kind: m.kind, name: m.name })),
        counts: {
          inbox: views.inbox(available(ws)).length,
          today: views.today(available(ws), ws.today).length,
          upcoming: views.upcoming(available(ws), ws.today).length,
          anytime: views.anytime(
            views.notInWaitingProject(available(ws), ws.projects, ws.today),
            ws.today,
          ).length,
          someday: views.someday(available(ws)).length,
        },
        areas: views.openAreas(ws.areas).map((a) => ({
          ...areaRow(ws, a),
          projects: views.projectsOf(ws.projects, a.id).map((p) => projectRow(ws, p)),
          looseTasks: views.areaTasks(ws.tasks, a.id).filter(views.isOpen).length,
        })),
        // Projects without an area, or in an area this connection cannot see.
        looseProjects: ws.projects
          .filter((p) => views.isOpen(p) && !(p.areaId && ws.areas.some((a) => a.id === p.areaId)))
          .sort(views.byOrder)
          .map((p) => projectRow(ws, p)),
        tags: ws.tags
          .filter((t) => !t.deleted)
          .sort(views.byOrder)
          .map((t) => ({
            id: t.id,
            title: t.title,
            parent: t.parentId ? (ws.tags.find((p) => p.id === t.parentId)?.title ?? null) : null,
          })),
      })),
  )

  server.registerTool(
    'list_tasks',
    {
      title: 'List tasks',
      description:
        "Open tasks of a list (inbox, today, upcoming, anytime, someday, logbook), a project, an area, a tag or an assignee. Combine filters to narrow down, e.g. list 'today' with assignedTo 'me'. Without `list` it looks at all open tasks the caller can see, in the app's order, and the other filters narrow that down; with no filter at all that is every open task.",
      inputSchema: z.object({
        list: ListName.optional(),
        project: Ref.optional(),
        area: Ref.optional(),
        tag: Ref.optional(),
        assignedTo: AssignedToInput.optional(),
        maxDuration: DurationInput.optional().describe(
          'Only tasks estimated at most this many minutes; tasks without a duration drop out',
        ),
        includeCompleted: z.boolean().default(false),
        assigned_to: AssignedToInput.optional().describe('Deprecated, use `assignedTo`'),
        max_duration: DurationInput.optional().describe('Deprecated, use `maxDuration`'),
      }),
      annotations: { readOnlyHint: true },
    },
    (input) =>
      run(async (ws) => {
        let tasks: Task[]
        if (input.list) tasks = listTasks(ws, input.list)
        else tasks = available(ws).filter((t) => input.includeCompleted || views.isOpen(t))
        if (input.list && input.includeCompleted && input.list !== 'logbook') {
          tasks = [...tasks, ...ws.tasks.filter((t) => views.isLogbook(t))]
        }
        if (input.project) {
          const p = findProject(ws, input.project)
          tasks = tasks.filter((t) => t.projectId === p.id)
        }
        if (input.area) {
          const a = findArea(ws, input.area)
          const projectIds = new Set(views.projectsOf(ws.projects, a.id).map((p) => p.id))
          tasks = tasks.filter(
            (t) => t.areaId === a.id || (t.projectId !== null && projectIds.has(t.projectId)),
          )
        }
        if (input.tag) {
          const tag = findTag(ws, input.tag)
          tasks = tasks.filter((t) => t.tagIds.includes(tag.id))
        }
        // The snake_case names are from before 1.0; they still work in 1.x.
        const assignedTo = input.assignedTo ?? input.assigned_to
        const maxDuration = input.maxDuration ?? input.max_duration
        if (assignedTo !== undefined) {
          const who = await resolveAssignee(client, assignedTo)
          tasks = tasks.filter((t) => t.assigneeId === who)
        }
        if (maxDuration !== undefined) {
          const max = maxDuration
          tasks = tasks.filter((t) => fitsDuration(t, max))
        }
        if (!input.list) tasks = tasks.sort(views.byOrder)
        return tasks.map((t) => taskRow(ws, t))
      }),
  )

  server.registerTool(
    'get_task',
    {
      title: 'Get a task',
      description: 'Everything about one task: notes, checklist, repeat rule, dates.',
      inputSchema: z.object({ id: TaskId }),
      annotations: { readOnlyHint: true },
    },
    ({ id }) => run((ws) => taskDetail(ws, findTask(ws, id))),
  )

  server.registerTool(
    'search',
    {
      title: 'Search',
      description: 'Finds open tasks and projects whose title or notes contain the text.',
      inputSchema: z.object({
        query: z.string().min(1),
        includeCompleted: z.boolean().default(false),
      }),
      annotations: { readOnlyHint: true },
    },
    ({ query, includeCompleted }) =>
      run((ws) => {
        const q = query.toLowerCase()
        const hit = (title: string, notes: string) =>
          title.toLowerCase().includes(q) || notes.toLowerCase().includes(q)
        return {
          tasks: ws.tasks
            .filter((t) => t.repeat === null && (includeCompleted || views.isOpen(t)))
            .filter((t) => hit(t.title, t.notes))
            .map((t) => taskRow(ws, t)),
          projects: ws.projects
            .filter((p) => includeCompleted || views.isOpen(p))
            .filter((p) => hit(p.title, p.notes))
            .map((p) => projectRow(ws, p)),
        }
      }),
  )

  server.registerTool(
    'create_task',
    {
      title: 'Create a task',
      description:
        'Creates a task. Without a project or area it lands in the Inbox, which is where capture belongs; it stays there (and with a date also shows on that date) until it has a project or area. Tags must exist unless createTags is true. With a date, `daypart` evening plans it for that evening; `duration` is the estimate in minutes.',
      inputSchema: z
        .object({
          title: z.string().min(1),
          notes: z.string().default(''),
          when: WhenInput.optional(),
          daypart: DaypartInput.nullable().optional(),
          duration: DurationInput.nullable().optional(),
          deadline: DateInput.nullable().default(null),
          project: Ref.optional(),
          heading: Ref.optional().describe('Heading within the project'),
          area: Ref.optional(),
          tags: z.array(Ref).default([]),
          createTags: z.boolean().default(false),
          checklist: z.array(z.string()).default([]),
          repeat: RepeatInput.optional(),
          reminder: ReminderInput.nullable().optional(),
          assignee: AssigneeInput.optional(),
        })
        // Unknown fields are refused, not ignored: `evening` and `time` were removed before 1.0.
        .strict(),
      annotations: { destructiveHint: false },
    },
    (input) =>
      run(async (ws) => {
        const assigneeId =
          input.assignee === undefined ? null : await resolveAssignee(client, input.assignee)
        if (input.project && input.area)
          throw new ToolError('A task has a project or an area, not both')
        const project = input.project ? findProject(ws, input.project) : null
        const area = input.area ? findArea(ws, input.area) : null
        const heading = project && input.heading ? findHeading(ws, project, input.heading) : null
        const inContainer = project !== null || area !== null
        const when = input.when
          ? parseWhen(input.when, ws.today)
          : inContainer
            ? { kind: 'anytime' as const }
            : { kind: 'inbox' as const }
        if (when.kind === 'inbox' && inContainer)
          throw new ToolError('A task in a project or area cannot be in the Inbox')
        const tagIds = resolveTags(client, ws, input.tags, input.createTags)
        const siblings = project
          ? views
              .projectTasks(ws.tasks, project.id)
              .filter((t) => t.headingId === (heading?.id ?? null))
          : area
            ? views.areaTasks(ws.tasks, area.id)
            : views.inbox(ws.tasks)
        const task = newTask({
          title: input.title,
          notes: input.notes,
          when,
          deadline: input.deadline ? parseDate(input.deadline, ws.today) : null,
          projectId: project?.id ?? null,
          headingId: heading?.id ?? null,
          areaId: area?.id ?? null,
          tagIds,
          order: orderBetween(siblings.at(-1)?.order ?? null, null),
          assigneeId,
          duration: input.duration ?? null,
        })
        Object.assign(task, scheduleInput(task, input, ws.today))
        client.create('task', task)
        let order: string | null = null
        for (const title of input.checklist) {
          order = orderBetween(order, null)
          client.create('checklistItem', newChecklistItem({ title, taskId: task.id, order }))
        }
        if (input.repeat) {
          const after = client.snapshot()
          const created = after.tasks.find((t) => t.id === task.id)
          if (created) setRepeat(client, after, created, parseRepeat(input.repeat, ws.today))
        }
        return taskDetail(client.snapshot(), findTask(client.snapshot(), task.id))
      }),
  )

  server.registerTool(
    'update_task',
    {
      title: 'Update a task',
      description:
        'Changes fields of a task. Omitted fields stay as they are. `project`, `area` or `heading` move the task; `tags` replaces all tags; `checklist` replaces the checklist; `repeat: null` stops repeating; `assignee` assigns it (null unassigns); `daypart` and `duration` null clear them.',
      inputSchema: z
        .object({
          id: TaskId,
          title: z.string().min(1).optional(),
          notes: z.string().optional(),
          when: WhenInput.optional(),
          daypart: DaypartInput.nullable().optional(),
          duration: DurationInput.nullable().optional(),
          deadline: DateInput.nullable().optional(),
          project: Ref.nullable().optional().describe('null removes the task from its project'),
          heading: Ref.nullable().optional(),
          area: Ref.nullable().optional(),
          tags: z.array(Ref).optional(),
          createTags: z.boolean().default(false),
          checklist: ChecklistInput.optional(),
          repeat: RepeatInput.nullable().optional(),
          reminder: ReminderInput.nullable().optional(),
          assignee: AssigneeInput.optional(),
        })
        // Unknown fields are refused, not ignored: `evening` and `time` were removed before 1.0.
        .strict(),
      annotations: { destructiveHint: false, idempotentHint: true },
    },
    (input) =>
      run(async (ws) => {
        const task = findTask(ws, input.id)
        const fields: Record<string, unknown> = {}
        if (input.assignee !== undefined) {
          const assigneeId = await resolveAssignee(client, input.assignee)
          if (assigneeId !== task.assigneeId) fields.assigneeId = assigneeId
        }
        if (input.title !== undefined) fields.title = input.title
        if (input.notes !== undefined) fields.notes = input.notes
        if (input.duration !== undefined && input.duration !== task.duration) {
          fields.duration = input.duration
        }
        if (input.deadline !== undefined) {
          fields.deadline = input.deadline === null ? null : parseDate(input.deadline, ws.today)
        }
        if (input.tags !== undefined) {
          fields.tagIds = resolveTags(client, ws, input.tags, input.createTags)
        }
        if (
          input.project !== undefined ||
          input.area !== undefined ||
          input.heading !== undefined
        ) {
          Object.assign(fields, moveFieldsFor(ws, task, input))
        }
        // After the move: leaving the Inbox defaults to Anytime, a given `when` wins.
        // Only 'inbox' loses from a move into a project or area.
        if (input.when !== undefined) {
          const when = parseWhen(input.when, ws.today)
          const intoContainer = fields.projectId != null || fields.areaId != null
          if (!(when.kind === 'inbox' && intoContainer)) fields.when = when
        }
        Object.assign(fields, scheduleInput({ ...task, ...fields } as Task, input, ws.today))
        commitTask(client, ws, task, fields)
        if (input.checklist !== undefined) replaceChecklist(client, ws, task, input.checklist)
        if (input.repeat !== undefined) {
          const fresh = client.snapshot()
          const current = findTask(fresh, task.id)
          if (input.repeat === null) stopRepeat(client, fresh, current)
          else setRepeat(client, fresh, current, parseRepeat(input.repeat, ws.today))
        }
        return taskDetail(client.snapshot(), findTask(client.snapshot(), task.id))
      }),
  )

  server.registerTool(
    'complete_task',
    {
      title: 'Complete a task',
      description: 'Marks a task as done. A repeating task gets its next occurrence.',
      inputSchema: z.object({ id: TaskId }),
      annotations: { destructiveHint: false },
    },
    ({ id }) =>
      run((ws) => {
        const task = findTask(ws, id)
        if (task.status !== 'open') throw new ToolError('Task is not open')
        toggleTask(client, ws, task)
        return { completed: task.id }
      }),
  )

  server.registerTool(
    'reopen_task',
    {
      title: 'Reopen a task',
      description: 'Puts a completed or canceled task back among the open ones.',
      inputSchema: z.object({ id: TaskId }),
      annotations: { destructiveHint: false, idempotentHint: true },
    },
    ({ id }) =>
      run((ws) => {
        const task = findTask(ws, id)
        if (task.status === 'open') throw new ToolError('Task is already open')
        toggleTask(client, ws, task)
        return { reopened: task.id }
      }),
  )

  server.registerTool(
    'cancel_task',
    {
      title: 'Cancel a task',
      description: 'Closes a task without doing it; it goes to the Logbook as canceled.',
      inputSchema: z.object({ id: TaskId }),
      annotations: { destructiveHint: false },
    },
    ({ id }) =>
      run((ws) => {
        const task = findTask(ws, id)
        if (task.status === 'open') {
          // Like a completion: an instance of a repeating task gets its next one.
          cancelTask(client, ws, task)
        } else {
          client.mutate('task', task.id, {
            status: 'canceled',
            completedAt: new Date().toISOString(),
          })
        }
        return { canceled: task.id }
      }),
  )

  server.registerTool(
    'delete_task',
    {
      title: 'Delete a task',
      description: 'Deletes a task. For a repeating task this skips the occurrence.',
      inputSchema: z.object({ id: TaskId }),
      annotations: { destructiveHint: true },
    },
    ({ id }) =>
      run((ws) => {
        const task = findTask(ws, id)
        deleteTask(client, ws, task)
        return { deleted: task.id }
      }),
  )

  server.registerTool(
    'convert_task_to_project',
    {
      title: 'Convert a task to a project',
      description:
        "Turns a task that turned out to be bigger into a project: same title, notes, tags, plan date (the Inbox becomes Anytime) and deadline, in the task's area (or the area of its project). Each checklist item becomes a task in the project, ticked items completed. The task itself is deleted. Needs edit where the task is and the right to create a project in that area. Returns the new project; consider phrasing its title as the desired outcome.",
      inputSchema: z.object({ id: TaskId }),
      annotations: { destructiveHint: true },
    },
    ({ id }) =>
      run((ws) => {
        const project = convertTaskToProject(client, ws, findTask(ws, id))
        return projectRow(client.snapshot(), project)
      }),
  )

  server.registerTool(
    'create_project',
    {
      title: 'Create a project',
      description: 'Creates a project, optionally in an area and with a plan date or deadline.',
      inputSchema: z.object({
        title: z.string().min(1),
        notes: z.string().default(''),
        area: Ref.optional(),
        when: WhenInput.optional().describe(
          "'anytime' (default), 'someday', 'today', 'tomorrow' or a date",
        ),
        deadline: DateInput.nullable().default(null),
        tags: z.array(Ref).default([]),
        createTags: z.boolean().default(false),
        headings: z.array(z.string()).default([]),
      }),
      annotations: { destructiveHint: false },
    },
    (input) =>
      run((ws) => {
        const area = input.area ? findArea(ws, input.area) : null
        const when = input.when ? parseWhen(input.when, ws.today) : { kind: 'anytime' as const }
        if (when.kind === 'inbox') throw new ToolError('A project cannot be in the Inbox')
        const siblings = views.projectsOf(ws.projects, area?.id ?? null)
        const project = newProject({
          title: input.title,
          notes: input.notes,
          areaId: area?.id ?? null,
          when,
          deadline: input.deadline ? parseDate(input.deadline, ws.today) : null,
          tagIds: resolveTags(client, ws, input.tags, input.createTags),
          order: orderBetween(siblings.at(-1)?.order ?? null, null),
        })
        client.create('project', project)
        let order: string | null = null
        for (const title of input.headings) {
          order = orderBetween(order, null)
          client.create('heading', newHeading({ title, projectId: project.id, order }))
        }
        return projectRow(client.snapshot(), project)
      }),
  )

  server.registerTool(
    'update_project',
    {
      title: 'Update a project',
      description:
        'Changes title, notes, area, plan date, deadline, tags or review frequency of a project. Every project has a review frequency (default: every week); see review_queue.',
      inputSchema: z.object({
        id: z.string(),
        title: z.string().min(1).optional(),
        notes: z.string().optional(),
        area: Ref.nullable().optional(),
        when: z
          .string()
          .optional()
          .describe("'anytime', 'someday', 'today', 'tomorrow' or a date YYYY-MM-DD"),
        deadline: DateInput.nullable().optional(),
        tags: z.array(Ref).optional(),
        createTags: z.boolean().default(false),
        reviewEvery: ReviewEveryInput.optional(),
      }),
      annotations: { destructiveHint: false, idempotentHint: true },
    },
    (input) =>
      run((ws) => {
        const project = findProject(ws, input.id)
        const fields: Record<string, unknown> = {}
        if (input.title !== undefined) fields.title = input.title
        if (input.notes !== undefined) fields.notes = input.notes
        if (input.area !== undefined)
          fields.areaId = input.area === null ? null : findArea(ws, input.area).id
        if (input.when !== undefined) {
          const when = parseWhen(input.when, ws.today)
          if (when.kind === 'inbox') throw new ToolError('A project cannot be in the Inbox')
          fields.when = when
        }
        if (input.deadline !== undefined) {
          fields.deadline = input.deadline === null ? null : parseDate(input.deadline, ws.today)
        }
        if (input.tags !== undefined)
          fields.tagIds = resolveTags(client, ws, input.tags, input.createTags)
        if (input.reviewEvery !== undefined) fields.reviewEvery = input.reviewEvery
        if (Object.keys(fields).length > 0) client.mutate('project', project.id, fields)
        return projectRow(client.snapshot(), { ...project, ...fields } as Project)
      }),
  )

  server.registerTool(
    'complete_project',
    {
      title: 'Complete a project',
      description:
        'Marks a project as done (its open tasks disappear from the lists). To reopen it use reopen_project.',
      inputSchema: z.object({
        id: Ref,
        reopen: z
          .boolean()
          .default(false)
          .describe('Deprecated, use reopen_project: true reopens a completed project'),
      }),
      annotations: { destructiveHint: false, idempotentHint: true },
    },
    ({ id, reopen }) => run((ws) => setProjectOpen(ws, id, reopen)),
  )

  server.registerTool(
    'reopen_project',
    {
      title: 'Reopen a project',
      description: 'Puts a completed or canceled project back among the open ones.',
      inputSchema: z.object({ id: Ref }),
      annotations: { destructiveHint: false, idempotentHint: true },
    },
    ({ id }) => run((ws) => setProjectOpen(ws, id, true)),
  )

  /** Completes (reopen false) or reopens a project; refuses when it already is so. */
  function setProjectOpen(ws: Snapshot, id: string, reopen: boolean) {
    // Reopening needs a closed project, which findProject (open ones only) never finds.
    const project = reopen ? findClosedProject(ws, id) : findProject(ws, id)
    if ((project.status === 'open') === reopen) {
      throw new ToolError(reopen ? 'Project is already open' : 'Project is already closed')
    }
    toggleProject(client, project)
    return { project: project.id, status: reopen ? 'open' : 'completed' }
  }

  server.registerTool(
    'delete_project',
    {
      title: 'Delete a project',
      description:
        'Deletes a project together with its headings and all its tasks, like deleting it in the app. Needs Manage on that project (or on its area, or on Everything); with less it refuses. Only when the user asked for it; to finish a project use complete_project.',
      inputSchema: z.object({ id: Ref }),
      annotations: { destructiveHint: true },
    },
    ({ id }) =>
      run(async (ws) => {
        const project = findProject(ws, id)
        await requireManage(client, `deleting the project "${project.title}"`, {
          kind: 'project',
          projectId: project.id,
          areaId: project.areaId,
        })
        deleteProject(client, ws, project)
        return { deleted: project.id }
      }),
  )

  server.registerTool(
    'create_area',
    {
      title: 'Create an area',
      description:
        'Creates an area of responsibility, optionally with an icon, a colour and a review frequency (default: every week).',
      inputSchema: z.object({
        title: z.string().min(1),
        icon: z.enum(AREA_ICONS).optional(),
        color: z.enum(AREA_COLORS).optional(),
        reviewEvery: ReviewEveryInput.optional(),
      }),
      annotations: { destructiveHint: false },
    },
    ({ title, icon, color, reviewEvery }) =>
      run((ws) => {
        const last = views.openAreas(ws.areas).at(-1)
        const area = newArea({
          title,
          order: orderBetween(last?.order ?? null, null),
          icon: icon ?? null,
          color: color === 'gray' ? null : (color ?? null),
          reviewEvery: reviewEvery ?? null,
        })
        client.create('area', area)
        return areaRow(client.snapshot(), area)
      }),
  )

  server.registerTool(
    'update_area',
    {
      title: 'Update an area',
      description:
        'Changes title, icon, colour or review frequency of an area. Every area has a review frequency (default: every week); see review_queue.',
      inputSchema: z.object({
        id: Ref,
        title: z.string().min(1).optional(),
        icon: z.enum(AREA_ICONS).nullable().optional(),
        color: z.enum(AREA_COLORS).nullable().optional(),
        reviewEvery: ReviewEveryInput.optional(),
      }),
      annotations: { destructiveHint: false, idempotentHint: true },
    },
    (input) =>
      run((ws) => {
        const area = findArea(ws, input.id)
        const fields: Record<string, unknown> = {}
        if (input.title !== undefined) fields.title = input.title
        if (input.icon !== undefined) fields.icon = input.icon
        if (input.color !== undefined) fields.color = input.color === 'gray' ? null : input.color
        if (input.reviewEvery !== undefined) fields.reviewEvery = input.reviewEvery
        if (Object.keys(fields).length > 0) client.mutate('area', area.id, fields)
        return areaRow(client.snapshot(), { ...area, ...fields } as Area)
      }),
  )

  server.registerTool(
    'delete_area',
    {
      title: 'Delete an area',
      description:
        'Deletes an area with everything in it: its projects (with their headings and tasks) and its loose tasks, like deleting it in the app. Needs Manage on that area (or on Everything); with less it refuses. Only when the user asked for it.',
      inputSchema: z.object({ id: Ref }),
      annotations: { destructiveHint: true },
    },
    ({ id }) =>
      run(async (ws) => {
        const area = findArea(ws, id)
        await requireManage(client, `deleting the area "${area.title}"`, {
          kind: 'area',
          areaId: area.id,
        })
        deleteArea(client, ws, area)
        return { deleted: area.id }
      }),
  )

  server.registerTool(
    'create_heading',
    {
      title: 'Create a heading',
      description: 'Adds a heading at the end of a project.',
      inputSchema: z.object({ project: Ref, title: z.string().min(1) }),
      annotations: { destructiveHint: false },
    },
    (input) =>
      run((ws) => {
        const project = findProject(ws, input.project)
        const last = views.headingsOf(ws.headings, project.id).at(-1)
        const heading = newHeading({
          title: input.title,
          projectId: project.id,
          order: orderBetween(last?.order ?? null, null),
        })
        client.create('heading', heading)
        return { id: heading.id, title: heading.title, project: project.id }
      }),
  )

  server.registerTool(
    'create_tag',
    {
      title: 'Create a tag',
      description:
        'Creates a tag, optionally under a parent tag. Only when the user asked for a new tag.',
      inputSchema: z.object({ title: z.string().min(1), parent: Ref.optional() }),
      annotations: { destructiveHint: false },
    },
    (input) =>
      run((ws) => {
        const parent = input.parent ? findTag(ws, input.parent) : null
        const tag = createTag(client, ws, input.title, parent?.id ?? null)
        return { id: tag.id, title: tag.title, parent: parent?.title ?? null }
      }),
  )

  server.registerTool(
    'update_heading',
    {
      title: 'Rename a heading',
      description:
        "Renames a heading of a project, like renaming it in the app; its tasks stay under it. Name the heading by id, or by its exact title; pass `project` when that title is not unique. Needs Manage on the heading's project (or on its area, or on Everything); with less it refuses.",
      inputSchema: z.object({
        id: HeadingRef,
        project: Ref.optional().describe(
          'The project of the heading; needed for a title that is used in more than one project',
        ),
        title: z.string().min(1),
      }),
      annotations: { destructiveHint: false, idempotentHint: true },
    },
    (input) =>
      run(async (ws) => {
        const { heading, project } = findHeadingRef(ws, input.id, input.project)
        const title = input.title.trim()
        if (!title) throw new ToolError('A heading needs a title')
        await requireManage(
          client,
          `renaming the heading "${heading.title}"`,
          projectPlace(project),
        )
        if (title !== heading.title) client.mutate('heading', heading.id, { title })
        return { id: heading.id, title, project: project.id }
      }),
  )

  server.registerTool(
    'delete_heading',
    {
      title: 'Delete a heading',
      description:
        "Deletes a heading, like deleting it in the app. Its tasks are not deleted: they stay in the project without a heading (open and completed ones, and repeating tasks). Name the heading by id, or by its exact title; pass `project` when that title is not unique. Needs Manage on the heading's project (or on its area, or on Everything); with less it refuses. Only when the user asked for it.",
      inputSchema: z.object({
        id: HeadingRef,
        project: Ref.optional().describe(
          'The project of the heading; needed for a title that is used in more than one project',
        ),
      }),
      annotations: { destructiveHint: true },
    },
    (input) =>
      run(async (ws) => {
        const { heading, project } = findHeadingRef(ws, input.id, input.project)
        await requireManage(
          client,
          `deleting the heading "${heading.title}"`,
          projectPlace(project),
        )
        const kept = ws.tasks.filter(
          (t) => !t.deleted && t.repeat === null && t.headingId === heading.id,
        ).length
        deleteHeading(client, ws, heading)
        return { deleted: heading.id, project: project.id, tasksKeptWithoutHeading: kept }
      }),
  )

  server.registerTool(
    'update_tag',
    {
      title: 'Rename a tag',
      description:
        'Renames a tag, like renaming it in Settings: every task and project with the tag shows the new name. Tag names are lowercase; another tag with the same name is refused. Needs Manage on Everything, because a tag is in every list; with less it refuses.',
      inputSchema: z.object({ id: Ref, title: z.string().min(1) }),
      annotations: { destructiveHint: false, idempotentHint: true },
    },
    (input) =>
      run(async (ws) => {
        const tag = findTag(ws, input.id)
        await requireManageAll(client, `renaming the tag "${tag.title}"`)
        const issue = nameIssue(ws.tags, tag, input.title, (t) => client.spaceOfRecord('tag', t.id))
        if (issue === 'empty') throw new ToolError('A tag needs a name')
        if (issue === 'taken')
          throw new ToolError(`Another tag is already called "${normalizeTagTitle(input.title)}"`)
        const title = normalizeTagTitle(input.title)
        if (title !== tag.title) client.mutate('tag', tag.id, { title })
        const parent = tag.parentId ? ws.tags.find((t) => t.id === tag.parentId) : undefined
        return { id: tag.id, title, parent: parent && !parent.deleted ? parent.title : null }
      }),
  )

  server.registerTool(
    'delete_tag',
    {
      title: 'Delete a tag',
      description:
        'Deletes a tag, like deleting it in Settings. The tasks and projects that had it are not deleted: only the tag comes off them. Tags nested under it move to the top level. Needs Manage on Everything, because a tag is in every list; with less it refuses. Only when the user asked for it.',
      inputSchema: z.object({ id: Ref }),
      annotations: { destructiveHint: true },
    },
    (input) =>
      run(async (ws) => {
        const tag = findTag(ws, input.id)
        await requireManageAll(client, `deleting the tag "${tag.title}"`)
        const result = {
          deleted: tag.id,
          untaggedTasks: ws.tasks.filter(
            (t) => !t.deleted && t.repeat === null && t.tagIds.includes(tag.id),
          ).length,
          untaggedProjects: ws.projects.filter((p) => !p.deleted && p.tagIds.includes(tag.id))
            .length,
          movedToTopLevel: ws.tags
            .filter((t) => !t.deleted && t.parentId === tag.id)
            .map((t) => t.title),
        }
        deleteTag(client, ws, tag.id)
        return result
      }),
  )

  registerActivityTool(server, client)
  registerReviewTools(server, client, {
    run,
    fail: (message) => {
      throw new ToolError(message)
    },
    findProject,
    findArea,
    taskRow,
  })

  return server
}

/**
 * Refuses unless the agent has Manage on `place` (the owner and unrestricted
 * clients always pass). `doing` names the action, e.g. `deleting the project "X"`.
 */
async function requireManage(client: DingenClient, doing: string, place: Place): Promise<void> {
  const grants = await client.grants()
  if (levelFor(grants, place) !== 'manage') {
    throw new ToolError(
      `Not allowed: ${doing} needs Manage on it (or on Everything); this agent has less. Ask the user to raise the agent's access, or to do it themselves.`,
    )
  }
}

/** Refuses unless the agent has Manage on Everything, as the server does for changing a tag. */
async function requireManageAll(client: DingenClient, doing: string): Promise<void> {
  const grants = await client.grants()
  if (grants !== null && !grants.some((g) => g.scope === 'all' && g.level === 'manage')) {
    throw new ToolError(
      `Not allowed: ${doing} needs Manage on Everything, because a tag is in every list; this agent has less. Ask the user to raise the agent's access, or to do it themselves.`,
    )
  }
}

/** Where a project's headings live, for the access check. */
function projectPlace(project: Project): Place {
  return { kind: 'project', projectId: project.id, areaId: project.areaId }
}

// ---------- lookups

function available(ws: Snapshot): Task[] {
  return views.available(ws.tasks, ws.projects)
}

function listTasks(ws: Snapshot, list: z.infer<typeof ListName>): Task[] {
  const avail = available(ws)
  switch (list) {
    case 'inbox':
      return views.inbox(avail)
    case 'today':
      return views.today(avail, ws.today)
    case 'upcoming':
      return views.upcoming(avail, ws.today)
    case 'anytime':
      return views.anytime(views.notInWaitingProject(avail, ws.projects, ws.today), ws.today)
    case 'someday':
      return views.someday(avail)
    case 'logbook':
      return views.logbook(ws.tasks)
  }
}

function byRef<T extends { id: string; title: string }>(items: T[], ref: string, what: string): T {
  const byId = items.find((i) => i.id === ref)
  if (byId) return byId
  const needle = ref.trim().toLowerCase()
  const matches = items.filter((i) => i.title.trim().toLowerCase() === needle)
  if (matches.length === 1) return matches[0] as T
  if (matches.length > 1)
    throw new ToolError(`More than one ${what} is called "${ref}"; use the id`)
  throw new ToolError(`No ${what} "${ref}"`)
}

function findTask(ws: Snapshot, id: string): Task {
  const task = ws.tasks.find((t) => t.id === id && t.repeat === null)
  if (!task) throw new ToolError(`No task with id ${id}`)
  return task
}

function findProject(ws: Snapshot, ref: string): Project {
  return byRef(ws.projects.filter(views.isOpen), ref, 'project')
}

/** A completed or cancelled project, to reopen it. */
function findClosedProject(ws: Snapshot, ref: string): Project {
  return byRef(
    ws.projects.filter((p) => !p.deleted && p.status !== 'open'),
    ref,
    'completed project',
  )
}

function findArea(ws: Snapshot, ref: string): Area {
  return byRef(views.openAreas(ws.areas), ref, 'area')
}

/** By id, or by name ignoring case and extra spaces (tag names are lowercase, plan 23). */
function findTag(ws: Snapshot, ref: string): Tag {
  const live = ws.tags.filter((t) => !t.deleted)
  const byId = live.find((t) => t.id === ref)
  if (byId) return byId
  const match = byRef(
    live.map((t) => ({ id: t.id, title: normalizeTagTitle(t.title) })),
    normalizeTagTitle(ref),
    'tag',
  )
  return live.find((t) => t.id === match.id) as Tag
}

/**
 * A heading in an open project, by id or exact title. A title used by more
 * than one heading (in one project, or across projects without `projectRef`)
 * is refused with the places it is in, so the caller can pick.
 */
function findHeadingRef(
  ws: Snapshot,
  ref: string,
  projectRef: string | undefined,
): { heading: Heading; project: Project } {
  const projects = projectRef ? [findProject(ws, projectRef)] : ws.projects.filter(views.isOpen)
  const byProject = new Map(projects.map((p) => [p.id, p]))
  const live = ws.headings.filter((h) => !h.deleted && byProject.has(h.projectId))
  const withProject = (heading: Heading) => ({
    heading,
    project: byProject.get(heading.projectId) as Project,
  })
  const byId = live.find((h) => h.id === ref)
  if (byId) return withProject(byId)
  const needle = ref.trim().toLowerCase()
  const matches = live.filter((h) => h.title.trim().toLowerCase() === needle)
  if (matches.length === 1) return withProject(matches[0] as Heading)
  const inProject = projectRef ? ` in project "${(projects[0] as Project).title}"` : ''
  if (matches.length > 1) {
    const titles = [...new Set(matches.map((h) => byProject.get(h.projectId)?.title))]
    if (titles.length === 1)
      throw new ToolError(
        `More than one heading in project "${titles[0]}" is called "${ref}"; use the id`,
      )
    throw new ToolError(
      `More than one heading is called "${ref}" (in ${titles.map((t) => `"${t}"`).join(', ')}); pass \`project\` or use the id`,
    )
  }
  throw new ToolError(`No heading "${ref}"${inProject}`)
}

function findHeading(ws: Snapshot, project: Project, ref: string): Heading {
  return byRef(views.headingsOf(ws.headings, project.id), ref, 'heading')
}

function resolveTags(
  client: DingenClient,
  ws: Snapshot,
  refs: string[],
  create: boolean,
): string[] {
  const ids: string[] = []
  for (const ref of refs) {
    try {
      ids.push(findTag(ws, ref).id)
    } catch (err) {
      if (!create)
        throw new ToolError(`${(err as Error).message}. Pass createTags: true to create it.`)
      ids.push(createTag(client, ws, ref, null).id)
    }
  }
  return [...new Set(ids)]
}

function createTag(
  client: DingenClient,
  ws: Snapshot,
  title: string,
  parentId: string | null,
): Tag {
  const clean = normalizeTagTitle(title)
  if (!clean) throw new ToolError('A tag needs a name')
  const same = ws.tags.find(
    (t) => !t.deleted && t.parentId === parentId && sameTagTitle(t.title, clean),
  )
  if (same) return same
  const last = [...ws.tags].sort(views.byOrder).at(-1)
  const tag = newTag({
    title: clean,
    parentId,
    order: orderBetween(last?.order ?? null, null),
  })
  client.create('tag', tag)
  ws.tags.push(tag)
  return tag
}

function moveFieldsFor(
  ws: Snapshot,
  task: Task,
  input: {
    project?: string | null | undefined
    area?: string | null | undefined
    heading?: string | null | undefined
  },
): Record<string, unknown> {
  if (input.area) {
    return moveFields(ws, task, { kind: 'area', areaId: findArea(ws, input.area).id })
  }
  if (input.project) {
    const project = findProject(ws, input.project)
    const heading = input.heading ? findHeading(ws, project, input.heading) : null
    return moveFields(ws, task, {
      kind: 'project',
      projectId: project.id,
      headingId: heading?.id ?? null,
    })
  }
  if (input.project === null || input.area === null) return moveFields(ws, task, { kind: 'none' })
  if (input.heading !== undefined) {
    if (!task.projectId)
      throw new ToolError('Task is not in a project, so it cannot have a heading')
    const project = findProject(ws, task.projectId)
    const heading = input.heading ? findHeading(ws, project, input.heading) : null
    return moveFields(ws, task, {
      kind: 'project',
      projectId: project.id,
      headingId: heading?.id ?? null,
    })
  }
  return {}
}

function replaceChecklist(
  client: DingenClient,
  ws: Snapshot,
  task: Task,
  items: z.infer<typeof ChecklistInput>,
): void {
  const existing = ws.checklistByTask.get(task.id) ?? []
  const keep = new Set(items.map((i) => i.id).filter((id): id is string => Boolean(id)))
  for (const old of existing) {
    if (!keep.has(old.id)) client.mutate('checklistItem', old.id, { deleted: true })
  }
  let order: string | null = null
  const next: ChecklistItem[] = []
  for (const item of items) {
    order = orderBetween(order, null)
    const current = item.id ? existing.find((e) => e.id === item.id) : undefined
    if (current) {
      const fields: Record<string, unknown> = {}
      if (current.title !== item.title) fields.title = item.title
      if (current.done !== item.done) fields.done = item.done
      if (current.order !== order) fields.order = order
      if (Object.keys(fields).length > 0) client.mutate('checklistItem', current.id, fields)
      next.push({ ...current, title: item.title, done: item.done, order })
    } else {
      const created = newChecklistItem({
        title: item.title,
        done: item.done,
        taskId: task.id,
        order,
      })
      client.create('checklistItem', created)
      next.push(created)
    }
  }
  mirrorChecklist(client, ws, task, next)
}

// ---------- parsing

function parseDate(input: string, today: string): string {
  if (input === 'today') return today
  if (input === 'tomorrow') return addDays(today, 1)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input)) throw new ToolError(`Not a date: "${input}"`)
  return input
}

function parseWhen(input: string, today: string): When {
  switch (input) {
    case 'inbox':
    case 'anytime':
    case 'someday':
      return { kind: input }
    default:
      return { kind: 'date', date: parseDate(input, today) }
  }
}

/** Daypart and reminder from tool input, as task fields; needs a date. */
function scheduleInput(
  task: Task,
  input: {
    daypart?: Daypart | null | undefined
    reminder?: string | null | undefined
  },
  today: string,
): Record<string, unknown> {
  if (input.daypart === undefined && input.reminder === undefined) return {}
  if (task.when.kind !== 'date') {
    if (!input.daypart && !input.reminder) return {}
    throw new ToolError('A daypart or reminder needs a date in `when`')
  }
  const date = task.when.date
  let reminder: Reminder | null | undefined
  if (input.reminder === null || input.reminder === undefined) reminder = input.reminder
  else {
    const m = input.reminder.trim().match(/^(?:(\S+)[ T])?(\d{2}:\d{2})$/)
    const time = m?.[2]
    if (!m || !time || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))
      throw new ToolError(`Not a reminder: "${input.reminder}"`)
    const daysBefore = m[1] ? daysBetween(parseDate(m[1], today), date) : 0
    if (daysBefore < 0) throw new ToolError("A reminder cannot be after the task's date")
    if (daysBefore > 365) throw new ToolError('A reminder can be at most a year before')
    reminder = { daysBefore, time }
  }
  const given: Record<string, unknown> = {}
  if (input.daypart !== undefined) given.daypart = input.daypart
  if (reminder !== undefined) given.reminder = reminder
  const fields = { ...upgradeTaskFields(given, { ...task }) }
  if ('reminder' in fields && sameReminder(fields.reminder as Reminder | null, task.reminder))
    delete fields.reminder
  if ('daypart' in fields && fields.daypart === eveningOnly(task.daypart)) delete fields.daypart
  return fields
}

function parseRepeat(input: z.infer<typeof RepeatInput>, today: string): Repeat {
  return Repeat.parse({
    unit: input.unit,
    every: input.every,
    basis: input.basis,
    weekdays: input.weekdays,
    start: input.start ? parseDate(input.start, today) : today,
    until: input.until ? parseDate(input.until, today) : null,
    deadlineDays: input.deadlineDays,
  })
}

// ---------- output

function describeWhen(when: When): string {
  return when.kind === 'date' ? when.date : when.kind
}

function taskRow(ws: Snapshot, t: Task) {
  const project = t.projectId ? ws.projects.find((p) => p.id === t.projectId) : null
  const area = t.areaId ? ws.areas.find((a) => a.id === t.areaId) : null
  const heading = t.headingId ? ws.headings.find((h) => h.id === t.headingId) : null
  const checklist = views.checklistProgress(ws.checklistByTask.get(t.id) ?? [])
  const template = t.templateId ? ws.templateById.get(t.templateId) : undefined
  return {
    id: t.id,
    title: t.title,
    status: t.status,
    when: describeWhen(t.when),
    ...(eveningOnly(t.daypart) ? { daypart: 'evening' } : {}),
    ...(t.duration ? { duration: t.duration } : {}),
    ...(t.reminder && t.when.kind === 'date'
      ? { reminder: `${addDays(t.when.date, -t.reminder.daysBefore)} ${t.reminder.time}` }
      : {}),
    ...(t.deadline ? { deadline: t.deadline } : {}),
    ...(project ? { project: project.title } : {}),
    ...(heading ? { heading: heading.title } : {}),
    ...(area ? { area: area.title } : {}),
    ...(t.tagIds.length > 0 ? { tags: tagTitles(ws, t.tagIds) } : {}),
    ...(t.notes ? { notes: t.notes.length > 120 ? `${t.notes.slice(0, 120)}…` : t.notes } : {}),
    ...(checklist.total > 0 ? { checklist: `${checklist.done}/${checklist.total}` } : {}),
    ...(template?.repeat ? { repeats: describeRepeat(template.repeat) } : {}),
    ...(t.completedAt ? { completedAt: t.completedAt } : {}),
    ...(t.assigneeId ? { assigneeId: t.assigneeId } : {}),
  }
}

function taskDetail(ws: Snapshot, t: Task) {
  const template = t.templateId ? ws.templateById.get(t.templateId) : undefined
  return {
    ...taskRow(ws, t),
    notes: t.notes,
    projectId: t.projectId,
    headingId: t.headingId,
    areaId: t.areaId,
    tagIds: t.tagIds,
    checklistItems: (ws.checklistByTask.get(t.id) ?? []).map((i) => ({
      id: i.id,
      title: i.title,
      done: i.done,
    })),
    repeat: template?.repeat ?? null,
    assigneeId: t.assigneeId,
    createdAt: t.createdAt,
  }
}

function projectRow(ws: Snapshot, p: Project) {
  const area = p.areaId ? ws.areas.find((a) => a.id === p.areaId) : null
  const open = ws.tasks.filter((t) => t.projectId === p.id && views.isOpen(t)).length
  return {
    id: p.id,
    title: p.title,
    status: p.status,
    when: describeWhen(p.when),
    ...(p.deadline ? { deadline: p.deadline } : {}),
    ...(area ? { area: area.title } : {}),
    ...(p.tagIds.length > 0 ? { tags: tagTitles(ws, p.tagIds) } : {}),
    ...(p.notes ? { notes: p.notes } : {}),
    openTasks: open,
    headings: views.headingsOf(ws.headings, p.id).map((h) => ({ id: h.id, title: h.title })),
    reviewEvery: reviewEveryOf(p),
    reviewedAt: p.reviewedAt,
  }
}

function tagTitles(ws: Snapshot, ids: string[]): string[] {
  return ids.map((id) => ws.tags.find((t) => t.id === id)?.title ?? id)
}

function describeRepeat(rule: Repeat): string {
  const unit = rule.every === 1 ? rule.unit : `${rule.every} ${rule.unit}s`
  const days =
    rule.unit === 'week' && rule.weekdays.length > 0
      ? ` on ${rule.weekdays.map((d) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d]).join(', ')}`
      : ''
  const basis = rule.basis === 'completion' ? ' after completion' : ''
  const until = rule.until ? ` until ${rule.until}` : ''
  return `every ${unit}${days}${basis}${until}`
}
