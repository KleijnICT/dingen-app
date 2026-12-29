# Entities

Every entity type of Dingen and its fields, as they travel in the sync
protocol (version 4). The machine-readable form is
`apps/server/test/contract/sync-protocol.json` (JSON Schema, under
`entities`); the cases in `conformance/entities.json` show what is valid.

How entities are created, changed and synced is in [protocol.md](protocol.md).

## Contents

1. [Rules for every entity](#1-rules-for-every-entity)
2. [Value types](#2-value-types)
3. [area](#3-area)
4. [project](#4-project)
5. [heading](#5-heading)
6. [task](#6-task)
7. [checklistItem](#7-checklistitem)
8. [tag](#8-tag)
9. [Repeating tasks](#9-repeating-tasks)
10. [Which list a task is in](#10-which-list-a-task-is-in)
11. [Checking off, undoing and counts](#11-checking-off-undoing-and-counts)
12. [Capturing from outside the app](#12-capturing-from-outside-the-app)

## 1. Rules for every entity

There are six entity types: `area`, `project`, `heading`, `task`,
`checklistItem`, `tag`. The names are case-sensitive.

- A client must ignore entity types it does not know. New types can appear
  in any 1.x release.
- A client must keep fields it does not know: store the whole `data` object
  as it came, and read the fields it understands from it. New optional fields
  can appear in any 1.x release.
- A field marked **default** may be absent in data from an older client or
  server. A client must read an absent field as its default.
- A field without a default is required: a new entity must carry it.
- The server refuses a change with a field it does not know (see
  `validateChange` in the test set). A client must only write the fields in
  this document.
- An entity is never removed. Deleting sets `deleted` to `true`. A client
  hides deleted entities and keeps them in its replica.
- No field refers to a space. The space of an entity is part of the sync
  layer, not of its data (see protocol.md).

Every entity has these fields:

| Field       | Type    | Meaning                                                    |
| ----------- | ------- | ---------------------------------------------------------- |
| `id`        | Id      | Made by the client that creates the entity. Never changes. |
| `createdAt` | Instant | When it was created.                                       |
| `deleted`   | boolean | `true` when deleted.                                       |

## 2. Value types

| Type         | Form                                                                                                                                          | Example                                    |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Id           | A ULID: 26 characters from `0123456789ABCDEFGHJKMNPQRSTVWXYZ`, uppercase. Pattern `^[0-9A-HJKMNP-TV-Z]{26}$`.                                 | `01JCZ3M8K2Q4T6V8X0Z2B4D6F8`               |
| Instant      | ISO 8601 date and time with `Z` or an offset. Clients write UTC with milliseconds.                                                            | `2026-03-10T09:30:00.000Z`                 |
| CalendarDate | `YYYY-MM-DD`, a day as the user sees it, without a time zone. Compares as a plain string.                                                     | `2026-03-10`                               |
| TimeOfDay    | `HH:MM`, 24 hours, `00:00` to `23:59`. Compares as a plain string.                                                                            | `18:30`                                    |
| Order        | A non-empty order key (fractional indexing, see protocol.md). Sort by `order`, then by `id`, as plain strings.                                | `a0V`                                      |
| Status       | `open`, `completed` or `canceled`.                                                                                                            |                                            |
| When         | An object with `kind`: `{ "kind": "inbox" }`, `{ "kind": "anytime" }`, `{ "kind": "someday" }` or `{ "kind": "date", "date": CalendarDate }`. | `{ "kind": "date", "date": "2026-03-10" }` |
| Daypart      | `evening`, or one of the two values that no longer mean anything: `morning` and `afternoon` (§6.1). The evening starts at 18:00.              | `evening`                                  |
| Reminder     | `{ "daysBefore": 0 to 365, "time": TimeOfDay }`: that many days before the task's date, at that time on the device's clock.                   | `{ "daysBefore": 1, "time": "20:00" }`     |
| ReviewEvery  | `{ "n": 1 to 999, "unit": "day" \| "week" \| "month" \| "year" }`.                                                                            | `{ "n": 2, "unit": "week" }`               |
| Repeat       | See [Repeating tasks](#9-repeating-tasks).                                                                                                    |                                            |
| MemberId     | `user:<id>` or `agent:<id>`.                                                                                                                  | `user:01JCZ3M8K2Q4T6V8X0Z2B4D6F8`          |

"T or null" below means the field is always present and can be `null`.

## 3. area

The top level: an area of responsibility that holds projects and tasks.

| Field         | Type                | Default | Meaning                                                                                                                |
| ------------- | ------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------- |
| `title`       | string              |         |                                                                                                                        |
| `order`       | Order               |         | Place among the areas.                                                                                                 |
| `icon`        | string or null      | `null`  | An icon id, or `null` for the default look. A client shows the default for an id it does not know and keeps the value. |
| `color`       | string or null      | `null`  | A colour id, or `null` for the neutral colour. The same rule for unknown ids.                                          |
| `reviewedAt`  | Instant or null     | `null`  | Last time the area was marked reviewed.                                                                                |
| `reviewEvery` | ReviewEvery or null | `null`  | Review frequency; `null` means every week.                                                                             |

Icon ids: `home`, `briefcase`, `building`, `heart`, `heart-pulse`,
`dumbbell`, `wrench`, `hammer`, `server`, `cpu`, `bot`, `code`, `laptop`,
`wallet`, `piggy-bank`, `bitcoin`, `landmark`, `receipt`, `book-open`,
`graduation-cap`, `pen-line`, `palette`, `camera`, `music`, `gamepad`,
`plane`, `car`, `bike`, `trees`, `sprout`, `sun`, `dog`, `baby`, `users`,
`shopping-cart`, `utensils`, `coffee`, `gift`, `calendar`, `clipboard-list`,
`folder`, `archive`, `globe`, `zap`, `shield`, `lightbulb`, `star`, `flag`.
The names follow the Lucide icon set.

Colour ids: `gray` (neutral), `red`, `orange`, `yellow`, `green`, `mint`,
`blue`, `indigo`, `purple`, `pink`.

## 4. project

A result that takes more than one task. In an area, or loose.

| Field         | Type                 | Default | Meaning                                                                |
| ------------- | -------------------- | ------- | ---------------------------------------------------------------------- |
| `title`       | string               |         |                                                                        |
| `notes`       | string               |         | Plain text; `""` when empty.                                           |
| `areaId`      | Id or null           |         | Its area.                                                              |
| `status`      | Status               |         |                                                                        |
| `when`        | When                 |         | A new project is `anytime`. Clients do not put a project in the Inbox. |
| `deadline`    | CalendarDate or null |         |                                                                        |
| `tagIds`      | Id[]                 |         | Its tags.                                                              |
| `order`       | Order                |         | Place among the projects of its area, or among the loose projects.     |
| `completedAt` | Instant or null      |         | Set when `status` leaves `open`, `null` when it is open.               |
| `reviewedAt`  | Instant or null      | `null`  | As for an area.                                                        |
| `reviewEvery` | ReviewEvery or null  | `null`  | As for an area.                                                        |

### 4.1 The head of a project or area on screen

The page of a project or area starts with its title. The members who can
reach it (you and the agents with access, see `access` in the API) are shown
as small badges. On every client and at every width:

- The title is always shown in full. It wraps onto as many lines as it
  needs and is never cut off or shortened with an ellipsis, not even when
  the window gets narrower or the badges arrive after the title.
- The badges sit on their own line under the title, never beside it, so they
  take no width from it.
- At most three badges are shown. With more members, the third place shows
  "+N" instead, where N is the number not shown (four members: two badges
  and "+2"). The full list is in the Members panel.

In the sidebar, a project or area name stays on one line and is cut off
with an ellipsis when it does not fit; the sidebar does not grow for it. The full name is
then available as a tooltip (or the platform's equivalent), and nothing at
the end of the row, such as the arrow that folds an area or a count, covers
the name: the name ends before it.

### 4.2 A project planned for a date

A project can be planned like a task: `when` is a date, Someday or
`anytime`. The project's `when` is **not copied to its tasks**; each task
keeps its own `when` and deadline. What the project's date does (as in
Things):

- While the date is in the future, the project is one row in Upcoming on its
  date, and its tasks are not available yet: its `anytime` tasks are not in
  Anytime (§10).
- From that date on (the date is today or earlier) the project is one row in
  Today (§6.2), and its `anytime` tasks are in Anytime again. The tasks
  themselves do not come into Today; only the project row does.
- A task of the project with its own date or deadline is in Today or
  Upcoming by that date or deadline, whatever the project's date.
- A project on Someday works the same as one with a future date, without an
  end: its `anytime` tasks are not in Anytime.

Conformance: `views` / `lists`, the cases "a project planned for a date".

## 5. heading

A divider within a project.

| Field       | Type   | Default | Meaning                                  |
| ----------- | ------ | ------- | ---------------------------------------- |
| `projectId` | Id     |         | Its project.                             |
| `title`     | string |         |                                          |
| `order`     | Order  |         | Place among the headings of the project. |

Deleting a heading does not delete its tasks. In the same batch, every task
with that `headingId` (open, done or a repeat template) gets
`headingId: null` and stays in the project; then the heading gets
`deleted: true`.

## 6. task

| Field         | Type                       | Default | Meaning                                                                             |
| ------------- | -------------------------- | ------- | ----------------------------------------------------------------------------------- |
| `title`       | string                     |         |                                                                                     |
| `notes`       | string                     |         | Plain text; `""` when empty.                                                        |
| `status`      | Status                     |         |                                                                                     |
| `projectId`   | Id or null                 |         | Its project.                                                                        |
| `headingId`   | Id or null                 |         | Its heading; only with the `projectId` of that heading.                             |
| `areaId`      | Id or null                 |         | Its area, for a task directly in an area.                                           |
| `when`        | When                       |         | A new task is `inbox`.                                                              |
| `daypart`     | Daypart or null            | `null`  | `evening`: planned for the evening of its date (§6.1). Only with a `when` date.     |
| `duration`    | integer 1 to 1440, or null | `null`  | Estimated minutes.                                                                  |
| `reminder`    | Reminder or null           | `null`  | Only with a `when` date.                                                            |
| `deadline`    | CalendarDate or null       |         |                                                                                     |
| `tagIds`      | Id[]                       |         | Its tags.                                                                           |
| `repeat`      | Repeat or null             |         | Not `null`: this task is a template, see below.                                     |
| `templateId`  | Id or null                 | `null`  | The template this task is an instance of.                                           |
| `order`       | Order                      |         | Place among its siblings: in its project and heading, in its area, or in the Inbox. |
| `todayOrder`  | Order or null              | `null`  | Its own place in Today; `null` means: use `order`.                                  |
| `completedAt` | Instant or null            |         | Set when `status` leaves `open`, `null` when it is open.                            |
| `assigneeId`  | MemberId or null           | `null`  | Who the task is assigned to.                                                        |

Rules a client keeps when it writes:

- A task has a project or an area, never both. A task with a `projectId` has
  `areaId: null`.
- A task without a `when` date has `daypart: null` and `reminder: null`.
- A task in a project or area is not `inbox`: leaving the Inbox for a
  container makes it `anytime`; moving back to the Inbox clears `projectId`,
  `headingId` and `areaId`.

The exact writes for each user action are in `conformance/actions.json`.

Data written before 1.0.0-alpha.6 can still carry the fields `evening` and
`time` on a task. They are retired: a client must ignore them and must not
write them.

### 6.1 The evening is the only daypart

A task with a date is planned for that day, or for the evening of that day
(`daypart: "evening"`, shown as "This Evening" when the date is today).
There is no morning and no afternoon.

The field and the sync protocol did not change, so `morning` and
`afternoon` are still valid stored values: older clients wrote them and a
server accepts them. Every client follows two rules:

- **Reading.** `morning` and `afternoon` read as `null` (no daypart)
  everywhere a daypart is read: sections and order of a list, badges, the
  When picker, the suggested reminder time, and what a copy or a next
  instance starts with. Conformance: `dayparts` / `eveningOnly`.
- **Writing.** A client writes only `evening` or `null` to `daypart`. It
  never writes `morning` or `afternoon`: not for a new task, not for the
  next instance of a repeating task, not for a copy, and not when a caller
  (an old tool, an import) names them; those become `null`.

Nothing is migrated and nothing is cleaned up: a task keeps a stored
`morning` or `afternoon` until a client has a reason to write its
`daypart`, and then writes what it reads. In particular:

- Moving such a task to another date writes `daypart: null` along with
  `when`. Setting it to the day it is already on, without a daypart, writes
  nothing (it already reads as none).
- Its place in Today does not change by itself. Morning and afternoon tasks
  used to stand in groups of their own, each sorted by the Today order
  (`todayOrder`, or `order` when that is null). They now stand among the
  tasks of the day, sorted by that same key, so they are interleaved with
  the tasks that never had a daypart. No `todayOrder` is rewritten.
- A reminder is untouched. A reminder is an exact time of its own
  (`daysBefore`, `time`) and never followed the daypart, so it goes off at
  the same moment as before. Only the _suggested_ time for a new reminder
  changed: 19:00 for an evening task, 09:00 for every other task (it was
  13:00 for an afternoon task). Conformance: `dayparts` / `startTime`.

### 6.2 Today and Upcoming on screen

Today, top to bottom:

1. The calendar events of the day, together, in the order of `eventsOnDay`
   (all-day events and middle days first, then by time). Events are not
   spread over parts of the day, and an evening event is not in This
   Evening.
2. The projects planned for today or an earlier day (§4.2).
3. The tasks of the day in their Today order: every task of Today that does
   not read as `evening`.
4. One section "This Evening" with the tasks that read as `evening`, in
   their Today order. It only shows when it has a task (and, where a client
   has drag and drop, while something is dragged, as a place to drop).

Conformance: `today` / `todaySections` gives sections 3 and 4.

Moving a task from the list of the day into This Evening writes
`daypart: "evening"`; moving it back writes `daypart: null`; both together
with its new Today order, and with `when` set to today when it was on an
earlier date.

The When picker offers Today and This Evening as two choices next to each
other: Today writes today's date with `daypart: null`, This Evening writes
today's date with `daypart: "evening"`. Choosing another date keeps a
task's evening. A task on a later date can be planned for the evening of
that day; it then shows a small evening mark in Upcoming and lands in This
Evening when its day comes.

Upcoming, per day: the calendar events of that day first, then the projects
and the tasks. There are no groups within a day; an evening task carries the
evening mark.

### 6.3 A new task in the task panel

A task made with the app's New task button (on the web also the key N)
opens in the task panel with the title focused. Notes, When and List are
open at once, even while empty, so they can be filled in straight away; the
other fields (checklist, deadline, repeat, duration, tags, assignee and the
like) stay folded away until the user adds them. This is not about quick
entry or capturing from outside the app (§12).

Leaving the panel:

- OK, Close and Escape save the task and close the panel. The panel is not
  cleared for another task.
- Enter in the title of a task just created saves it and opens a new empty
  task in the same place, for entering several in a row. Enter in an empty
  title closes the panel.
- A new task closed without a title, notes or checklist is deleted.

## 7. checklistItem

A step within a task.

| Field    | Type    | Default | Meaning                 |
| -------- | ------- | ------- | ----------------------- |
| `taskId` | Id      |         | Its task.               |
| `title`  | string  |         |                         |
| `done`   | boolean |         | Ticked.                 |
| `order`  | Order   |         | Place in the checklist. |

## 8. tag

| Field      | Type       | Default | Meaning                                                                                                     |
| ---------- | ---------- | ------- | ----------------------------------------------------------------------------------------------------------- |
| `title`    | string     |         | Lowercase, trimmed, single spaces (see `conformance/tags.json`). The server normalizes a title that is not. |
| `parentId` | Id or null |         | The tag it is nested under.                                                                                 |
| `order`    | Order      |         | Place among the tags.                                                                                       |

Match a typed name against existing tags after normalizing both, so a tag is
never made twice. Renaming a tag is refused when the new name is empty or
another live tag in the same space has it.

Deleting a tag does not delete what has it. In the same batch, the tag's id
comes off the `tagIds` of every task and project, the tags under it get
`parentId: null`, and then the tag gets `deleted: true`.

## 9. Repeating tasks

A repeating task is two kinds of task entity:

- **The template**: a task with a `repeat` rule. It is hidden: it is in no
  list, gives no reminder, and is never completed. It carries the content that
  every new instance starts with (title, notes, tags, place, daypart,
  duration, reminder) and a checklist of its own.
- **An instance**: a plain task with `repeat: null` and `templateId` set to
  the template. Normally one instance of a template is open at a time; two
  can be open after concurrent changes or in data from before 1.0.0-beta.4
  (see 9.2).

The next instance is not made by the server. The client that completes,
cancels or deletes the open instance creates the next one in the same batch
of changes; 9.1 to 9.3 say exactly what it writes.

**Changing an open instance changes the series.** When the user changes an
open instance's title, notes, tags, place (`projectId`, `headingId`,
`areaId`), daypart, duration or reminder, the client writes the same fields
to its template in the same batch (and mirrors its checklist), so every
later instance follows. Moving
the open instance to another project, area or heading therefore moves the
whole series, and moving it out of every place (to the Inbox, or to no
project and no area) takes the template out as well; the template's `when`,
`order` and `deadline` are never written this way. Moving the open
instance to the Inbox, Anytime or Someday clears its own daypart and
reminder (without a date it has neither), but not the template's: the
series keeps its evening and its reminder, and the next instance with a
date starts with them. A completed or canceled
instance is history: changing or moving it never touches the template.
`conformance/actions.json` pins this ("move a repeating task: …").

The rule:

| Field          | Type                             | Meaning                                                                                                                |
| -------------- | -------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `unit`         | `day`, `week`, `month` or `year` |                                                                                                                        |
| `every`        | integer 1 to 999                 | Every `every` units.                                                                                                   |
| `basis`        | `schedule` or `completion`       | `schedule`: on fixed dates counted from `start`. `completion`: one interval after the day the instance was completed.  |
| `weekdays`     | integers 0 to 6                  | Only for `week` with `schedule`: the weekdays, 0 is Sunday. Empty means the weekday of `start`.                        |
| `start`        | CalendarDate                     | The first date. For months and years its day of the month is the day of every occurrence, shortened in shorter months. |
| `until`        | CalendarDate or null             | No occurrence after this date.                                                                                         |
| `deadlineDays` | integer 0 to 3650, or null       | Each instance gets a deadline this many days after its date; `null` for none.                                          |

Weeks run from Monday: "every 2 weeks" counts weeks from the Monday of the
week of `start`.

The dates are pinned by `conformance/repeat.json`; creating, completing,
canceling, reopening, skipping, changing and stopping by
`conformance/actions.json`.

### 9.1 Making the next instance

Completing (`status: completed`), canceling (`status: canceled`) or deleting
(`deleted: true`) an **open** instance creates the next instance, unless the
rule has ended, the template is gone, or another instance of the template is
open (and not deleted). Completing or canceling writes `completedAt`; let
`T` be that instant. Then:

- the next instance has `createdAt` = `T`, **the very same string** as the
  `completedAt` written to the instance that was completed or canceled;
- every checklist item created with it has `createdAt` = `T` too;
- the next instance is created by one change that holds all its fields, and
  so is each of its checklist items (every new entity is; see "actions" in
  `conformance/README.md`). In the replica all entries of its `fieldTs` are
  therefore one and the same timestamp until something changes a field.

For a deletion `T` is the instant of the deletion; nothing else records it.

The date of the next instance: on basis `schedule` the first occurrence
after the instance's own date, not before today; on basis `completion` one
interval after today. Deleting counts as today for `completion` as well.

While another instance of the template is open, completing, canceling or
deleting an instance creates nothing. The series goes on from the instance
that is completed, canceled or deleted last.

### 9.2 Reopening takes the next instance back

Reopening a completed or canceled instance `R` (`status: open`,
`completedAt: null`) also deletes (`deleted: true`, in the same batch) **the
next instance its completion made**, when that instance is **untouched**.
Otherwise it changes only `R`.

**The next instance its completion made** is the task `N` in the replica
with

- `N.templateId` = `R.templateId` (not null), `N.repeat` = null, `N.id` ≠
  `R.id`, and
- `N.createdAt` = `R.completedAt` as `R` stood before the reopening, compared
  as strings.

There is at most one. When there is none (the completion made none; it was
made by a client older than 1.0.0-beta.4 a millisecond later; `R` is not an
instance) nothing is taken back.

**Untouched** means all of:

1. `N.status` is `open` and `N.deleted` is false;
2. all entries of the `fieldTs` of `N`'s record are the same timestamp (no
   field was written since the change that created it; a field written again
   with the value it had counts as written);
3. for every checklist item whose `taskId` is `N.id`, deleted or not: its
   `createdAt` equals `N.createdAt` (it was created with `N`), and all
   entries of its own `fieldTs` are the same timestamp.

A record without `fieldTs` entries is not untouched. Nothing else is looked
at: not the template, not the content.

So any change to `N` keeps it: a new title or notes, a tick in its checklist,
an item added, removed, renamed or moved, another date, daypart, deadline,
tag or place, a new order because a neighbour was dragged, an assignee,
completing, canceling or deleting it. The reopened instance then stands
beside it, and 9.1 keeps a second next instance from appearing.

What follows from this:

- **Both bases.** The rule is the same for `schedule` and `completion`. On
  `completion` the next instance that a later completion makes counts from
  that later day.
- **Check off, undo, check off again** leaves one open next instance: the
  first is taken back (it stays in the replica, deleted), the second is new.
- **From the Logbook, long after.** If `N` was completed, canceled or
  deleted since, it is not untouched: only `R` reopens, and the instance
  that `N`'s completion made stays (it is not `R`'s). If `N` is still open
  and untouched, however long ago, it is taken back.
- **A deleted instance.** Deleting records no instant, and no client
  restores a deleted task. A client that adds a restore must not take
  anything back: the next instance stays, and 9.1 holds.
- **Only a reopening does this.** Other changes to `R` (also a change of
  `completedAt` on a completed task) take nothing back.

Concurrent devices, with last-writer-wins per field:

| What happens at the same time                                                 | Result after sync, on every device                                                                                                                                                                                      |
| ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Two devices reopen `R`.                                                       | Both write the same: `R` open, `N` deleted.                                                                                                                                                                             |
| One reopens `R` (and deletes `N`), another changes `N`.                       | `R` open, `N` deleted; the change is on the deleted `N`. The fields an open instance shares with its template (title, notes, tags, place, daypart, duration, reminder, checklist) were written to the template as well. |
| The change to `N` arrived before the reopening.                               | `N` is not untouched and stays: two open instances.                                                                                                                                                                     |
| One reopens `R` (and deletes `N`), another completes, cancels or deletes `N`. | `R` open, `N` deleted, and the instance that the other device made after `N` is open: two open instances. 9.1 keeps more from appearing; the user removes one.                                                          |
| One reopens `R` (and deletes `N`), another deletes `R`.                       | No open instance: the series has stopped, the template is still there. Rare, and not repaired by a client; the user reopens or re-creates the task.                                                                     |

A client never repairs these afterwards: it does not delete, restore or
create instances when changes arrive, only when the user acts. (Repairs made
by several devices at once would multiply.)

### 9.3 Several tasks in one go

When one action of the user completes, cancels, reopens or deletes several
tasks (a selection), the client handles them **one after another, in the
order they are given** (the order of the list on screen), each against the
replica as the ones before it left it, and sends all changes as one batch:

- a task listed twice is taken once, at its first place;
- a task that an earlier step of the same action deleted is left out;
- an instance completed, canceled or deleted by an earlier step no longer
  counts as open, so when the selection holds every open instance of a
  template, the last of them creates the next instance (9.1): the series
  goes on;
- an instance created by an earlier step counts as open;
- a record written by an earlier step is not untouched (9.2);
- every step uses the same instant for `completedAt` and `createdAt`.

## 10. Which list a task is in

`when` decides, together with the deadline and the container. The exact
rules and orders are in `conformance/README.md` under "views" and pinned by
`conformance/views.json`.

| List     | Open tasks that                                                                     |
| -------- | ----------------------------------------------------------------------------------- |
| Inbox    | have no project and no area.                                                        |
| Today    | have a date today or earlier, or a deadline today or earlier.                       |
| Upcoming | are not in Today and have a date or a deadline in the future.                       |
| Anytime  | are `anytime`, not in Today, and not in a project on Someday or with a future date. |
| Someday  | are `someday`.                                                                      |
| Logbook  | are completed or canceled (not open).                                               |

Templates and deleted tasks are in no list. Tasks of a project that is
completed, canceled or deleted are only in the Logbook.

A project's date is not copied to its tasks. A project on Someday or with a
date in the future holds its `anytime` tasks back from Anytime until its date
comes; its tasks with their own date or deadline are in Today and Upcoming as
usual (§4.2).

### 10.1 Groups by project or area on screen

Today grouped by project, Anytime and Someday show their tasks in groups:
tasks without a project or area first, then one group per project or area
in sidebar order. Each group has a heading that opens the project or area,
and the heading looks like that project's or area's row in the sidebar:

- A project group: the project's progress circle (the share of its tasks
  that are done, dotted when the project is on Someday) before its title,
  exactly as that client draws it in its own sidebar. This spec does not fix
  the circle's colour.
- An area group: the area's icon in the area's colour before its name. An
  area without an icon gets the default area icon; one without a colour,
  the muted text colour.

The circle and the icon are as large as the heading's text, or a little
larger, and every list that groups by project or area uses the same
heading.

**Open parity point.** The colour of a project's progress circle differs
between clients: the web app uses the app's accent colour, the Linux,
Android and Apple apps the colour of the project's area. Until that is
settled, a client keeps its sidebar colour in the group heading too.

### 10.2 The page title of a list

Every page has its title at the top. Before the title stands the same mark
as before that list's row in the sidebar, as large as the title's text or a
little larger:

- **A fixed list** (Inbox, Today, Upcoming, Anytime, Someday, Logbook, and
  Review, Search and Trash where a client gives them a page with a title):
  the list's icon in the list's colour, exactly as in its sidebar row.
- **An area**: the area's icon in the area's colour; **a project**: the
  project's progress circle. Both as in 10.1.

This holds on every screen width: on a phone, where the sidebar is a drawer
or a separate screen, the page title still has its mark.

### 10.3 Lines between parts of the screen

Decided by Martien on 29 December 2026. The parts of the screen are told
apart by space and by the difference in colour between them, not by lines.
This holds on every screen width, in light and dark.

**No line at rest** in these places:

- under the bar at the top of a page (the title, toolbar or breadcrumb row),
  and above a toolbar at the bottom of a page;
- under the head and above the foot of the sidebar;
- at the top of the task panel, under its head;
- in Settings: under the title and under the tabs;
- between the sidebar, the list and the task panel. Each keeps its own
  background colour (the sidebar darker than the list, the task panel
  lighter), and that difference is the only border.
- In the review on a wide screen, between the folded sidebar (the rail),
  the review queue and the item: the rail keeps the sidebar's colour, the
  queue has the task panel's colour, and the item the list's colour, so
  they read as three parts. The opened item in the queue has the colour of
  a selected task row.

**Resizing.** Where a client lets the user drag the edge between two parts
to change their width, the grip stays where it was and as wide, but it
shows nothing at rest. A line appears on that edge only while the pointer
is over the grip, while dragging, or while the grip has keyboard focus; it
can still be reached and moved with the keyboard.

**A line is allowed** only:

- in something that opens over the page for a moment: a menu, a popover, a
  dialog, the search, a sheet, a task panel that lies over the list; its
  edge may also have a shadow;
- under a bar that stays in place while content scrolls beneath it, and
  only while content is actually under it, when the client would otherwise
  be hard to read. A client with an opaque bar and content that stops at
  its edge needs no line there.

**Not changed by this rule**: the lines under day headings, project or
heading titles and "This Evening" in a list; the separator between the
lists and the areas in the sidebar; lines between sections inside the task
panel or a settings page; and the colours of selection and of the edges of
fields, chips and cards.

## 11. Checking off, undoing and counts

This is behaviour in the user interface, the same in every client. It is not
in the conformance set, except where a line says so.

**A checked-off task lingers.** In every list that shows open tasks (Inbox,
Today, Upcoming, Anytime, Someday, a project, an area) a task whose checkbox
is clicked is completed at once (the change is written and synced right
away) but stays where it is, shown as done, for **4000 ms**. Then it leaves
the list. Clicking its checkbox again within that time reopens it, in place:
`status` back to `open`, `completedAt` to `null`, nothing else changes, so
it keeps its list, project, heading and orders. Each click starts that
task's 4000 ms anew, and every task has its own time: a second task checked
off meanwhile gets its own 4000 ms. For an instance of a repeating task the
reopening also takes back the next instance that the completion made, when
nothing changed it (§9.2, pinned by `conformance/actions.json`).

**Reopening from the Logbook.** A completed or canceled task in the Logbook
is reopened by clicking its checkbox: the same change (`status: open`,
`completedAt: null`; for an instance of a repeating task with §9.2). It
returns to where it was, because `when`, the container and the orders were
never changed. It lingers in the Logbook for
the same 4000 ms, shown as open, on the day and in the place where it stood;
clicking again within that time completes it again. A task of a project that
is itself completed or canceled stays out of the lists until the project is
reopened (§10).

**A selection.** Completing, canceling, reopening or deleting several
selected tasks at once follows §9.3: one after another, in the order of the
list.

**Undoing an action on a selection.** One action on a selection of **two
or more** tasks is easy to make by mistake and hard to repair by hand, so
the client then shows a notice with **Undo**. What counts:

- Completing, canceling, reopening or deleting the selected tasks.
- Moving them: to another project, area, heading or list, from a menu or a
  button, by dragging the selection (also after the question of "Dropping
  on another group" below), or by dragging it to another place in its list.
- Changing when they are due: a date, Today, This Evening, Anytime,
  Someday, a deadline, from the When button or by dragging.

Tags and an assignee do not count: they are as easy to change back as they
were to change. An action on one task shows no notice; for one task
checking off is undone with its checkbox (above).

| Action       | English               | Nederlands            |
| ------------ | --------------------- | --------------------- |
| Completed    | {n} tasks completed   | {n} taken afgevinkt   |
| Canceled     | {n} tasks canceled    | {n} taken geannuleerd |
| Reopened     | {n} tasks reopened    | {n} taken heropend    |
| Deleted      | {n} tasks deleted     | {n} taken verwijderd  |
| Moved        | {n} tasks moved       | {n} taken verplaatst  |
| When changed | {n} tasks rescheduled | {n} taken verzet      |
| The button   | Undo                  | Ongedaan maken        |

`{n}` is the number of selected tasks the action changed. The notice reads
as one line, the text then the button ("9 taken afgevinkt · Ongedaan
maken"). It:

- appears at the bottom of the window, above the toolbar and the selection
  bar, without covering them, at the moment of the action;
- stays **8000 ms**, counted while the window is in the foreground and
  paused while the pointer is over it or the focus is in it; it stays when
  the user goes to another list;
- goes away when Undo is used, when it is dismissed (Escape, a close
  button, or a swipe on a touch screen), when its time is up, or when the
  next action on a selection replaces it: only the **latest** action can be
  undone;
- is announced to a screen reader (a polite live region), and Undo can be
  reached with the keyboard. With a keyboard, ⌘Z (macOS) or Ctrl+Z is the
  same as Undo while the notice shows, unless the focus is in a text field.

**What Undo puts back.** Everything exactly as it was just before the
action, as ordinary changes that are synced like any other:

- Every field the action wrote, on every entity it wrote, gets back the
  value it had before: on the selected tasks (`status`, `completedAt`,
  `when`, `daypart`, `reminder`, `deadline`, `projectId`, `areaId`,
  `headingId`, the orders), and on what changed with them, such as the
  template of a repeating task (§9) or the neighbours whose order was
  renumbered.
- Every entity the action created is deleted: for a completed instance of
  a repeating task, the next instance its completion made (§9.1).
- Tasks the action deleted come back (`deleted: false`), as they were. A
  restored instance takes nothing back (§9.2).
- Undo writes nothing else, plays no sound and shows no notice of its own.
  Because its changes are newer, they also win over a change another device
  made to the same field in those seconds.

**The selection bar.** With two or more tasks selected (or in a selection
mode after a long press) the bar of the list's buttons acts on the
selection. Its buttons and their order are the same on every platform and at
every width, from the start of the bar to its end:

| #   | Button   | English  | Nederlands  | Into ⋮ when short of room |
| --- | -------- | -------- | ----------- | ------------------------- |
| 1   | When     | When     | Wanneer     | never                     |
| 2   | Move     | Move     | Verplaatsen | third                     |
| 3   | Tags     | Tags     | Tags        | second                    |
| 4   | Assign   | Assign   | Toewijzen   | first                     |
| 5   | Delete   | Delete   | Verwijderen | fourth                    |
| 6   | ⋮        | More     | Meer        | (only when needed)        |
| 7   | Complete | Complete | Afvinken    | never                     |

- **Complete comes last**, after a gap of at least 16 px (or the platform's
  usual spacing between groups, if larger), and is never next to When: a
  slip of the finger must not complete the selection.
- **Short of room** (a narrow window or phone): the buttons go into ⋮ one by
  one in the order of the last column (Assign first, then Tags, Move,
  Delete) until the rest fits. ⋮ then takes their place, just before the
  gap; in ⋮ they keep the order of the bar. When and Complete always stay
  in the bar.
- A client leaves out a button only when it lacks that action altogether
  (Assign without agents to assign to); the others keep their order. Other
  actions (cancel, duplicate, a deadline) go into ⋮, after the ones above,
  never between them in the bar.
- When, Move, Tags, Assign and Complete act on the open tasks of the
  selection; Delete on all of them.
- The number selected ("{n} selected" / "{n} geselecteerd") and the buttons
  to leave the selection (Cancel, Done) are not part of this order: they
  stand before the buttons or in a bar of their own.

**Dropping on another group.** A list that groups tasks by project or area
(Today "By project", Anytime, Someday, and any other grouped list) lets the
user drag tasks between groups. Dropping within the task's own group only
reorders. Dropping on the group of **another** project or area (on its
heading, between its tasks or below them), or on the group of tasks without
one, would change the task's project or area: the client asks first and
changes nothing until the answer.

- The question names the task (or the number of tasks of a selection) and
  where it goes, with two buttons: **Move** (the default, Enter) and
  **Cancel** (also Escape or a tap outside). Cancel puts everything back
  where it was; Move applies the drop as it would have without the question
  (`moveTask`, `conformance/actions.json`), with the order where it was
  dropped.
- No question when the container stays the same: another group of the same
  project (for example the same project under This Evening) only changes
  the date or the evening. No question when dropping on a project, area or
  list in the sidebar (or menu, or drawer): that names its target.
- A selection asks once, for all its tasks.

| Case                      | English                                      | Nederlands                                 |
| ------------------------- | -------------------------------------------- | ------------------------------------------ |
| One task                  | Move "{task}" to {target}?                   | "{task}" naar {target} verplaatsen?        |
| Several                   | Move {n} tasks to {target}?                  | {n} taken naar {target} verplaatsen?       |
| One task, no project/area | Move "{task}" out of its project or area?    | "{task}" uit zijn project of gebied halen? |
| Several, no project/area  | Move {n} tasks out of their project or area? | {n} taken uit hun project of gebied halen? |
| The buttons               | Move · Cancel                                | Verplaatsen · Annuleren                    |

`{task}` is the task's title ("Untitled" / "Zonder titel" when it has
none), `{target}` the project's or area's title.

**A soft sound when something is checked off.** A client plays one short,
soft sound when the user completes a task or a project in that client: with
the checkbox in any list, in the task's panel or page, from a menu, or with a
keyboard shortcut. The rules, the same in every client:

- It plays at the moment of the action, together with the visual change. A
  selection completed in one go plays it once, not once per task.
- It does not play when a task or project is reopened, canceled or deleted,
  or for a change that arrives by sync or was made by an agent or through
  the API: only the user's own completing, on this device.
- Ticking a checklist item (open to done, by the user, on this device) plays
  the same sound at the same level, but higher: at a playback rate of
  **1.122** (two semitones up, so it is also about 11% shorter). Every
  client uses exactly this rate, so they all sound the same. Unticking an
  item plays nothing, nor does an item ticked by sync, an agent or the API.
  It follows the same setting and the same rule for a burst as completing.
- It does not play when a task is completed from a reminder notification
  (an action button in the notification, outside the app's window).
- The sound is the file `assets/sounds/complete.wav` of the Dingen
  repository (mono, 44.1 kHz, 16 bit, 0.9 s, peak -12 dBFS; made by
  `scripts/sounds/make.mjs`, see `assets/sounds/README.md`). Every client
  ships that file, converted to another container where the platform needs
  it, and plays it as it is: no extra gain, and no change of pitch except
  the higher rate for a checklist item above.
- A setting "Sound when you check something off" switches it on or off, with
  a button next to it that plays the sound once whatever the setting says.
  The setting is **on** by default and is kept per device: it is not synced
  and is no part of the account.
- The sound is a small effect, not media. A client follows the device: silent
  when the device is in silent or do-not-disturb mode or its notification or
  system sounds are muted. It never takes the audio focus and never pauses,
  stops or lowers other audio: music keeps playing at its own level.
- Sound that cannot be played (no output, blocked by the system) is skipped
  silently; completing never waits for it or fails because of it.

**Counts in the sidebar.** Next to the name of a list the sidebar (or menu,
or drawer) shows a count, hidden when it is zero:

| Item   | Count                                                                                                       |
| ------ | ----------------------------------------------------------------------------------------------------------- |
| Inbox  | The tasks in the Inbox.                                                                                     |
| Today  | The tasks in Today.                                                                                         |
| Review | The areas and projects due for review: the length of the review queue (`conformance/review.json`, `queue`). |

The other lists show no count. Where a client folds the sidebar to icons
only, it shows no counts there.

## 12. Capturing from outside the app

A client may let the user capture a task without opening the app's window:
for example sharing text to Dingen from another app (Android), a drawer
that drops down from the top of the screen on a keyboard shortcut (Linux),
or an input field in the desktop shell (the Omarchy plugin). This is
behaviour in the user interface, not in the conformance set.

**Optional, per platform.** Which of these a client offers, and how it
looks, is up to the platform. A client without any of them is complete.
They are no part of the feature set: two products of the same
`<major>.<minor>` do the same with the data, whether or not either one can
capture from outside its window (`CONTRIBUTING.md`, "Versioning"). Adding
one is still a new function, so it comes in a release candidate or a new
minor of that product, not in a bugfix release.

**What is made.** Capturing makes one new task, with the same rules as a
new task made in the app:

- By default `when` is `inbox` and the task goes after the last task in the
  Inbox (`order`), like a new task in the Inbox list.
- A client may let the user pick a When while capturing, with the same
  choices and rules as setting When on a new task in the app (`moveTask`
  with a `when` target, `conformance/actions.json`): today (`date` of the
  device's today), this evening (today with `daypart: "evening"`, §6.1),
  `anytime`, `someday`, or a date. A captured task never gets a project,
  heading or area.
- It carries no `spaceId`, so the server puts it in the user's personal
  space (`protocol.md` §6.3), whatever When it has.
- The title is one line, trimmed. A client may also take notes: typed in a
  field of their own, or, when more text comes in (shared text, or a
  subject with a body), the title is the subject or the first line and the
  rest goes into `notes`. A client may shorten a very long title and then
  keeps the whole text in `notes`. Empty input makes no task.
- Every other field has its default (§6): no tags, no reminder, no
  deadline, no assignee. Capturing reads nothing in the title or notes as a
  date, tag or list; a When comes only from the user's choice.
- It is an ordinary change by the user: written locally at once, synced
  like every other change, also when the device is offline. It plays no
  sound (§11 is about checking off).

A client may then show the new task to edit, or only confirm that it was
made; either way the task already exists.
