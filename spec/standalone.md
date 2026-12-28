# Dingen without a server (stand-alone)

**Status: decided** (Martien, 28 December 2026). Part of 1.0.0 for the
native apps: Linux, Android and Apple. 1.0.0 waits for it, with an rc.5 on
the way.

The words "must", "must not" and "may" are normative.

## Contents

1. [What stand-alone is](#1-what-stand-alone-is)
2. [Starting without a server](#2-starting-without-a-server)
3. [What works without a server](#3-what-works-without-a-server)
4. [A back-up in a file](#4-a-back-up-in-a-file)
5. [Linking to a server](#5-linking-to-a-server)
6. [When the account already has data](#6-when-the-account-already-has-data)
7. [Signing out with a copy](#7-signing-out-with-a-copy)
8. [Capturing from outside the app](#8-capturing-from-outside-the-app)
9. [Conformance](#9-conformance)
10. [Decisions](#10-decisions)
11. [Build order](#11-build-order)
12. [Checklist per app, with the texts](#12-checklist-per-app-with-the-texts)

## 1. What stand-alone is

A native app can be used **without a server**. The user's data then lives
only in the app's replica on the device. A server is needed only to sync
between devices and for what only a server does (section 3).

- **For the native apps.** Linux (with the `dingen` command and the
  Omarchy plugin), Android and the Apple apps must offer it. A terminal app
  built on the shared core `dingen-core` may offer it.
- **Part of feature set 1.0.** A native app that carries 1.0 does
  everything in this file. The server and the web app carry 1.0 without
  it: they are the server. The web app is served by a server and needs that
  server for everything; its replica is a cache of the account, not a store
  of its own. A server installed for one person, also the Home Assistant
  add-on, is still a server.
- **Not a separate product.** The data, the rules in
  [entities.md](entities.md) and the conformance set are the same. A
  stand-alone replica can be linked to an account later (section 5), and an
  account can be left with a copy (section 7).

## 2. Starting without a server

### 2.1 The first screen

The first screen, where the user enters a server address, also offers
**Use without a server** (texts in 12.1). Choosing it makes a local profile
(2.2), shows once that Dingen makes no back-up outside the device (4.3), and
opens the app with an empty Inbox. No name, address or password is asked.

Settings then show "No server" in place of the account, with **Link to a
server** (section 5), and Export and Import (section 4) in the section
**Data** (Dutch: **Gegevens**), the name the notice of 4.3 uses.

### 2.2 The local profile

A local profile stands in for the account. It holds:

| What                 | Value                                                                                                                                                |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Local user id        | A ULID made on the device (protocol.md §2.1). It names the profile and its replica on the device. It is never written into an entity and never sent. |
| Local personal space | A ULID made on the device: the `spaceId` of every record (protocol.md §8.1). It plays the part of the personal space; there are no other spaces.     |
| Client id            | Made as for any replica (protocol.md §2.2), once per replica.                                                                                        |
| Records              | Per `(entityType, id)`: `data`, `fieldTs` and `spaceId`, as a synced replica keeps them (protocol.md §8.1), tombstones included.                     |
| "New in Today" day   | The day the banner was last dismissed, kept on the device (api.md §3.4, rule 1).                                                                     |
| Linked before        | `false`, or the server and user a copy came from (section 7).                                                                                        |

There is no session, no cursor and no server address. Profiles follow the
rule of protocol.md §8.9: one replica per profile, and a client id per
replica.

### 2.3 What the replica keeps, so that linking works later

Every edit is made as with a server: a change with a ULID, the fields, and
`ts = clock.now()` (protocol.md §8.3), applied to the record with "last
writer wins" per field. So every field of every record has its HLC
timestamp in `fieldTs` from the first edit on. That state is all a link
needs (section 5).

- **The state is the source, not a queue.** A client need not keep the
  changes. A client whose replica code always queues changes may keep doing
  so without sending them; it drops the queue after a successful link,
  because every queued change is already in the records.
- **Tombstones are kept.** A deleted entity stays as a record with
  `deleted: true`, as in sync. They are sent only by a replica that was
  linked before (5.3).
- **The clock** works as with a server (protocol.md §3): at start-up the
  client calls `receive` for every `fieldTs` value.
- No change carries an author, and `assigneeId` stays `null` (section 3).

## 3. What works without a server

Everything the app does with the replica works stand-alone: the lists,
areas, projects, headings, tasks, checklists, tags, repeats, dayparts,
durations, review, search, Today, Upcoming, the Logbook list, undo, sounds,
capturing (section 8) and reminders, which were already planned on the
device (api.md §3.5).

The table goes through every endpoint of [api.md](api.md) and of
protocol.md §7, §10 and §11:

- **Local**: works the same, on the device.
- **Hidden**: not shown until a server is linked.
- **Gone**: does not apply without a server, and the data does not miss it.

| Endpoint or function                                                    | Stand-alone | How                                                                                                                                                 |
| ----------------------------------------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sync: pull, push, snapshot (protocol.md §7)                             | Gone        | The replica is the only copy. Edits are applied locally (2.3).                                                                                      |
| Review (api.md §2.1)                                                    | Local       | No endpoint: `reviewedAt` and `reviewEvery` are fields; the conformance suite `review`.                                                             |
| Calendars and events (§2.2)                                             | Hidden      | The server fetches and expands the ICS feeds. Settings, Today and Upcoming show no calendars until a server is linked. Calendars are not in a file. |
| Signing in, two-step, sessions, logout (protocol.md §10, api.md §3.3)   | Gone        | There is no account. Linking (section 5) uses them.                                                                                                 |
| `GET /api/auth/me`, the account (§3.1)                                  | Gone        | Settings show "No server" (12.2).                                                                                                                   |
| Password (§3.2)                                                         | Gone        |                                                                                                                                                     |
| "New in Today" (§3.4)                                                   | Local       | The day is kept on the device (2.2). Linking sends it (5.3, step 5).                                                                                |
| Reminders on this device (§3.5)                                         | Local       | Planned from the replica, as now (the conformance suite `reminders`).                                                                               |
| Tags (§3.6)                                                             | Local       | Synced entities; the conformance suite `tag-tree`. The client normalizes titles itself (protocol.md §9.2).                                          |
| About, health (§3.7, protocol.md §11.1)                                 | Local       | About shows the app version and "No server".                                                                                                        |
| Agents and MCP (§4.1)                                                   | Hidden      | An agent works against a server. The Agents settings are not shown.                                                                                 |
| Members and access (§4.2, protocol.md §11.2–11.3)                       | Hidden      | The Members panel and assigning a task are not shown; `assigneeId` stays `null`.                                                                    |
| Activity (§4.3)                                                         | Hidden      | The activity log is kept by the server. The Logbook list (completed and canceled tasks) is local and stays.                                         |
| Creating an account, invitations, forgotten password (§5.1, §5.2, §5.5) | Gone        | Used only while linking (section 5).                                                                                                                |
| Demo accounts (§5.3)                                                    | Gone        |                                                                                                                                                     |
| Administration: registration, users, back-ups, mail (§5.4, §5.6–5.8)    | Gone        | They belong to a server. A server's back-ups are SQLite files of the server; a back-up of the app is a file in the export format (section 4).       |
| Export (§5.9)                                                           | Local       | The app writes the file itself (4.1).                                                                                                               |
| Import (§5.10)                                                          | Local       | The app reads the file itself (4.2).                                                                                                                |
| Importers: TickTick, Todoist, CSV (§5.11)                               | Gone        | `dingen-import` writes with an agent token, so it needs a server: import after linking.                                                             |
| Web push (§6)                                                           | Gone        | The web app only.                                                                                                                                   |

## 4. A back-up in a file

The app can **export** its data to a file and **import** a file, without a
server. The file is exactly the export format of api.md §5.9 (`"format":
"dingen-export"`, version 3), so a file from a server can be imported in a
stand-alone app and the other way round.

### 4.1 Export

The app writes what `GET /api/export` would write for this replica
(conformance: `backup` / `exportFile`):

- `appVersion`: the app's own version; `exportedAt`: now.
- `spaces`: stand-alone, one entry, `{ "id": <local personal space>,
"kind": "personal" }`. A linked replica writes its personal space and the
  shared spaces the user owns (by `owner`, as in section 7, step 2), the
  personal space first.
- `entities`: the live (not deleted) records of those spaces, per type in
  the order of api.md §5.9, each sorted by id, with `data` and `fieldTs` as
  in the replica.

The file name is `dingen-export-<YYYY-MM-DD>.json`. Where it goes is up to
the platform (a save dialog, the share sheet, a folder). A linked app may
export locally the same way, also offline.

### 4.2 Import

**Stand-alone**, the app reads a file into its replica (conformance:
`backup` / `importFile`). A **linked** app sends the file to its server
instead (`POST /api/import`, api.md §5.10) and syncs: the server's import
places records in spaces and tells other devices.

- **The whole file is checked first**, with the server's checks: format
  `dingen-export`; version 3; space ids once each and at most one personal
  space; per record `data.id` equal to `id`, a valid entity with no unknown
  field, a timestamp in `fieldTs` for every field but `id`, no id twice per
  type, and a `spaceId` that is in `spaces`. A file with any problem changes
  nothing, and the app says what is wrong (12.3).
- **Only version 3.** Versions 1 and 2 (files from before 1.0.0-beta.1)
  are refused with a message to import them on a server.
- **Field by field.** A field from the file is taken when the replica does
  not have the record, or has no timestamp for that field, or has a lower
  one. Applying the same file twice changes nothing. Tag titles from the
  file are normalized (protocol.md §9.2) and keep their timestamp.
- **One space.** Every new record gets the local personal space, whatever
  space the file names. A record the replica has keeps its space.
- **Tags with the same name become one**, as on the server: among the live
  tags with the same normalized title under the same parent (after
  merging parents), the oldest (`createdAt`, then id) stays. Tasks and
  projects point to it, the children of the others move under it, and the
  others are deleted. These are edits of the app: the client first calls
  `receive` for every timestamp of the file, then stamps each edit with
  `clock.now()`. The order of the edits: changed tags by id, then projects
  and tasks whose `tagIds` change (projects first, each by id), then the
  deleted tags by id.
- **Counts** per type, as in the server's answer: `created` (a record the
  replica did not have), `updated` (at least one field taken),
  `unchanged`; `skipped` is always 0. The tag edits are not counted.

### 4.3 Back-up of a local profile

Decided on 28 December 2026: **Dingen makes no back-up of its own; the user
is told once.**

- When the user chooses Use without a server (2.1), the app shows the
  notice of 12.1 once, before the Inbox opens, with one button, OK. The
  profile remembers that it was shown, and it is not shown again. A copy
  made when signing out (section 7) shows it as well, once.
- There is no automatic export and no reminder to export. Export by hand
  (4.1) is Dingen's way to keep a copy; it is in Settings > Data.
- The app does not change what the system's own back-up does, except where
  the table says so. What that back-up does per platform:

| App            | What the app sets                                                                                                                          | What the system back-up does with the app's data                                                                                                                                                                                                                                                                      |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Android        | `android:allowBackup="false"` in the manifest, as now.                                                                                     | No back-up to Google: removing the app or losing the phone loses a local profile. From Android 12 on, `allowBackup="false"` does not stop a device-to-device transfer to a new phone; only `android:dataExtractionRules` would.                                                                                       |
| iOS and iPadOS | Nothing: the replica stays in `Application Support/Dingen[-<profile>]/` without `isExcludedFromBackup`, the preferences in `UserDefaults`. | Both go into the iCloud back-up (when it is on) and a Finder back-up, and come back when that back-up is restored on a new device. The session token of a server account is in the keychain with `AfterFirstUnlock` (not `ThisDeviceOnly`), so it goes into encrypted back-ups. Removing the app removes the replica. |
| macOS          | Nothing: the same folder under `~/Library/Application Support`.                                                                            | No iCloud back-up of app data. Time Machine holds the folder when the user has it on.                                                                                                                                                                                                                                 |
| Linux          | Nothing: the system has no back-up of its own.                                                                                             | The replica is under `$XDG_DATA_HOME/dingen` (usually `~/.local/share/dingen`). Only a back-up the user makes of their home folder holds it.                                                                                                                                                                          |

The Apple rows come from the Apple app's code and Apple's documentation;
they were not tested on a device.

## 5. Linking to a server

**Link to a server** moves the local data to an account. Afterwards the
app is a normal synced client of that account.

### 5.1 What the user does

1. Enter the server address, as on the first screen.
2. Sign in, with two-step verification where it is on, or create an
   account where the server allows it (`GET /api/auth/status`,
   protocol.md §10.5). These are the existing endpoints; the server needs
   nothing new.
3. When the account already has data, choose (section 6).
4. Wait while the app links. It takes edits again when it is done.

### 5.2 Through import

The app builds a file from its replica (`backup` / `linkFile`) and sends it
with `POST /api/import?mode=merge` (api.md §5.10). The server merges every
field with its own timestamp, maps the file's `personal` space to the
account's personal space, merges tags with the same name, and does all of
it in **one transaction**. It turns every record into changes with ids made
from the record and the timestamp, so sending the same file again only
answers `unchanged`. Other devices of the account get the data through the
normal pull. The server takes tombstones in the file; its tests pin that.

A file is at most 50 MB, which is tens of thousands of tasks. An app that
gets 413 `too_large` says so (12.3); the user can archive and delete old
completed tasks and try again.

(The sync push of the local replica was the other way. It was not chosen:
every app would have to send complete creates per group of timestamps,
order them by reference, make change ids that stay the same on a retry,
and merge tags itself, and a link cut off between two batches would leave
part of the data in the account.)

### 5.3 The link, step by step

The app keeps a **link state** on the device, next to the local replica:
`{ server, userId, phase }`. It writes it before each step and removes it
at the end. (The new ids of a copy are kept apart from it, 5.4.)

**A failed link leaves the local replica exactly as it was.** Nothing in
these steps changes the local replica: new ids (5.4) exist only in the link
file, and the local replica is replaced only at the end of step 5, after the
server took the data.

1. **Sign in** (5.1). Write `phase: "signed-in"`.
2. **Look at the account.** Make a new, empty replica for this user (one
   replica per user, protocol.md §8.9) and pull into it with the empty
   cursor `{}`. If the account has any live entity, ask (section 6). The
   local replica is not touched.
3. **Safety copy.** Write an export of the local replica (4.1) to the
   device's back-up place. Keep it until the user removes it. On Android
   10 and later that place is `Download/Dingen`. On Android 8 and 9 it is
   the app's own folder on shared storage, which Android removes with the
   app; that stays so (decided 28 December 2026), and the place shown
   (12.3) tells the user where it is.
4. **Import.** Write `phase: "importing"`. Build the link file from the
   local replica as it is now:
   - the live records, plus the tombstones when the profile was linked
     before (section 7); a profile that was always stand-alone leaves them
     out, because those entities never existed anywhere else;
   - `spaces`: `[{ "id": <local personal space>, "kind": "personal" }]`;
   - for a copy linked to another account on the same server, the records
     with new ids (5.4).

   Send it with `POST /api/import?mode=merge`.

5. **Switch.** On 200, write `phase: "switching"`.
   - If the profile has a "New in Today" day, send it with
     `POST /api/auth/today-seen`. The server keeps the later day.
   - Run a sync round on the new replica of step 2. It now holds the
     account with the local data in it.
   - Open the app on the new replica, remove the local replica and the
     link state. The safety copy stays.

**An interrupted link restarts safely.** A link state at start-up means a
link did not finish:

- `signed-in`: nothing was sent. The app removes the link state and goes on
  stand-alone; the user can link again.
- `importing`: whether the import happened is not known. The app sends a
  new link file (step 4) and goes on. That is safe: the import is one
  transaction, and records already imported come back `unchanged`. A copy
  with new ids uses its kept map again (5.4), so the second file names the
  same entities as the first.
- `switching`: the import happened. The app goes on with step 5.

Until step 5 ends, the local replica is the app's data. A failure stops the
link with a message (12.3) and the app goes on stand-alone as before.

### 5.4 A copy linked to another account

A copy (section 7) remembers the server and user it came from. When it is
linked to **another account on the same server**, the import would skip
every entity that still exists in the first account (api.md §5.10). The
link file therefore gives every live entity a new id and changes every
reference with it (`backup` / `reId`), and leaves the tombstones out.
Linked to its own account again, or to any account on another server, a
copy keeps its ids.

- **Only in the link file.** The local replica keeps its own ids and stays
  a copy of its first account. If the link fails, a later link to that
  first account still merges, field by field, instead of doubling the data.
- **One map per account, kept in the profile.** The first time the copy is
  linked to an account, before step 4, the app makes a new id for every
  live entity and keeps them in the local profile as a map from
  `<entityType>:<old id>` to the new id, under that account's `<server>`
  and `<userId>`. It is not part of the link state: an import may have
  reached the server even when the link stopped (no answer, restart while
  offline), so every later link to **that** account uses the same map,
  also after the link state is gone.
  - A record that is not in the map yet (made after an earlier attempt)
    gets a new id, which is added to the map.
  - `reId` takes the new ids in file order; the app passes them from the
    map in that order.
  - A record in the map that is deleted locally since goes in the link file
    as its tombstone under the new id (`id` and `data.id` from the map), so
    an entity that reached the account in an earlier attempt is deleted
    there too.
- **Linked to yet another account**, the copy gets a map of its own for
  that account, with other new ids; the first map stays, because the first
  account may hold the data of an earlier attempt.
- **When the maps go.** The maps exist only in a copy and go with the
  local profile: when a link succeeds (the local replica and profile are
  replaced, step 5), or when the user removes the data from the device.
  Linking the copy to its own first account, or to another server, uses no
  map and leaves the maps as they are.

## 6. When the account already has data

If the pull in step 2 finds live entities, the app asks (12.3), with one
exception:

- **The data of an earlier attempt.** An import may have reached the
  account while the link stopped (5.3). Then the account holds this
  device's own data. If **every** live entity of the account has an id the
  link file will send (a local id, or a new id from the copy's map, 5.4),
  the app does not ask: it goes on as with Merge, and the import comes
  back with these records `unchanged`. If any entity is not one of them,
  it asks as below.

The question:

- **Merge** (preselected): the local data goes into the account next to
  what is there. Nothing is thrown away.
- **Use the account only**: the account stays as it is. The local data is
  kept in the safety copy (5.3, step 3); the user can import it later
  (4.2). The app continues with step 5 without importing.
- **Cancel**: the app stays stand-alone and signs out of the server.

Merging follows the import rules. Ids are ULIDs made on different devices,
so local entities and the account's entities do not collide:

| Case                                        | What happens                                                                                                                                                                                                                     |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Two Inboxes                                 | They become one Inbox: every task without a project or area is in it. There are no Inbox settings in the data; settings on the device (sidebar width, grouping, area filter, sound) stay on the device and are not in a file.    |
| Order and sorting                           | Order keys are kept. Local areas, projects and Inbox tasks fall in between the account's by their keys, with the id where keys are equal (`byOrder`); the same for Today's order. The user moves them where they want them.      |
| Tags with the same name                     | They become one tag: under the same parent the oldest stays, tasks and projects point to it, its children move under it (4.2).                                                                                                   |
| Areas or projects with the same name        | Both stay; they are not merged. The user merges them by hand.                                                                                                                                                                    |
| Repeating tasks                             | Each series keeps its template and open instance; ids differ, so nothing doubles. A series in both (only for a copy) merges per field; if both sides made the next instance, there may be two open instances (entities.md §9.2). |
| Deleted items                               | Only a copy sends tombstones. A tombstone deletes the entity in the account when its timestamp for `deleted` is newer than the account's; otherwise the entity stays.                                                            |
| Completed tasks, Logbook, review            | They come along with `completedAt`, `reviewedAt` and `reviewEvery`.                                                                                                                                                              |
| "New in Today"                              | The later day of the device and the account (api.md §3.4).                                                                                                                                                                       |
| Entities that exist in someone else's space | Only a copy linked to another account on the same server; the app gives new ids first (5.4).                                                                                                                                     |

## 7. Signing out with a copy

Signing out asks (12.4):

- **Remove the data from this device**: as now.
- **Continue without a server, with a copy**:
  1. The app makes a local profile (2.2) with a new local user id, a new
     local personal space and a new client id, and remembers the server and
     user it came from ("linked before").
  2. It keeps the records of the personal space and of the shared spaces
     the user owns, with their `data`, `fieldTs` and tombstones, and drops
     those of spaces where the user is only a member. Which spaces the user
     owns comes from `owner` in the spaces of the last pull or snapshot
     (protocol.md §7.2), which the app keeps with its cursor, so this works
     offline. A space without `owner` (a server before 1.0.0-rc.5) counts
     as owned when it is the personal space or the user's level there is
     `manage`; today a shared space only comes from an import by its owner,
     who has `manage`.
  3. Every kept record gets the new local personal space.
  4. Queued changes that were not sent are already in the records and stay
     there; the queue is dropped. If the queue was not empty, the app says
     that those changes are in the copy, not on the server (12.4).
  5. It signs out (`POST /api/auth/logout`) and removes the session, the
     cursor and the old replica.
- **Cancel.**

## 8. Capturing from outside the app

Capturing (entities.md §12) writes to the replica, so it works stand-alone
in the same way.

- **`dingen add` on Linux** writes into the replica of the active profile,
  local or linked. With the app running it goes through the running app,
  as now. Without the app it opens the replica itself and, stand-alone,
  does not sync. When no profile exists yet, it makes a local profile, as
  Use without a server does, so `dingen add` works on a fresh install; the
  app opens on that profile later.
- **Sharing text to the app on Android** (the share sheet) makes a task in
  the Inbox of the active profile, local or linked, with the first line as
  its title and the rest in its notes. On a fresh install with no profile
  yet, the app keeps the text on the device and shows the first screen
  (12.1); once the user has a profile (Use without a server, or signed in
  and linked), the text becomes that task. If the app closes first, the
  text is kept until then.
- **The share extension on iOS, iPadOS and macOS**, when the app has one,
  does the same: with a profile it adds the task to the active profile;
  without one it saves the text in the app group and says so
  (`capture.savedForLater`, 12.1). The app adds it as a task once a
  profile exists.
- **The Omarchy plugin** uses the `dingen` command, so it works stand-alone
  with no change of its own. It must not show a missing server or sign-in
  as an error when the profile is local.
- Other commands that read or change the replica (lists, Today, completing)
  work the same.

## 9. Conformance

The suite `backup` (`conformance/backup.json`, conformance/README.md):

| op           | input                                           | expected                                                        |
| ------------ | ----------------------------------------------- | --------------------------------------------------------------- |
| `exportFile` | `records`, `appVersion`, `exportedAt`, `spaces` | The file of 4.1.                                                |
| `linkFile`   | as `exportFile`, plus `linked`                  | The file of 5.3, step 4: with tombstones when `linked` is true. |
| `importFile` | `records`, `file`, `spaceId`, `stamps`          | `{ ok, records, counts, total }` after 4.2, or `{ ok: false }`. |
| `reId`       | `records`, `ids`                                | The records of 5.4.                                             |

The server's import of a link file is pinned in its own tests
(`apps/server/src/export.test.ts`, "linking a stand-alone app").

## 10. Decisions

Taken by Martien on 28 December 2026:

1. The data goes to the server through import (5.2), not the sync push.
2. An account with data: ask, with Merge preselected, Use the account only
   and Cancel (section 6).
3. Order keys are kept when merging.
4. Areas and projects with the same name are not merged.
5. Tombstones are sent only by a copy.
6. Signing out can keep a copy, as a choice next to removing the data
   (section 7).
7. A copy linked to another account on the same server gets new ids first
   (5.4).
8. Calendars are hidden until a server is linked.
9. Only format 3 is imported without a server.
10. After linking, the local replica is removed; the safety copy stays.
11. `dingen add` on a fresh install makes a local profile.
12. Stand-alone is part of 1.0.0 for the native apps, not an optional extra
    (section 1).
13. The importers (TickTick, Todoist, CSV) need a server.
14. Dingen makes no back-up of a local profile by itself: the user is told
    once, Export by hand is the way to keep a copy, Android keeps
    `allowBackup="false"` and the Apple apps leave the system back-up as it
    is (4.3).
15. A copy keeps its new ids per account until a link succeeds, so a link
    that reached the server without an answer is not doubled by the next
    one (5.4); an account holding only this device's data is merged
    without asking (6).

## 11. Build order

The logic goes in the core first, so the three apps share it and pass the
same cases.

1. **Core** (`dingen-core` for Linux and the terminal app; the Kotlin core
   of Android; the Swift core of the Apple apps):
   1. A profile without a server: local user id, local personal space,
      client id, replica without session, cursor or sync, edits applied
      locally (2.2, 2.3). Profiles kept apart (protocol.md §8.9).
   2. `exportFile` and `linkFile` (4.1, 5.3), passing the `backup` cases.
   3. `importFile` with the tag merge (4.2), passing the `backup` cases.
   4. `reId` (5.4), passing the `backup` case.
   5. The link state and the steps of 5.3, against a server: the import
      endpoint, a pull into a new replica, the switch.
   6. The copy of section 7.
2. **Each app**, in this order:
   1. The first screen and the local profile (2.1).
   2. Hiding what needs a server (section 3), and "No server" in Settings.
   3. Export and Import in Settings (section 4).
   4. Link to a server, with the account question and the restart (5, 6).
   5. Signing out with a copy (section 7).
   6. Linux: `dingen add` and the other commands on a local profile
      (section 8); check the Omarchy plugin.

## 12. Checklist per app, with the texts

The three apps use these texts, in English and Dutch, word for word.
`{…}` is filled in by the app. Buttons come in the order given. Merge is
preselected (section 6); signing out preselects nothing.

### 12.1 First screen

| Key                         | English                                                                                                                | Dutch                                                                                                                                       |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `standalone.use`            | Use without a server                                                                                                   | Gebruik zonder server                                                                                                                       |
| `standalone.use.hint`       | Your data stays on this device. You can link a server later to sync.                                                   | Je gegevens blijven op dit toestel. Later kun je een server koppelen om te synchroniseren.                                                  |
| `standalone.noBackup.title` | Dingen makes no back-up outside this device                                                                            | Dingen maakt geen back-up buiten dit toestel                                                                                                |
| `standalone.noBackup.body`  | Dingen does not back up your data outside this device by itself. To keep a copy, export it by hand in Settings > Data. | Dingen maakt zelf geen back-up van je gegevens buiten dit toestel. Wil je een kopie, exporteer dan met de hand via Instellingen > Gegevens. |
| `standalone.noBackup.ok`    | OK                                                                                                                     | OK                                                                                                                                          |
| `capture.savedForLater`     | Saved. Open Dingen to choose how to use it; this then goes into your Inbox.                                            | Bewaard. Open Dingen om te kiezen hoe je het gebruikt; dit komt daarna in je Inbox.                                                         |

### 12.2 Settings

| Key                       | English                                                                                                                                                                                | Dutch                                                                                                                                                                                                           |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `standalone.noServer`     | No server                                                                                                                                                                              | Geen server                                                                                                                                                                                                     |
| `standalone.onlyHere`     | Your data is only on this device.                                                                                                                                                      | Je gegevens staan alleen op dit toestel.                                                                                                                                                                        |
| `standalone.link`         | Link to a server…                                                                                                                                                                      | Koppelen aan een server…                                                                                                                                                                                        |
| `standalone.export.intro` | Save everything on this device as one JSON file: areas, projects, tasks, tags and checklists. Use it as a back-up or to move to another Dingen.                                        | Bewaar alles op dit toestel als één JSON-bestand: gebieden, projecten, taken, tags en checklists. Gebruik het als back-up of om naar een andere Dingen te verhuizen.                                            |
| `data.export.button`      | Export all data                                                                                                                                                                        | Alle gegevens exporteren                                                                                                                                                                                        |
| `data.import.intro`       | Read an export file from Dingen. Items are matched by id: new ones are added and existing ones are merged, the most recent change wins. Importing the same file twice changes nothing. | Lees een exportbestand van Dingen in. Items worden op id herkend: nieuwe komen erbij, bestaande worden samengevoegd en de meest recente wijziging wint. Hetzelfde bestand twee keer importeren verandert niets. |
| `data.import.choose`      | Choose file…                                                                                                                                                                           | Kies bestand…                                                                                                                                                                                                   |
| `data.import.confirm`     | Import “{name}” and merge it with your current data?                                                                                                                                   | “{name}” importeren en samenvoegen met je huidige gegevens?                                                                                                                                                     |
| `data.import.done`        | Import finished: {created} new, {updated} updated, {unchanged} unchanged.                                                                                                              | Import klaar: {created} nieuw, {updated} bijgewerkt, {unchanged} ongewijzigd.                                                                                                                                   |
| `data.import.failed`      | Import failed: {reason}                                                                                                                                                                | Import mislukt: {reason}                                                                                                                                                                                        |
| `data.import.notJson`     | this is not a JSON file                                                                                                                                                                | dit is geen JSON-bestand                                                                                                                                                                                        |
| `data.import.invalid`     | the file is not a valid Dingen export ({issue})                                                                                                                                        | het bestand is geen geldige Dingen-export ({issue})                                                                                                                                                             |
| `data.import.oldFormat`   | this file is from an older Dingen; import it on a server                                                                                                                               | dit bestand komt uit een oudere Dingen; importeer het op een server                                                                                                                                             |

### 12.3 Linking

| Key                        | English                                                                                      | Dutch                                                                                                        |
| -------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `link.title`               | Link to a server                                                                             | Koppelen aan een server                                                                                      |
| `link.intro`               | Sign in or create an account. Your data on this device then moves to that account and syncs. | Log in of maak een account. Je gegevens op dit toestel gaan dan naar dat account en worden gesynchroniseerd. |
| `link.hasData.title`       | This account already has data                                                                | Dit account heeft al gegevens                                                                                |
| `link.hasData.body`        | Your data on this device can be merged with the data in {account}. Nothing is thrown away.   | Je gegevens op dit toestel kunnen worden samengevoegd met de gegevens in {account}. Er gaat niets verloren.  |
| `link.hasData.merge`       | Merge                                                                                        | Samenvoegen                                                                                                  |
| `link.hasData.accountOnly` | Use the account only                                                                         | Alleen het account gebruiken                                                                                 |
| `link.cancel`              | Cancel                                                                                       | Annuleren                                                                                                    |
| `link.accountOnly.kept`    | The data on this device is kept in a back-up file: {file}                                    | De gegevens op dit toestel staan bewaard in een back-upbestand: {file}                                       |
| `link.working`             | Linking…                                                                                     | Bezig met koppelen…                                                                                          |
| `link.done`                | Linked to {server}. Your data is now in {account}.                                           | Gekoppeld aan {server}. Je gegevens staan nu in {account}.                                                   |
| `link.safetyCopy`          | A back-up of this device was saved: {file}                                                   | Er is een back-up van dit toestel bewaard: {file}                                                            |
| `link.failed`              | Linking did not work: {reason}. Your data is still on this device.                           | Koppelen is niet gelukt: {reason}. Je gegevens staan nog op dit toestel.                                     |
| `link.failed.network`      | no connection to the server                                                                  | geen verbinding met de server                                                                                |
| `link.failed.tooLarge`     | your data is too large for one import (at most 50 MB)                                        | je gegevens zijn te groot voor één import (maximaal 50 MB)                                                   |
| `link.failed.invalid`      | the server did not accept the data ({issue})                                                 | de server nam de gegevens niet aan ({issue})                                                                 |
| `link.failed.signedOut`    | you are no longer signed in                                                                  | je bent niet meer ingelogd                                                                                   |

`{account}` is the account's e-mail address, `{server}` the server address
as entered, `{file}` where the file was saved.

### 12.4 Signing out

| Key                | English                                                                                              | Dutch                                                                                                          |
| ------------------ | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `signOut.title`    | Sign out                                                                                             | Uitloggen                                                                                                      |
| `signOut.remove`   | Remove the data from this device                                                                     | Gegevens van dit toestel verwijderen                                                                           |
| `signOut.keepCopy` | Continue without a server, with a copy                                                               | Zonder server verder, met een kopie                                                                            |
| `signOut.cancel`   | Cancel                                                                                               | Annuleren                                                                                                      |
| `signOut.unsent`   | Some changes had not reached the server yet. They are in the copy on this device, not on the server. | Sommige wijzigingen hadden de server nog niet bereikt. Ze staan in de kopie op dit toestel, niet op de server. |

### 12.5 The checklist

Each app ticks every line. The section says where the rule is.

| #    | What                                                                                                                                                                                                                                                                                                       | Where     |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| S1   | The first screen offers Use without a server, with its hint; after the notice (S1b) it opens on an empty Inbox without asking anything.                                                                                                                                                                    | 2.1, 12.1 |
| S1b  | The no-back-up notice is shown once, when the profile is made (also a copy), with OK; never again for that profile.                                                                                                                                                                                        | 4.3, 12.1 |
| S1c  | The system back-up settings are as the table of 4.3 says for the platform (Android: `allowBackup="false"`; Apple: nothing excluded).                                                                                                                                                                       | 4.3       |
| S2   | The local profile: local user id, local personal space, client id; records with `fieldTs` and tombstones; no sync at all.                                                                                                                                                                                  | 2.2, 2.3  |
| S3   | Every list, review, search, tags, repeats, undo and reminders work stand-alone.                                                                                                                                                                                                                            | 3         |
| S4   | "New in Today" is kept on the device.                                                                                                                                                                                                                                                                      | 2.2       |
| S5   | Hidden: calendars (Settings, Today, Upcoming), agents, the Members panel and assigning, activity. Gone: account, password, two-step, administration.                                                                                                                                                       | 3         |
| S6   | Settings show No server, Your data is only on this device, Link to a server.                                                                                                                                                                                                                               | 12.2      |
| S7   | Export writes the file of 4.1 and passes `backup` / `exportFile`.                                                                                                                                                                                                                                          | 4.1       |
| S8   | Import reads a file as in 4.2, passes `backup` / `importFile`, and shows the counts; format 1 and 2 are refused.                                                                                                                                                                                           | 4.2, 12.2 |
| S9   | A linked app imports through the server.                                                                                                                                                                                                                                                                   | 4.2       |
| S10  | Link to a server: sign in or create an account, then the steps of 5.3, with the texts of 12.3.                                                                                                                                                                                                             | 5.1, 5.3  |
| S11  | The link file passes `backup` / `linkFile`.                                                                                                                                                                                                                                                                | 5.3       |
| S12  | An account with data asks Merge (preselected), Use the account only, Cancel; each does what section 6 says. An account whose live entities all have ids from this device (an earlier attempt) is merged without asking.                                                                                    | 6, 12.3   |
| S13  | The safety copy is written before the import and its place is shown.                                                                                                                                                                                                                                       | 5.3, 12.3 |
| S14  | "New in Today" is sent after the import.                                                                                                                                                                                                                                                                   | 5.3       |
| S15  | An interrupted link: `signed-in` goes back to stand-alone, `importing` sends again, `switching` goes on.                                                                                                                                                                                                   | 5.3       |
| S16  | Every failure leaves the app stand-alone with its data, with the texts of 12.3.                                                                                                                                                                                                                            | 5.3, 12.3 |
| S17  | Signing out asks Remove, Continue with a copy, Cancel; the copy keeps owned spaces (by `owner`, kept from the last pull; without it personal or `manage`), drops the rest, keeps tombstones; it works offline.                                                                                             | 7, 12.4   |
| S18  | A copy remembers where it came from; linked again it sends tombstones.                                                                                                                                                                                                                                     | 5.3, 7    |
| S19  | A copy linked to another account on the same server gets new ids in the link file only (passes `backup` / `reId`); the map per account is kept in the profile and reused by every later link to it; deleted records go as tombstones under their new id; a failed link leaves the local replica as it was. | 5.3, 5.4  |
| S19b | Android, Apple: text shared to the app becomes an Inbox task; on a fresh install it is kept until a profile exists (Apple's extension says `capture.savedForLater`).                                                                                                                                       | 8, 12.1   |
| S20  | Linux: `dingen add` and the other commands work on a local profile, and make one on a fresh install.                                                                                                                                                                                                       | 8         |
| S21  | Linux: the Omarchy plugin works stand-alone and shows no server error.                                                                                                                                                                                                                                     | 8         |
