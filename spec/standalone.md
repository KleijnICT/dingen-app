# Dingen without a server (stand-alone)

**Status: design, not decided.** This file describes how the native apps
(Linux, Android, Apple) work without a server, and how they move to a
server later. Nothing here is built yet. Section 10 lists the decisions
Martien still has to take; until then the rules below follow the advice
given there.

The words "must", "must not" and "may" are normative once this file is
decided.

## Contents

1. [What stand-alone is](#1-what-stand-alone-is)
2. [Starting without a server](#2-starting-without-a-server)
3. [What works without a server](#3-what-works-without-a-server)
4. [A back-up in a file](#4-a-back-up-in-a-file)
5. [Linking to a server](#5-linking-to-a-server)
6. [When the account already has data](#6-when-the-account-already-has-data)
7. [Leaving a server](#7-leaving-a-server)
8. [Capturing from outside the app](#8-capturing-from-outside-the-app)
9. [Conformance](#9-conformance)
10. [Open decisions](#10-open-decisions)

## 1. What stand-alone is

A native app can be used **without a server**. The user's data then lives
only in the app's replica on the device. A server is needed only to sync
between devices, to share, and for what only a server can do (section 3).

- It is for the native apps: Linux (with the `dingen` command and the
  Omarchy plugin), Android, and the Apple apps. A terminal app built on the
  shared core `dingen-core` can do the same.
- **The web app is not part of this.** It is served by a server and needs
  that server for everything: its replica is a cache of the account, not a
  store of its own. A server installed for one person (also the Home
  Assistant add-on) is still a server.
- Stand-alone is a way to start, not a separate product: the data, the
  rules in [entities.md](entities.md) and the conformance set are the same.
  A stand-alone replica can later be linked to an account (section 5), and
  an account can be left with a copy (section 7).

## 2. Starting without a server

### 2.1 The first screen

The first screen, where the user now enters a server address, also offers
**Use without a server** ("Gebruik zonder server"). Choosing it makes a
local profile (2.2) and opens the app at once, with an empty Inbox. No name,
address or password is asked.

Settings then show "No server" in place of the account, with **Link to a
server** (section 5) and the back-up actions (section 4).

### 2.2 The local profile

A local profile stands in for the account. It holds:

| What                 | Value                                                                                                                                                |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Local user id        | A ULID made on the device (protocol.md §2.1). It names the profile and its replica on the device. It is never written into an entity and never sent. |
| Local personal space | A ULID made on the device, the `spaceId` of every record (protocol.md §8.1). It plays the part of the personal space; there are no other spaces.     |
| Client id            | Made as for any replica (protocol.md §2.2), once per replica.                                                                                        |
| Records              | Per `(entityType, id)`: `data`, `fieldTs` and `spaceId`, exactly as a synced replica keeps them (protocol.md §8.1), tombstones included.             |
| "New in Today" day   | The day the banner was last dismissed, kept on the device (api.md §3.4, rule 1). There is no account to send it to.                                  |

There is no session, no cursor and no server address.

### 2.3 What the replica keeps, so that linking works later

Every edit is made as with a server: a change with a ULID, the fields, and
`ts = clock.now()` (protocol.md §8.3), applied to the record with "last
writer wins" per field. So every field of every record carries its HLC
timestamp in `fieldTs`, from the first edit on. That state is all that
linking needs (section 5): it carries every field with its own timestamp,
so a field changed on the device and on the server merges the same way as
in sync.

- **The full state is the source, not a queue.** A client need not keep
  the changes themselves. A client whose replica code always queues changes
  may keep doing that without sending them; the queue is dropped after a
  successful link, because every queued change is already in the records.
- **Tombstones are kept.** A deleted entity stays as a record with
  `deleted: true`, as in sync. It matters only for a replica that was ever
  linked (section 7); see 5.3.
- **The clock** works as with a server (protocol.md §3): at start-up the
  client calls `receive` for every `fieldTs` value.
- Server-made ids and member ids do not occur: no change carries an author,
  and `assigneeId` stays `null` (section 3).

## 3. What works without a server

Everything the app does with the replica works stand-alone: the lists,
areas, projects, headings, tasks, checklists, tags, repeats, dayparts,
durations, review, search, Today, Upcoming, the Logbook list, undo, sounds,
capturing (section 8) and reminders. Reminders were already planned on the
device (api.md §3.5).

The table goes through every endpoint of [api.md](api.md) and of
protocol.md §7, §10 and §11.

- **Local**: works the same without a server, on the device.
- **Gone**: not offered stand-alone, and not missed by the data.
- **Server**: needs a server. The app shows it as "needs a server", with
  Link to a server, or leaves it out.

| Endpoint or function                                                      | Stand-alone | How                                                                                                                                                  |
| ------------------------------------------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sync: pull, push, snapshot (protocol.md §7)                               | Gone        | The replica is the only copy. Edits are applied locally only (2.3).                                                                                  |
| Review (api.md §2.1)                                                      | Local       | It needs no endpoint: `reviewedAt` and `reviewEvery` are fields; the conformance suite `review`.                                                     |
| Calendars and events (§2.2)                                               | Server      | The server fetches and expands the ICS feeds. Stand-alone shows no events (decision 10.8). Calendars are not in an export, so linking loses nothing. |
| Signing in, two-step, sessions, logout (protocol.md §10, api.md §3.3)     | Gone        | There is no account. Link to a server (section 5) uses them.                                                                                         |
| `GET /api/auth/me`, the account (§3.1)                                    | Gone        | Settings show "No server". `isAdmin`, `twoStep` and the like do not apply.                                                                           |
| Password (§3.2)                                                           | Gone        |                                                                                                                                                      |
| "New in Today" (§3.4)                                                     | Local       | The day is kept on the device (2.2). On linking it is sent as in api.md §3.4, rule 2.                                                                |
| Reminders on this device (§3.5)                                           | Local       | Planned from the replica, as now (the conformance suite `reminders`).                                                                                |
| Tags (§3.6)                                                               | Local       | Synced entities; the tree and name rules are the conformance suite `tag-tree`. Titles are normalized by the client (protocol.md §9.2).               |
| About, health (§3.7, protocol.md §11.1)                                   | Local       | About shows the app version and "No server".                                                                                                         |
| Agents and MCP (§4.1)                                                     | Server      | An agent works against a server. The Agents settings and the Members panel are not shown.                                                            |
| Members and access (§4.2, protocol.md §11.2–11.3)                         | Gone        | There is only the user. Assigning a task is not offered; `assigneeId` stays `null`.                                                                  |
| Activity (§4.3)                                                           | Server      | The activity log is kept by the server. The Logbook list (completed and canceled tasks) is local and stays.                                          |
| Creating an account, invitations, forgotten password (§5.1, §5.2, §5.5)   | Gone        | Used only while linking (section 5).                                                                                                                 |
| Demo accounts (§5.3)                                                      | Gone        |                                                                                                                                                      |
| Administration: registration mode, users, back-ups, mail (§5.4, §5.6–5.8) | Gone        | They belong to a server. The server's back-ups are SQLite files of the server; a local back-up is a file in the export format (section 4).           |
| Export (§5.9)                                                             | Local       | The app writes the same file itself (section 4).                                                                                                     |
| Import (§5.10)                                                            | Local       | The app reads the same file itself (section 4).                                                                                                      |
| Importers: TickTick, Todoist, CSV (§5.11)                                 | Server      | `dingen-import` writes with an agent token. Stand-alone, a user imports after linking, or in a later version of the app (decision 10.13).            |
| Web push (§6)                                                             | Gone        | The web app only.                                                                                                                                    |
| `GET /api/members`, assignee names                                        | Gone        | Only the user exists.                                                                                                                                |

## 4. A back-up in a file

A stand-alone app (and a linked one too) can **export** its data to a file
and **import** a file, without a server. The file is exactly the export
format of api.md §5.9 (`"format": "dingen-export"`, version 3), so a file
from a server can be imported in a stand-alone app and the other way round.

### 4.1 Export

The app writes what `GET /api/export` would write for this replica:

- `appVersion`: the app's own version.
- `spaces`: one entry, `{ "id": <local personal space>, "kind": "personal" }`.
  A linked replica writes its personal space and the shared spaces the user
  owns, as the server does.
- `entities`: the live (not deleted) records, per type in the order of
  api.md §5.9, each sorted by id, with `data` and `fieldTs` as in the
  replica.

The file name is `dingen-export-<YYYY-MM-DD>.json`. Where the file goes is
up to the platform (a save dialog, the share sheet, a folder).

### 4.2 Import

The app reads a file into its replica with the rules of api.md §5.10, on
the device:

- The whole file is checked first, with the same checks as the server. A
  file with a problem changes nothing, and the app says what is wrong.
- Format version 3 is read. Versions 1 and 2 (files from before
  1.0.0-beta.1) are refused with a message to import them on a server
  (decision 10.9).
- Every record is merged field by field: a field from the file is taken
  when its timestamp is higher than the one in the replica (protocol.md
  §4.3), or when the replica does not have the record. Applying the same
  file twice changes nothing.
- Every space in the file maps to the local personal space: stand-alone
  there is only one space.
- Afterwards, tags with the same name under the same parent become one tag,
  as on the server: the oldest (`createdAt`) stays, tasks and projects
  point to it, the children of the others move under it, and the others
  are deleted.
- Every field the import writes is a local edit with the timestamp from the
  file (no new timestamp), so a later link (section 5) carries it with its
  own time.

The app then shows how many records were created, updated and left
unchanged, as in the server's answer.

## 5. Linking to a server

**Link to a server** moves the local data to an account. Afterwards the
app works as a normal synced client of that account.

### 5.1 What the user does

1. Enter the server address, as on the first screen.
2. Sign in, with two-step verification where it is on, or create an
   account, as the server allows (`GET /api/auth/status`, protocol.md
   §10.5). These are the existing endpoints; nothing new is needed on the
   server.
3. When the account already has data, choose what happens (section 6).
4. Wait for the link to finish. During the link the app does not take
   edits; it takes a few seconds.

### 5.2 Two ways to bring the data over

**A. Through import (advised).** The app builds an export file from its
replica (section 4, plus tombstones where 5.3 says so) and sends it with
`POST /api/import?mode=merge` (api.md §5.10).

- For: it exists and is tested. The server merges field by field with the
  file's timestamps, maps the `personal` space to the account's own
  personal space, merges tags with the same name, and does it in **one
  transaction**: the link happened completely or not at all. Every record
  becomes changes with **deterministic ids**, so sending the same file
  again changes nothing (checked: a second import answers only
  `unchanged`). Other devices of the account get the data through the
  normal pull. Each app needs only the export of section 4, which it has
  for back-ups anyway.
- Against: a file is at most **50 MB**, which is tens of thousands of
  tasks. The server's own export never writes tombstones; the import takes
  them (checked), but that is not pinned in the contract yet. The import
  needs `everything:manage`, which a signed-in user has.

**B. Through the sync push of the local replica.** The app keeps its
replica, turns its state (or its kept queue) into changes, and pushes them
(protocol.md §7.3).

- For: no file limit. It is the same path as daily sync, and the replica
  stays the same replica: it gets a session and a cursor and goes on.
- Against: much more work in every app.
  - A create must be a complete entity, so per record the app has to send
    the fields grouped by timestamp, in the right order.
  - Containers must come before what refers to them: tags, areas, projects,
    headings, templates, tasks, checklist items.
  - The app has to make change ids that stay the same when it retries.
  - A push is atomic only per batch of 1000. An interrupted link leaves part
    of the data on the server, and other devices see that part.
  - A push does not merge tags with the same name (protocol.md §9.2 only
    normalizes the title). The app would have to pull the account first
    and merge the tags itself, and that would need conformance cases of
    its own.
  - A local `spaceId` must never be sent: the server refuses a `spaceId`
    the user cannot write in, with 403 `space_access`.

The rest of this file assumes **A** (decision 10.1).

### 5.3 The link, step by step (variant A)

The app keeps a small **link state** on the device, next to the replica:
`{ server, userId, phase }`. It is written before each step and removed at
the end.

1. **Sign in** (5.1). Store the link state with `phase: "signed-in"`.
2. **Look at the account.** Make a new, empty replica for this user (one
   replica per user, protocol.md §8.9) and run a pull with the empty cursor
   `{}` into it. If the account has any live entity, ask the user
   (section 6). The local replica is not touched.
3. **Safety copy.** Write an export of the local replica (section 4) to the
   device's back-up place. Keep it until the user removes it.
4. **Import.** Store `phase: "importing"`. Build the file from the local
   replica:
   - the live records, plus the tombstones when the replica was ever linked
     (section 7); a replica that was always stand-alone leaves them out,
     because those entities never existed anywhere else (decision 10.5);
   - `spaces`: `[{ "id": <local personal space>, "kind": "personal" }]`.

   Send it with `POST /api/import?mode=merge`.

5. **Switch.** On 200, store `phase: "switching"`.
   - Send the local "New in Today" day with `POST /api/auth/today-seen`.
     The server keeps the later day.
   - Run a sync round on the new replica (step 2). It now holds the account
     with the local data in it.
   - Open the app on the new replica and remove the link state. The local
     replica is removed; the safety copy (step 3) stays.

**An interrupted link restarts safely.** At start-up, a link state means
the link did not finish:

- `signed-in`: nothing was sent. The app asks again whether to link, from
  step 2.
- `importing`: the import may or may not have happened; the answer is not
  known. The app sends the file again (step 4), built from the local
  replica as it is now. That is safe: the import is one transaction, and a
  record already imported gives only unchanged changes.
- `switching`: the import happened. The app goes on with step 5.

Until step 5 ends, the local replica is the app's data. A failure (no
network, 401, 413 `too_large`, 400 `invalid_export`) stops the link with a
message, and the app goes on stand-alone as before. A 401 means signing in
again; a 413 means the data does not fit in one file (decision 10.1).

## 6. When the account already has data

If the pull in step 2 finds live entities, the app asks:

- **Merge** (default): the local data goes into the account next to what
  is there. Nothing is thrown away.
- **Use the account only**: the account stays as it is. The local data is
  kept only in the safety copy (step 3), which the user can import later
  (section 4).
- **Cancel**: the app stays stand-alone.

Merging follows the import rules (api.md §5.10). Ids are ULIDs made on
different devices, so local entities and the account's entities do not
collide. What that means case by case:

| Case                                        | What happens                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Two Inboxes                                 | They become one Inbox: every task without a project or area is in it. There are no Inbox settings in the data; settings on the device (sidebar width, grouping, area filter, sound) stay on the device and are not in the file.                                                                              |
| Order and sorting                           | Order keys are kept (decision 10.3). Local areas, projects and Inbox tasks fall in between the account's, by their keys, with the id where keys are equal (`byOrder`). The same goes for Today's order (`todayOrder`). The user moves them where they want them.                                             |
| Tags with the same name                     | They become one tag, as the import does: under the same parent the oldest stays, tasks and projects point to it, its children move under it. Names are compared lower-cased (entities.md §8).                                                                                                                |
| Areas or projects with the same name        | Kept both: they are not merged (decision 10.4). An area has projects, tasks, a review interval and an icon; which one should win is not clear. The user merges them by hand.                                                                                                                                 |
| Repeating tasks                             | Each series keeps its template and its open instance; there are no duplicates, because the ids differ. A series that was in both (only after section 7) merges per field; if both sides made the next instance, there may be two open instances, as with sync (entities.md §9.2). The user removes one.      |
| Deleted items                               | A local tombstone is sent only from a replica that was ever linked (5.3, step 4). It deletes the entity in the account when its timestamp is newer than the account's last edit of `deleted`. An entity deleted in the account and edited locally stays deleted unless the local edit of `deleted` is newer. |
| Completed tasks and the Logbook             | They come along with their `completedAt`; the Logbook sorts them in.                                                                                                                                                                                                                                         |
| Review                                      | `reviewedAt` and `reviewEvery` come along per area and project.                                                                                                                                                                                                                                              |
| "New in Today"                              | The later day of device and account (api.md §3.4).                                                                                                                                                                                                                                                           |
| Entities that exist in someone else's space | The import skips them (api.md §5.10). This happens only to a copy (section 7) that is linked to another account on the same server; see decision 10.7.                                                                                                                                                       |

## 7. Leaving a server

When the user signs out, the app asks:

- **Sign out and remove the data from this device** (default, as now).
- **Sign out and go on without a server, with a copy** (decision 10.6):
  1. The app makes a local profile (2.2) with a new local user id and a new
     client id.
  2. It keeps the records of the personal space and of the shared spaces
     the user owns, with their `data`, `fieldTs` and tombstones, and drops
     those of spaces where the user is only a member.
  3. Every kept record gets the new local personal space as its `spaceId`.
  4. Queued changes that were not sent are already in the records and stay
     there; the queue itself is dropped. Session and cursor are removed.
  5. The profile remembers where it came from (`origin: { server, userId }`)
     and that it was linked, so a later link sends tombstones (5.3).

Linking such a copy again to the same account merges it back: same ids,
field by field. Linking it to another account on the **same** server would
skip every entity that still lives in the first account (section 6, last
row). The app therefore gives every entity a new id before such a link,
and changes every reference with it (decision 10.7).

## 8. Capturing from outside the app

Capturing (entities.md §12) writes to the replica, so it works stand-alone
in the same way.

- **`dingen add` on Linux** writes the task into the replica of the active
  profile, local or linked. With the app running it goes through the
  running app, as now. Without the app it opens the replica itself and,
  stand-alone, does not try to sync. When no profile exists yet, it makes a
  local profile, as choosing Use without a server would (decision 10.11),
  so `dingen add` works on a fresh install.
- **The Omarchy plugin** uses the `dingen` command (quick entry with
  `dingen add --stdin`, its lists through the command), so it works
  stand-alone without changes of its own. The plugin should not show a
  server or sign-in state as an error when the profile is local.
- Other commands that read the replica (lists, Today, completing a task)
  work the same. A command that needs a server (none today) answers that
  it needs one, with its own exit code.

## 9. Conformance

Once decided, the following cases go into the conformance set, so every
app does the same:

- `backup` / `exportFile`: a replica (records with `data`, `fieldTs`,
  `spaceId`, tombstones) and an app version to the export file of 4.1
  (live records only, sorted per type in the order of api.md §5.9, one
  personal space).
- `backup` / `importFile`: a replica and a file to the replica after the
  import of 4.2, with the counts. The cases cover a new record, a newer and
  an older field, a tombstone in the file, two tags with the same name, a
  shared space that maps to the local space, a file with an error (nothing
  changes), and the same file twice.
- `backup` / `linkFile`: the file of 5.3 step 4, without and with
  tombstones (a replica that was ever linked).
- `backup` / `reId` (if decision 10.7 is taken as advised): a replica to
  the same replica with new ids and every reference changed with them.

The server's import is pinned by its own tests; one more test pins that it
takes tombstones (5.2).

## 10. Open decisions

This section is for Martien and goes once he has decided. Each decision
lists the options and the advice.

1. **How the data goes to the server.** (a) Through import, one file,
   atomic. (b) Through the sync push. **Advice: (a)**: no new work on the
   server, atomic, safe to repeat, and tag merging is already there. The
   50 MB limit is far from what one person has. If it is ever reached, the
   app can send several files, one per area.
2. **An account that already has data.** (a) Always merge. (b) Ask: merge,
   use the account only, or cancel. (c) Refuse, only an empty account.
   **Advice: (b)**, with merge as the default and the safety copy always
   written first.
3. **Order when merging.** (a) Keep the order keys, so local items fall in
   between. (b) Put the local items after the account's: new keys, so the
   app has to read the account first and write new order changes. **Advice:
   (a)**. It is simple and the same in every app, and the usual case is an
   empty account.
4. **Areas and projects with the same name.** (a) Keep both. (b) Merge by
   name. **Advice: (a)**. Merging would have to choose between two review
   intervals, icons and orders, and a mistake is hard to undo.
5. **Tombstones in the link file.** (a) Only from a replica that was ever
   linked. (b) Always. (c) Never. **Advice: (a)**. A replica that was always
   stand-alone has nothing to delete elsewhere, and (b) would leave
   tombstones of entities the account never had.
6. **Signing out with a copy.** (a) Yes, as a choice when signing out. (b)
   No: signing out always removes the data. **Advice: (a)**. It is the way
   back for someone who stops using a server, and it costs little on top
   of linking.
7. **A copy linked to another account on the same server.** (a) New ids
   for everything first. (b) Refuse, with a message. (c) Let the import skip
   what exists elsewhere. **Advice: (a)**. (c) silently loses data, and (b)
   leaves the user stuck.
8. **Calendar feeds stand-alone.** (a) Not offered; they need a server.
   (b) The app fetches and expands the ICS feeds itself: repeats,
   exceptions and time zones, in three languages. **Advice: (a)** for now.
   (b) is a lot of work per app for something the server already does;
   reconsider when users ask for it.
9. **Importing old files (format 1 and 2) without a server.** (a) Only
   version 3. (b) All versions, with the migration of `evening` and `time`
   in every app. **Advice: (a)**. Those files are from before
   1.0.0-beta.1, and a server can still read them.
10. **The local replica after linking.** (a) Remove it, and keep the safety
    copy (a file). (b) Keep the replica for a while. **Advice: (a)**. Two
    replicas of the same data on one device confuse, and the file can be
    imported any time.
11. **`dingen add` on a fresh install.** (a) Make a local profile. (b)
    Refuse until the app has been opened. **Advice: (a)**. The Omarchy plugin
    then works at once, and the app opens on that profile later.
12. **Which version.** Stand-alone is a new function. CONTRIBUTING.md
    says a new function comes in a new minor that every product shares, but
    the server and the web app cannot have this one. (a) Treat it like
    capturing from outside (entities.md §12): optional per platform, no
    part of the feature set. It comes in a release candidate or a new minor
    of each app, and the spec and conformance cases come with it. (b) Make
    it part of feature set 1.1, with the server and web app counting as
    having it because they do not apply. **Advice: (a)**, and build it after
    1.0.0, so 1.0 is not held up.
13. **Importers (TickTick, Todoist, CSV) without a server.** (a) Not
    stand-alone; import after linking. (b) An import in the app.
    **Advice: (a)** for now.
