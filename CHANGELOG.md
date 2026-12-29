# Changelog

## Unreleased

## 1.0.0-rc.5

The fifth release candidate for 1.0.0, on 29 December 2026. 1.0.0 waits
for the native apps to be usable without a server.

- The native apps can be used without a server. The design is decided and
  in the spec, with a conformance suite and a reference in the core; the
  Linux, Android and Apple apps build it for 1.0.0.
- The page title of every fixed list shows the list's icon, as in the
  sidebar.
- Fewer lines on screen: the parts are told apart by space and colour.
- The review queue has a colour of its own next to the folded sidebar.

It is a pre-release like rc.4: it gets the image tags `1.0.0-rc.5` and
`:rc`; `:latest` stays on the last final release.

**Upgrading**

- No database migration. The sync protocol stays 4.
- One additive change to sync: the spaces in a pull and a snapshot have
  an optional `owner` field. Apps that don't know it ignore it.
- Older apps (Android rc.4, Linux rc.4) keep working with this server.
  They sync as before; the stand-alone mode, the title icons and the new
  look come with their own updates.
- The conformance set is version 9 (rc.4 had 8): a new suite
  `backup.json`. Feature set 1.0 now includes stand-alone for the native
  apps; the server and the web app carry 1.0 without it.
- `@dingen/core` exports `exportFile`, `linkFile`, `importFile`, `reId`
  and `planTagCleanup`. The server's tag merge is unchanged.
- Reload the web app to get the new version.

### Changed

- Fewer lines on screen: no line under the bar at the top of a page, in
  the head and foot of the sidebar, at the top of the task panel or under
  the title and tabs of Settings, and none between the sidebar, the list
  and the task panel. Their colours tell them apart; the grip to resize
  shows a line only on hover, while dragging or with keyboard focus
  (spec/entities.md §10.3).
- In the review on a wide screen the queue has the task panel's colour,
  between the sidebar's rail and the item, and the opened item in it the
  colour of a selected task row (spec/entities.md §10.3).

### Added

- The page title of every fixed list (Inbox, Today, Upcoming, Anytime,
  Someday, Logbook, Review) has the list's icon in its colour before it, as
  in the sidebar, like an area's icon and a project's circle
  (spec/entities.md §10.2).

- The spaces in a sync pull and snapshot now say whether the user owns
  them (`owner`), so an app knows offline which spaces go into its copy
  when the user signs out and keeps the data (spec/standalone.md §7). This
  is an optional new field: the sync protocol stays 4, and an app that
  gets no `owner` from an older server counts the personal space and the
  spaces where the user has Manage as owned.
- A copy linked to another account on the same server gets its new ids
  only in the file it sends, so a failed link leaves the data on the device
  exactly as it was. It keeps those ids per account until a link succeeds,
  so a link that reached the server without an answer is not doubled by
  the next one; an account that holds only the device's own data is merged
  without asking (spec/standalone.md §5.4, §6).
- Text shared to the Android app, or to the Apple share extension, on a
  fresh install becomes an Inbox task once the user has chosen a profile
  (spec/standalone.md §8).

- The native apps can be used without a server. The design is in the spec
  (`spec/standalone.md`), decided on 28 December 2026 and part of 1.0.0 for
  Linux, Android and Apple; the apps build it next. It covers:
  - starting with "Use without a server" and a local profile;
  - what works without a server, and what is hidden until a server is
    linked;
  - back-ups in the export format, read and written by the app itself;
  - linking to a server later through the import, including when the
    account already has data and when a link is cut off;
  - signing out with a copy on the device.
  - a one-time notice that Dingen makes no back-up of a local profile
    outside the device, with Export by hand as the way to keep a copy.

  The spec also gives a build order and a checklist per app, with the
  screen texts in English and Dutch. The conformance set is version 9, with
  a new suite `backup.json` (export, import, link file and new ids for a
  copy). The server needs no change; a new test pins that its import takes
  a link file with deleted items.

## 1.0.0-rc.4

The fourth release candidate for 1.0.0, on 28 December 2026. There was
no rc.3 of the server.

- A project planned for a later date now holds back its tasks until that
  date, as in Things.
- Dismissing "New in Today" works offline.
- A new task opens with Notes, When and List ready.
- Group headings show the project's circle or the area's icon.
- Long project and area titles are shown in full.
- New MCP tools to rename and delete headings and tags.

It is a pre-release like rc.2: it gets the image tags `1.0.0-rc.4` and
`:rc`; `:latest` stays on the last final release.

**Upgrading**

- No database migration. The sync protocol stays 4.
- One additive change to the REST API: `POST /api/auth/today-seen` now
  answers with the account's day (`todaySeenOn`) next to `ok`. It only
  takes a later day than the one the account has.
- Older apps (Android rc.2, Linux rc.3) keep working with this server.
  - They sync as before and ignore the new field.
  - Until they are updated, they still show the tasks of a project planned
    for a later date in Anytime.
  - They don't keep a "New in Today" dismissal they made offline.
- MCP: four new tools (`update_heading`, `delete_heading`, `update_tag`,
  `delete_tag`). `list_tasks` with list `anytime` follows the new rule for
  planned projects.
- The conformance set is version 8 (rc.2 had 7): four new cases in
  `views.json` for a project planned for a date. The feature set stays 1.0.
- Reload the web app to get the new version.

### Added

- MCP tools to rename and delete headings and tags: `update_heading`,
  `delete_heading`, `update_tag` and `delete_tag`. They do what the app does.
  Deleting a heading keeps its tasks in the project, without a heading.
  Deleting a tag takes it off every task and project, which stay, and moves
  the tags under it to the top level. A heading is named by id or title, and
  a title that is in more than one project is refused with the projects it is
  in. Renaming or deleting a heading needs Manage on its project, and a tag
  Manage on Everything, the same as the server already required for these
  changes. The sync protocol stays 4.

### Changed

- A project planned for a later date now holds back its tasks, as in
  Things: until the project's date comes, its tasks without their own date
  are not in Anytime (as was already so for a project on Someday), and the
  project itself shows as one row in Upcoming. From its date on the project
  is in Today and its tasks are back in Anytime. The project's date is never
  copied to its tasks, and a task with its own date or deadline stays in
  Today or Upcoming. MCP `list_tasks` with list `anytime` follows the same
  rule. The rule is in the spec (§4.2, §10) for every app; the conformance
  set is version 8, with four new cases in `views.json`.

- A task made with New task (or the key N) opens with Notes, When and List
  ready to fill in, instead of all folded away; the other fields stay in the
  Add row. The spec (§6.3) now also says what OK, Close, Escape and Enter do
  with the panel of a new task.

- In Today grouped by project, and in Anytime and Someday, a project's
  group heading shows its progress circle and an area's group heading its
  icon in its colour, as in the sidebar, instead of only the name. The rule
  is in the spec (§10.1) for every app.

### Fixed

- Dismissing "New in Today" now works offline. The web app keeps the day
  on the device, per account, so the banner stays away after a reload, and
  sends it as soon as the server can be reached again. The server only
  takes a later day than the one the account has, so a late retry from a
  device that was offline never brings the banner back; its answer now
  also gives the account's day (`todaySeenOn`). The rule is in the API spec
  (§3.4) for every app.

- A long project or area title is always shown in full. The member badges
  now sit on their own line under the title instead of beside it, with "+N"
  when more than three members can reach it. The title also grows a line
  when the window gets narrower or the badges arrive after it, so its last
  line is no longer cut off. In the sidebar a long project or area name
  still ends in an ellipsis, but now shows in full as a tooltip, and the
  arrow that folds an area no longer covers the end of the name. The rules
  are in the spec (§4.1) for every app.

## 1.0.0-rc.2

The second release candidate for 1.0.0, on 13 December 2026: a new app
icon, the website's colours on the sign-in screens, a higher sound when you
tick a checklist item, long checklist items that wrap, a repeating task
that moves and keeps its evening as one series, and Undo after an action on
several selected tasks. A pre-release like rc.1: it gets the image tags `1.0.0-rc.2` and `:rc`; `:latest` stays on the last
final release.

**Upgrading**

- No database migration and no change to the server's API: the sync
  protocol stays 4 and the MCP tools are the same as in rc.1.
- The conformance set is version 7 (rc.1 had 5): new cases in
  `actions.json` for moving a repeating task. The feature set stays 1.0.
- Reload the web app to get the new version and its new icon. An installed
  web app may keep showing the old icon on the home screen or in the dock
  until you install it again; that is up to the browser and the system.

### Added

- After an action on two or more selected tasks (completing, deleting,
  moving, a new date) a notice at the bottom says what happened, "9 tasks
  completed", with **Undo**. Undo puts everything back exactly as it was:
  status, date, evening, reminder, place and order, the series of a
  repeating task too, and the next instance that a completion made is taken
  away again. The notice stays 8 seconds (longer while the pointer or the
  focus is on it); ⌘Z or Ctrl+Z also undoes. Only the latest action can be
  undone. `spec/entities.md` §11 has the rule and the words for every app.
- The selection bar has a button to complete the selected tasks. Its
  buttons have one order on every platform and at every width (When, Move,
  Tags, Assign, Delete, then after a gap Complete), so Complete is never
  next to When; when there is no room, buttons go into ⋮ in a fixed order.
  `spec/entities.md` §11 fixes the order.
- Ticking a checklist item plays the sound for checking something off, at
  the same level but two semitones higher (playback rate 1.122, so it is a
  little shorter too). Only when you tick it yourself on this device and the
  sound is on in Settings; unticking and items ticked by sync stay silent.
  `spec/entities.md` §11 fixes the rate so every client sounds the same.

### Changed

- Specification: `spec/entities.md` §9 says in so many words that moving
  the open instance of a repeating task to another project, area or heading
  moves the whole series (its template gets the same place), that moving it
  to the Inbox or out of every place takes the template out too, and that
  moving a completed instance leaves the template alone. Clients already
  did this; the conformance set is version 6, with six new cases in
  `actions.json` ("move a repeating task: …"). The feature set stays 1.0.
- A new app icon, "the inbox": a checked note dropping into a tray, in pine,
  paper and sage, for the browser tab (now also as `favicon.ico`), the
  installed web app (with a maskable and a monochrome version) and the home
  screen on iOS. Notifications get their own single-colour badge.
- The app icon stands next to the name "Dingen" at the top of the sidebar
  and on the sign-in screens. The sign-in screens (sign in, register,
  forgot password, connecting an app) now have the colours of the website,
  dingen.app: cream, paper, pine and sage, with a pine dark theme. The rest
  of the app keeps its colours.

### Fixed

- Long checklist items run onto more lines inside the task panel instead of
  being cut off at its right edge, also while you edit one and in the field
  for a new item, and at phone width. Long words and addresses break where
  they must, in checklist items, the task's title and its notes, so nothing
  makes the panel scroll sideways. A line break pasted into an item becomes
  a space, as in the title.
- Moving the open instance of a repeating task to the Inbox, Anytime or
  Someday no longer takes the evening away from the whole series. The
  instance itself loses its daypart and reminder (it has no date), but the
  repeating task keeps them, so the next instance with a date is planned
  for the evening again, as `spec/entities.md` §9 now says. The
  conformance set is version 7, with four new cases in `actions.json`.

## 1.0.0-rc.1

The release candidate for 1.0.0: connecting Claude by signing in, signing
out your other devices when you change your password, a question before a
drag moves a task to another project, a sound when you check something off,
and the MCP tools in the shape they will keep in 1.x. A pre-release: it gets
the image tags `1.0.0-rc.1` and `:rc`; `:latest` stays on the last final
release, so a server on `:latest` does not get it.

**Upgrading**

- The sync protocol is unchanged (4): apps from 1.0.0-beta.1 on keep
  syncing. Signing out the other devices on a password change needs this
  server; older apps simply do not offer it.
- One database migration runs, `0015_oauth`. It only adds: the tables
  `oauth_clients` and `oauth_tokens`, and the columns `oauth_client_id` and
  `last_used_at` on `agents`. Nothing existing is rewritten. As with every
  migration, Dingen makes a `pre-update` backup in `/data/backups` first
  (see "Updating" in the README).
- MCP tools: `list_tasks` takes `assignedTo` and `maxDuration` (the old
  `assigned_to` and `max_duration` still work in 1.x); there is a new tool
  `reopen_project` (`complete_project` with `reopen: true` still works in
  1.x). `evening` and `time` on `create_task` and `update_task`, and the
  dayparts `morning` and `afternoon`, are gone: a call that still sends one
  is refused. Use `daypart: "evening"` and `reminder` instead, and update
  skills or scripts of your own that use them.
- Connecting Claude by signing in (OAuth) needs `DINGEN_PUBLIC_URL` set to
  an `https` address on its own host (not under a path prefix, not through
  Home Assistant ingress), and for claude.ai a server reachable from the
  internet. Agent tokens work as before.
- Reload the web app to get the new version.
- The apps of 1.0.0-rc.1 have their own notes. Android: the app ID is now
  `app.dingen.client`, so it does not update the old app; open the old one
  once while online, remove it, install the new one and sign in. Linux: the
  move to the new ID is automatic (you stay signed in); quick entry opens
  from `dingen capture` or a shortcut you set in Settings → General.

### Added

- Connect Claude by signing in: in claude.ai and the Claude apps you add
  Dingen as a custom connector with its `/mcp` address, sign in to Dingen,
  choose what Claude may reach and allow it. No token to copy. Dingen is its
  own OAuth 2.1 server (PKCE, client ID metadata documents and dynamic
  registration, refresh tokens that rotate); every connection becomes an
  agent in Settings > Agents, marked "connected by signing in", where you
  change its access or disconnect it. `spec/mcp-oauth.md` has the details.
- Changing your password offers "Also sign out on your other devices", on
  by default: every other session of the account ends (browsers and apps);
  this one stays signed in, and agents' tokens and Claude connections keep
  working. `POST /api/auth/password` takes `signOutOthers` and answers
  `signedOut` (`spec/api.md` §3.2, with the words for every client).
- Dragging a task onto the group of another project or area (Today by
  project, Anytime, Someday) asks "Move "…" to …?" first, with Move and
  Cancel; Cancel leaves it where it was. Reordering within a group and
  dropping on the sidebar move at once, as before. The rule and the words
  are in `spec/entities.md` §11 for every client.
- A soft sound when you check something off: one gentle strike of a small
  singing bowl when you complete a task or a project in the web app. Not
  when you reopen, cancel or delete, not for checklist items, not for
  changes that come in from another device or an agent, and not when a
  task is completed from a reminder's notification. Settings > General has
  "Sound when you check something off", with a button to hear it; it is on
  by default and kept per device. The sound is made by a script in this
  repository (`scripts/sounds/make.mjs`), not taken from anywhere; it is
  part of the app, so it works offline and nothing is fetched from outside.
  `spec/entities.md` §11 has the rules for the other apps.
- MCP: the server speaks protocol 2026-07-28 as well, the revision without
  the `initialize` handshake, next to the versions it spoke before
  (2025-11-25, 2025-06-18, 2025-03-26, 2024-11-05, 2024-10-07). Both `/mcp`
  and the stdio command (`dingen-mcp`) serve both eras.
- MCP: a new tool `reopen_project`, and annotations on every tool: the
  reading tools carry `readOnlyHint`, the deleting ones (and
  `convert_task_to_project`, which deletes the task) `destructiveHint`, so
  a client can ask before it acts.
- `spec/entities.md` §12: capturing a task from outside the app's window
  (sharing to Dingen on Android, the drawer on Linux, the field in the
  Omarchy plugin) is an optional platform function. It makes one task in
  the personal space: in the Inbox by default, or with a When the user
  picks (today, this evening, anytime, someday, a date) and optional notes,
  with the rules of a new task in the app. It is no part of the feature
  set.
- The version rules from 1.0.0 on are written down: `<major>.<minor>` is the
  feature set and is the same for the server and every app, the last number
  counts bugfix releases per product, and a bugfix release holds fixes only.
  See "Versioning" in `CONTRIBUTING.md`; `ROADMAP.md` and `spec/README.md`
  point to it. The shared Rust core `dingen-core` follows the same feature
  set, with tags `core-v<major>.<minor>.<bugfix>`.
- CI checks those rules: a bugfix release may not change `spec/` (except
  commits marked `Spec-Correction:`) and its changelog has only
  `### Fixed`; a new minor starts at `.0` and raises the conformance set;
  `spec/conformance/manifest.json` names its `featureSet`, which must match
  the version. See "What CI checks" in `CONTRIBUTING.md`.
- The migration tests now hold a database of every release before 1.0:
  test databases of 1.0.0-beta.2 to beta.5 were added, each made by that
  release's own code, with a morning task, a calendar in an area and
  invitations besides the earlier data.
- `RC.md` lists what is still to be checked by hand, what is known to be
  wrong and which documentation is out of date before 1.0.0. It goes away
  when 1.0.0 is out.

### Changed

- Larger text on phones: on a touch screen up to 720px wide the web app's
  base size is 17px instead of 15px, and every size grows with it. Text
  also follows the browser's own text-size setting now (the base was a
  fixed 15px).
- Settings > General: the Reminders setting stood in one cramped row, with
  its switch, its explanation and its button squeezed next to each other.
  They now stand one under the other, like the sound setting.
- Image tags: only a final release becomes `:latest` (and `X.Y`). `:rc` is
  the newest release candidate or final release, whichever came last.
  Production is rolled out for a candidate only while the repository
  variable `PROD_FOLLOWS_RC` is `true`.
- MCP tools, tidied before they become a promise at 1.0: `list_tasks` takes
  `assignedTo` and `maxDuration`, camelCase like every other parameter
  (`assigned_to` and `max_duration` still work in 1.x). The descriptions
  say that the task tools take an id and no title and what `list_tasks`
  does without `list`, and `update_project` no longer offers `inbox` for a
  project.
- MCP: the server moved from `@modelcontextprotocol/sdk` 1.x and
  `@hono/mcp` to `@modelcontextprotocol/server` 2.x. `/mcp` stays stateless
  and takes agent tokens and OAuth tokens; GET and DELETE on it answer 405,
  as there are no sessions. `tools/list` describes the tools' input in JSON
  Schema 2020-12 instead of draft-07.
- MCP: a request in a version the server does not speak still gets 400 and
  one line in the log, now with the 2026-07-28 error "Unsupported protocol
  version: <version>" when the client sent its version in the request.
- Calendar appointments stay in the server's time zone (`DINGEN_TIMEZONE`)
  for 1.0, on every device; the README says so under Known limitations
  and `spec/api.md` §8.3 tells clients not to convert them.

### Removed

- MCP tools: `evening` and `time` on `create_task` and `update_task`, and the
  dayparts `morning` and `afternoon`, as announced in 1.0.0-beta.5. Use
  `daypart: "evening"` for the evening and `reminder` for an exact time. A
  call that still sends one of them is now refused with an error instead
  of being converted or ignored; `create_task` and `update_task` refuse any
  field they do not know. The Dingen plugin's skill says so.

### Fixed

- The server no longer grows in memory with every query: it reuses prepared
  statements (the 500 most recently used per connection). Since
  better-sqlite3 13 a statement is freed only after control returns to the
  event loop (WiseLibs/better-sqlite3#1535), and drizzle prepares a new one
  per query, so a push of 1000 changes held on to about 22 MB outside the JS
  heap.
- The limits of signing in, two-step codes and "Forgot password?" now forget
  what they remember by themselves, as the limit of invitation requests
  already did. Before, a client address, an email address or an account
  stayed in memory until the same one came back or the server restarted.
  Now, also when it never comes back:
  - "Forgot password?": the client address and the address asked for, at
    most 61 minutes after the last counted request;
  - signing in: the address with the client address, at most 16 minutes
    after the first failed attempt (or at once after a sign-in that works);
  - two-step codes: the count of wrong codes for an account at most 16
    minutes after the first wrong code, and a sign-in that waits for its
    code at most 6 minutes.

  The limits themselves did not change. Nothing of this is ever stored in
  the database. `spec/protocol.md` §10.2 and §10.3 and `spec/api.md` say so.

## 1.0.0-beta.5

Today as in Things, with only This Evening, and requesting an invitation
from the sign-in screen. A pre-release; `:latest` points to it. No database
migration: the address for invitation requests is kept with the registration
mode, and a task that had a morning or afternoon keeps that value, which is
no longer read. The sync protocol is unchanged (4), so apps from
1.0.0-beta.1 keep syncing. Reload the web app to get the new version.

- Today works as in Things. The calendar events of the day stand together at
  the top, above every task (all-day events first), no longer spread over
  parts of the day. Then the tasks of the day in your own order, then one
  section "This Evening". That section only shows when it has a task, or
  while you drag one.
- The only part of the day is the evening. Morning and afternoon are gone:
  from the When picker (which now offers Today and This Evening next to each
  other), from the badges, from Today's groups and from the demo data. Under
  a later date the picker has one switch, Evening; such a task shows a small
  evening mark in Upcoming and lands in This Evening when its day comes.
- Nothing is migrated or deleted. A task that was planned for the morning or
  afternoon keeps that value in the database, but every app reads it as "no
  part of the day" and no app writes it again. Those tasks now stand among
  the other tasks of the day, at the place their Today order gives them.
  Reminders are not touched: they go off at exactly the same time. Only the
  suggested time of a new reminder changed for a task that had the
  afternoon: 09:00 instead of 13:00 (19:00 for an evening task, as before).
- Agents (MCP): `daypart` is `evening` or null. `morning` and `afternoon` are
  still accepted from old callers and stored as null; task output only
  carries `daypart` when it is the evening. The deprecated `evening` and
  `time` still work: a time from 18:00 gives the evening, an earlier time
  none, and a reminder at that time as before.
- Importing a file of version 1 or 2, and updating a server from
  1.0.0-alpha.5 or older, follow the same rule: a time before 18:00 no longer
  gives a morning or afternoon, only the reminder at that time.
- Requesting an invitation. On a server where only people with an invitation
  can register, the sign-in screen can offer "Request an invitation": the
  visitor gives an email address and, if they like, a name and a short
  message. The server mails that to an address the administrator chose in
  Settings → Administration → Registration; a reply goes to the requester.
  The administrator then makes an invitation link as before and sends it
  back. Off until an address is set; it also needs mail (`SMTP_HOST` and
  `SMTP_FROM`). Never on a demo server.
- Nothing about a request is stored: no list in the app, nothing in the
  database. The answer on the sign-in screen is the same whether or not the
  address already has an account. Limits per hour: 5 requests per client
  address, 2 mails per requester address, 20 mails for the whole server.
- A request that fails because the mail server refused the mail still counts
  towards the limit of the client address; it does not count towards the
  other two.
- The limits remember a client address and a requester's address in memory
  only, and the server now forgets each of them by itself at most 61 minutes
  after its last counted request. Before, an address stayed until the same
  one came back, the server restarted or more than 10,000 were held.
- MCP over `/mcp`: a request with an `mcp-protocol-version` the server does
  not know now gets the answer it should, 400 with the JSON-RPC error
  "Unsupported protocol version" and the list of supported versions. It got
  500 `internal` before, and the server log got a stack trace for every such
  request; now it is one line with the status, the path, the message and
  the `mcp-protocol-version` and `user-agent` the client sent (cut off, and
  without line ends), so the log shows which client and version it was. The
  same goes for every other refusal of the MCP transport (a missing or wrong
  `Accept` or `Content-Type`, for example). A real fault in the server still
  gives 500 and the stack in the log. The server supports the MCP protocol
  up to 2025-11-25.
- Specification: `spec/entities.md` §6.1 (morning and afternoon read as none
  and are never written) and §6.2 (Today and Upcoming on screen); the
  conformance set is version 5 (`eveningOnly`, `todaySections` in place of
  `tasksByDaypart` and `eventsByDaypart`, new cases for moving and changing).
- Specification: `spec/api.md` §5.5 has the new endpoints
  (`POST /api/auth/invitation-request`, `GET` and `PUT
  /api/admin/invitation-request`) and the form, and `GET /api/auth/status`
  has the new `invitationRequest`.

## 1.0.0-beta.4

Undoing a repeating task no longer leaves two of them. A pre-release;
`:latest` points to it. No database migration. The sync protocol is
unchanged (4), so apps from 1.0.0-beta.1 keep syncing. Reload the web app to
get the new version.

- Repeating tasks: when you check off an instance and undo that (or reopen
  it from the Logbook), the next instance that the check made is taken back,
  as long as nothing changed it. A next instance you changed (title, notes,
  checklist, date, daypart, tags, place, order), completed or deleted stays,
  and so does everything after it.
- Duplicates that already exist are not cleaned up automatically. Where a
  repeating task shows twice, delete one by hand; the series goes on from
  the other.
- Deleting a selection that holds every open instance of a repeating task
  now makes the next instance. It used to end the series silently: each one
  saw the other as still open.
- MCP: `cancel_task` on an instance of a repeating task makes the next
  instance, as completing does; it used to end the series. `reopen_task`
  takes the next instance back as described above.
- An instance made by a version before this one is recognised only when it
  was created in the same millisecond as the completion; otherwise undoing
  leaves it, as in 1.0.0-beta.3.
- Specification: `spec/entities.md` §9.1 to 9.3 give the exact rules for
  every client (which instance is "the next one", when it is untouched, what
  concurrent devices end up with, and how a selection is handled). The
  conformance set is version 4: 27 new cases in `actions.json`, with the new
  actions `toggleTasks`, `cancelTask`, `cancelTasks` and `deleteTasks`, and
  `fieldTs` in the input where a case needs it. The repeating tasks in three
  cases of version 3 got another id; they clashed with a plain task.

## 1.0.0-beta.3

Undo for checking off, and a count beside Review. A pre-release; `:latest`
points to it. No database migration. The sync protocol is unchanged (4), so
apps from 1.0.0-beta.1 keep syncing. Reload the web app to get the new
version.

- A task you check off stays in its list for 4 seconds (it was 1.2), in
  Inbox, Today, Upcoming, Anytime, Someday, projects and areas. Click its
  checkbox again within that time and it is open again, in the same place.
  Every task gets its own 4 seconds.
- In the Logbook (filter Completed) a completed or canceled task reopens
  with its checkbox and goes back to its list or project. It now stays where
  it stood for those 4 seconds instead of jumping to the bottom of the list.
- Repeating tasks: checking off an instance, undoing that and checking it
  off again no longer makes a second next instance. While another instance
  of the same repeating task is open, completing or deleting one creates
  nothing. This also holds for the MCP tools.
- Review in the sidebar shows how many areas and projects are due for
  review, like the counts of Inbox and Today; nothing when none is due.
- Specification: `spec/entities.md` §9 and the new §11 describe this for
  every client (the linger time, reopening, the sidebar counts). The
  conformance set is version 3, with four new cases in `actions.json`.

## 1.0.0-beta.2

Faster capture, Today per area and calendars that belong to an area. A
pre-release; `:latest` points to it. The update runs one small database
migration (with a backup first). The sync protocol is unchanged (4), so apps
from 1.0.0-beta.1 keep syncing. Reload the web app to get the new version.

- Quick capture: Enter in the title of a new task saves it and starts the
  next one, on every page that adds tasks. Enter in an empty title or Escape
  ends the run. Enter in the title of an existing task still closes the panel.
- Today has an area filter in the filter popover: only the tasks and projects
  of one area. The choice is kept per device until you clear it.
- A calendar can belong to an area (Settings → Calendars). With the area
  filter on, Today hides the appointments of calendars that belong to another
  area; calendars without an area always show. The database migration
  `0014_calendar_area` adds the column; `/api/calendars` and
  `/api/calendars/events` report `areaId`.
- MCP: `update_task` with `project` or `area` and `when` in one call on an
  Inbox task now keeps the given `when` (a date, today or someday); it used
  to end up Anytime.
- Demo mode: Sam follows two calendars, each linked to an area. The server
  writes their appointments itself, relative to today, without fetching
  anything.
- The README shows a screenshot of Today, in light and dark.
- The migration tests now also cover a database of 1.0.0-beta.1.

## 1.0.0-beta.1

The first beta: phases 1 and 2 of the roadmap are complete. From this release
on the sync protocol stays compatible until 2.0; the MCP tools may still
change until 1.0. A pre-release; `:latest` points to it. The update runs a
small database migration (with a backup first) and migrates databases from
every earlier release. Reload the web app to get the new version; a tab that
was left open on an older version must be reloaded too. Update the Claude
plugin for its updated skill, and pull the new image for a stdio MCP server
(`dingen-mcp`): web apps and stdio MCP servers from 1.0.0-alpha.9 and earlier
can no longer sync.

- Sync protocol 4. Clients that speak an older protocol (the web app and the
  stdio MCP server from 1.0.0-alpha.9 and earlier) are refused with
  `426 client_outdated` and must update. From now on the web app reloads by
  itself when this happens, and shows "This version of Dingen is out of
  date" if reloading does not help; the stdio MCP server says to update. The
  MCP server over `/mcp` runs in Dingen itself and needs nothing. Gone: pulls
  with `since=` (protocol 1), the conversion of `evening` and `time` for
  protocol 2 clients, and the `seq` over all spaces in snapshot and push
  answers.
- From 1.0.0-beta.1 until 2.0 the sync protocol only grows (new optional
  fields with a default, new entity types); a contract test pins it. The MCP
  server info now reports the Dingen version with the protocol, for example
  `1.0.0-beta.1+protocol.4`; `/api/health` reports `version` and
  `syncProtocol`.
- The step-by-step review of before 1.0.0-alpha.8 is gone as an entity type.
  The database migration `0013_drop_reviews` deletes the stored review runs;
  older export files with reviews still import, without them.
- Every release is now tested to migrate a database of every alpha release
  (1.0.0-alpha.1 to alpha.9) and keep its data.
- The Claude plugin's skill: tasks are named by id (projects, areas, headings
  and tags also by title), and what to do when the plugin is too old.
- Documentation: the README, the roadmap and the contribution notes describe
  the beta.

## 1.0.0-alpha.9

A calmer redesign with one layout for every pane, administration in the app,
password reset and two-step verification. A pre-release; `:latest` points to
it. The update runs two database migrations (with a backup first) and a third
small one for push notifications. Optional: set `SMTP_*` and
`DINGEN_PUBLIC_URL` for mail; Home Assistant users get these as app options.
Registration is now chosen in Settings → Administration; your current
setting carries over. Reload the web app to get the new version.

- Mail: set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`,
  `SMTP_FROM` and `SMTP_SECURE`, and `DINGEN_PUBLIC_URL` (the address people
  open Dingen on, used for links in mail). Settings → Administration shows
  whether mail is set up and sends a test mail.
- Password reset: with mail and `DINGEN_PUBLIC_URL` set up the sign-in
  screen offers "Forgot password?": a link that works once, for an hour, mailed in English or
  Dutch, without telling whether an address has an account. An
  administrator can also make a one-time reset link (24 hours) for a user to
  pass on by hand. A reset signs the account out everywhere; agents' tokens
  keep working.
- Two-step verification with an authenticator app, optional for everyone
  (Settings → Account), with ten recovery codes. Administration shows who
  has it on and can turn it off for someone who lost their phone.
- Administration in Settings, for administrators (replaces the Invitations
  tab): the users with when they joined and were last active; make someone
  an administrator; block an account (signed out everywhere, no sign-in, no
  two-step step or reset link, its API and agent tokens and Home Assistant
  access refused, no notifications) and unblock it; delete a blocked
  account permanently with all its own data, after typing its email address
  and with a backup first. Nobody can block, delete or unadmin themselves or
  the last administrator. Everything under `/api/admin` is for
  administrators in a browser session (or Home Assistant) only; agent and
  API tokens are refused.
- Registration in the app: who may create an account (nobody, with an
  invitation, anyone) is chosen in Administration and stored in the
  database; `DINGEN_REGISTRATION` is only the starting value, and an
  existing server keeps its current setting.
- Backups in the app: the backups are listed with date, kind and size; back
  up now, download one, or restore one after typing "restore". A restore
  makes its own backup first and restarts the server's database in place;
  devices load a fresh copy.
- Two database migrations, with a backup first: `0011_mail_reset_totp`
  (reset links, recovery codes and two-step settings) and
  `0012_blocked_users` (`blocked_at` on `users`).
- A calmer, more consistent look (the first step of a redesign): one set of
  design tokens for space, type, radius, shadow and motion, a finished dark
  theme, quiet buttons with one primary per screen, one icon button, one
  style for the active item, soft menu hovers and section headings without
  capitals. The rules are in `DESIGN.md`.
- One layout for every pane: the sidebar, the review list, the content, the
  task panel, Settings and Search each have the same 48px head with a title
  and icon buttons on the right, so their first lines line up. On a desktop
  the list's actions (new task, When, Move, Tags, …) and the page's own
  (filter, focus, `…`) move from the bottom bar into the content's head; on
  a phone the bottom bar stays. Search sits in the sidebar's head. A project
  in an area shows a quiet "Area ›" path in the head, and the task panel
  shows where its task lives. In the Review the sidebar folds to a rail of
  icons and the review list takes its place; each item says when it was last
  reviewed and how many tasks are open.
- The sidebar folds to a rail of icons with a button in its head, and
  unfolds with the same button on top of the rail (or with `[`). The rail
  shows the lists and the areas; the choice stays on this device, and
  opening a list or area from the rail keeps it folded. In the Review the
  sidebar still folds by itself, but the button unfolds it there too. Search
  in the sidebar's head is a plain magnifying glass. Phones keep the drawer.
- Menus and popovers are one kind of sheet: the same surface everywhere,
  sections with a small heading (Planning, Organisation; When, Daypart),
  icons in front of menu items, the delete action last under a line. On a
  phone they come up from the bottom with a grab handle, and close with a
  tap beside them or a swipe down. Empty lists and pages all show a short
  title with one sentence, and the Logbook no longer shows "Loading…" as if
  it were empty.
- Push notifications arrive in the language of the device: when you turn on
  reminders, the device sends its app language along, and again when you
  change the language. Reminders and "an agent assigned you a task" then come
  in that language (English for devices that did not tell yet; open Settings
  once to update them). The update runs a small database migration (a
  `language` column on `push_subscriptions`), with a backup first.
- The server keeps the change log for a year: older changes are removed
  daily, after the nightly backup (and at startup when overdue), in small
  batches. Your tasks, projects and exports are not affected; the activity
  log (Logbook) no longer goes back more than a year. A device that was
  offline for longer than that loads its data afresh instead of syncing the
  missing changes.

## 1.0.0-alpha.8

A new, simpler review: every project and area has its own review frequency,
and the Review page lists what is due beside the sidebar. Also: Someday items
at the bottom of project and area pages, dragging a whole selection, and
Anytime without what is in Today. A pre-release; `:latest` points to it. The
update runs a small database migration (a column on `users`), with a backup
first. The daily, weekly and monthly reviews are gone; the MCP review tools
changed, so update the MCP plugin. Reload the web app to get the new version.

- A new, simpler review. Every project and area has a review frequency
  (every N days, weeks, months or years; every week unless you change it, in
  the `…` menu of the project or area). Once that time has passed since its
  last review, it shows on the Review page: a list of what is due that slides
  out of the sidebar, in sidebar order, with the selected project or area
  beside it, fully editable. An area shows only its own tasks; its projects
  have their own review. "Mark reviewed" moves on to the next one. Someday
  projects come along too.
  The daily, weekly and monthly reviews with their steps are gone, and so are
  the review signals and the review notice in Today. No database migration.
- MCP: `review_queue` lists what is due for review and `mark_reviewed` marks
  a project or area reviewed; `update_project` and the area tools take a
  review frequency. The step tools (`start_review`, `get_review`,
  `complete_review_step`, `complete_review`) are gone.
- Today shows a banner when tasks came in by themselves, because the date
  they were planned for arrived: "3 new tasks in Today", with a dot on each.
  What you move to Today yourself does not count. OK hides it on every device.
  Database migration: a column on `users`.
- A new project's title asks for the desired outcome.
- Dragging one of several selected tasks moves all of them, wherever you
  drop them (a list, project, area, heading or a place in the list), in
  their order; the drag shows how many. Moving a selection keeps its order.
- Anytime no longer shows what is in Today: a task is in one of the two.
  The project and area pages still show all their tasks.
- On a project's and an area's page, Someday tasks (and an area's Someday
  projects) sit together at the bottom under "Someday", before Completed.
  The circle in front of a Someday task or project is drawn dashed.

## 1.0.0-alpha.7

The Inbox now holds everything that is not processed yet, and the weekly
review walks areas and projects together. A pre-release; `:latest` points to
it. No database migration. After the update, existing tasks without a project
or area show in the Inbox. Reload the web app and update the MCP plugin to
get the new version.

- The Inbox holds every task that is not processed yet: a task leaves it once
  it has a project or area and a When. A task with only a date stays in the
  Inbox and also shows on its date in Today and Upcoming. Existing tasks
  without a project or area now show in the Inbox.
- A new task made on a project's or area's page goes into that project or
  area (Anytime), after its last task; from the other lists it still goes to
  the Inbox.
- Weekly review: Projects and Areas are one step, "Areas and projects": per
  area a card for the area itself, then one for each of its projects. The
  "Loose tasks" step is gone; those tasks are in the Inbox now.
- A project in the weekly review shows its headings and the same order as the
  project's page, and its tasks can be dragged.

## 1.0.0-alpha.6

Dayparts and estimated durations, a calmer task panel and page header, and a
lot of everyday work: selecting several tasks, a drawer on phones, focus mode,
tags in Settings and converting a task into a project. A pre-release;
`:latest` points to it. The update runs a database migration with sync
protocol 3 (with a backup first; if it fails the backup is put back and
Dingen stops). Older apps and the previous MCP plugin keep working; reload
the web app to get the new version.

- A calmer page header on lists, projects and areas: the title with a few quiet icon buttons on its right (Filter, Focus on Today, and the `…` menu, which on Today holds My order / By project) and one muted line under it (on Today the date and the day total). Tag and duration filters live in one Filter popover; a filter that is on shows as a small chip with × under the title.
- Links in notes (http, https and www.) are clickable and open in a new tab; click elsewhere on the text to edit. The notes of a project in a review show links too.
- Drag the edge of the sidebar or the task panel (beside the list) to make it wider or narrower, with mouse, finger or pen; double-click or double-tap puts the default back, and the arrow keys move a focused edge in steps. The widths are kept per device, and the list always keeps room.
- Select several tasks at once (web): Shift-click selects a range, Cmd/Ctrl-click
  adds or removes one, Shift+Arrow extends the selection; on a touch screen a long
  press starts selection mode, where taps add and remove tasks. The toolbar shows
  how many are selected and When, Move and the new Tags button act on all of them;
  Backspace/Delete (or the toolbar's Delete button) deletes them after one
  confirmation. Escape clears the selection.
- Settings → Calendars: removing a calendar now goes through a `…` menu with a confirmation, like deleting a project.
- MCP tools `delete_project` and `delete_area`, only for an agent with Manage
  on that project or area (or on Everything): they delete like the app does,
  including headings, tasks and, for an area, its projects. Without Manage the
  tool refuses with a clear message.
- Focus mode in Today (web): a Focus button in the header, or the F key, shows
  only today's tasks at full width: no calendar events, review banners,
  sidebar or empty groups. Escape leaves it. Remembered per device.
- Push notification when an agent assigns you a task: "Claude assigned you a
  task" with the task title, on the devices where notifications are on.
  Clicking it opens the task. Nothing is sent when you assign a task
  yourself, when an agent sends the same assignee again, or when an agent
  completes a task (that stays in the Logbook).
- On phones the sidebar is a drawer from the left instead of the bottom
  navigation bar: the menu button top left or a swipe from the left screen
  edge opens it, with the same lists, areas, projects, New List and Settings
  as on the desktop. Choosing a list, Escape or tapping beside it closes it.
- Settings → Tags: every tag as a tree with its number of open tasks. Create a
  tag (always lowercase), rename it inline (a name already used in the same
  space is refused), move it under another tag or to the top level, and
  delete it: it comes off its tasks and projects, which stay, and the tags
  directly under it move to the top level. The settings tabs fit on one row
  again.
- Dayparts and estimated duration, groundwork (core and server): a task has a
  daypart (morning, afternoon or evening) instead of This Evening and a time
  of day, and an optional estimated duration. A reminder keeps its own exact
  time and no longer follows the task. The update converts existing tasks
  once, with a backup first: This Evening becomes the evening daypart, a time
  becomes its daypart, and a task with a time but no reminder gets a
  reminder at that time, so no notification is lost. Sync protocol 3 and
  export format 3; older clients and export files keep working and are
  converted.
- Dayparts in the web app: the When picker offers Today, Tomorrow, Next week
  (the Monday of next week), a date and Someday, and under a date a choice of
  no daypart, morning, afternoon or evening; the separate This Evening choice
  is gone. Today shows the tasks without a daypart first, then Morning,
  Afternoon and Evening when they hold something, with calendar events under
  the daypart of their start time; dragging a task into a daypart sets it.
  The estimated time shows per daypart and for the whole day. Upcoming and the
  task panel show the daypart.
- Estimated duration in the web app: add a duration to a task from the Add
  row of the task panel (5m, 15m, 30m, 1h, 2h, or type any value such as 45
  or 1h30); the row shows it small and grey on the right. Today and Anytime
  get a duration filter next to the tags (at most 5m, 15m, 30m or 1h), kept
  per device; tasks without a duration drop out while it is on. The activity
  overview names duration changes.
- MCP tools and plugin: `create_task` and `update_task` take a `daypart`
  (morning, afternoon, evening) and a `duration` in minutes; `list_tasks`
  gets a `max_duration` filter and shows daypart and duration. The old
  `evening` and `time` fields still work for this version and are converted
  (a time becomes its daypart plus a reminder); they are marked deprecated.
  The Dingen skill describes dayparts, reminders as the one exact time, and
  durations.
- The task panel stays open when its task leaves the list, for example after
  choosing Tomorrow in Today, so more fields can be filled in; an OK button
  at the bottom closes it.
- Convert a task to a project, from the task panel's menu or with the MCP
  tool `convert_task_to_project`: the project takes the task's title, notes,
  area, tags, plan date and deadline, each checklist item becomes a task in
  it (ticked items completed), the task is deleted and the project opens.
- A calmer task panel: every field, including notes, checklist, When, list
  and tags, only shows once it has a value; the others are in the Add row,
  and adding one opens it (the When and list choices open right away). A
  section heading only shows with a field in it. A new task now always starts
  in the Inbox, from any list, project or area (the + button is on every list,
  the Logbook too); choosing a When or a list in the panel moves it there.
- Long project and area titles wrap onto more lines instead of being cut off;
  the Logbook's filters (kind, who, period) moved into the filter button,
  with a small chip for each filter that is on.

## 1.0.0-alpha.5

A calmer task panel, spaces as groundwork for sharing, lowercase tags and
backups with a safety net. A pre-release; `:latest` points to it. The update
runs a database migration (with a backup first; if it fails the backup is put
back and Dingen stops).

- Backups: every night from 03:00 (in `DINGEN_TIMEZONE`) Dingen writes a
  consistent backup to `DATA_DIR/backups`, while it runs. Kept: 7 daily, 4
  weekly and 3 monthly, plus the 10 newest from before an update. Backup names
  now hold the kind, the moment and the schema version. `DINGEN_BACKUPS=off`
  turns the nightly ones off.
- A failed update no longer leaves a half-migrated database: if a database
  migration or a one-time data conversion fails at start, Dingen puts back the
  backup it made just before, says so in the log and stops, so the previous
  version can be started. Data conversions get a backup first too.
- The `dingen` command in the Docker image: `dingen backup`, `dingen backups`
  and `dingen restore <file>` (only with the server stopped; saves the current
  state first and refuses files that are not a Dingen database or come from a
  newer version).
- Sync after a restore: devices that are ahead of the server load a fresh
  copy instead of missing changes; unsent changes are kept. Protocol 2 pulls
  mark such a space `resync`; protocol 1 pulls get 409 `cursor_ahead`.
- One server per data directory: the server holds a lock on
  `DATA_DIR/dingen.lock` and does not start when another one (or a restore)
  holds it.
- Task panel: a task opens in a panel that slides in from the right (beside
  the list on wide screens, over it on medium widths, full screen on phones).
  With a mouse a click selects a task and a double click or Enter opens it; on
  touch screens a tap opens. With the panel open, arrow keys and clicks switch
  the task. The address bar holds the open task (`?task=`), so a reload or a
  jump from Search keeps it open.
- The panel is calm: the title with a `…` menu (Duplicate, Delete), notes, the
  checklist with a heading and count, then Planning (When; time and reminder,
  deadline and repeat only when set) and Organisation (List with its heading,
  Tags; Assigned only when set). Empty fields are added from a row at the
  bottom. Everything saves as you type.
- Duplicate a task: the copy lands right below the original, with an
  unchecked checklist, without repeat or assignee.
- Projects and areas show completed tasks in their own folded "Completed"
  section at the bottom, instead of under the last heading.
- Reviews: a weekly or monthly review that was never done counts from the day
  the account was created, so a new account is not asked for a review right
  away. The banners on Today can be closed until tomorrow.
- Tags are always lowercase. Existing tags are converted once at start;
  tags that become equal are merged and tasks point to the one that stays (the
  Logbook shows this as done by Dingen).
- Spaces (groundwork for sharing; nothing changes in use yet): all data
  belongs to a space, every account has a personal space, access goes through
  membership. The sync protocol is version 2 with a cursor per space (`GET
  /api/sync/pull?cursor=`); the old `since=` form keeps working for older
  clients. Entities can move between spaces with their contents. The export
  format is version 2 with the spaces you own; version 1 files still import,
  reviews now included. The update runs a database migration (with a backup
  first).

## 1.0.0-alpha.4

Dingen as a Home Assistant app. A pre-release; `:latest` points to it. The
update runs a database migration (with a backup first).

- Home Assistant: Dingen is a Home Assistant app (add-on), from the repository
  KleijnICT/dingen-app-ha-addon. It opens in the sidebar through ingress and
  signs you in with your Home Assistant user; each Home Assistant user gets an
  own account (the first one is the administrator). Options: registration on
  the direct port and the log level; the time zone comes from Home Assistant.
  Port 8080 is optional, for the installed web app, reminders and MCP. Data
  lives in the app's folder and goes into Home Assistant backups. Every release
  appears as an update in Home Assistant with its changelog.
- Settings → Account: set a password (for an account from Home Assistant) or
  change it. `POST /api/auth/password`; `/api/auth/me` reports
  `homeAssistant` and `hasPassword`.
- The web app works under a path prefix (as Home Assistant ingress serves
  it); there it does not install a service worker or offer web push.
- The Docker image starts as root only to give `/data` to the `node` user,
  then runs as `node`; existing installs are unchanged. The update runs a
  database migration (with a backup first).
- Cache headers for `sw.js`, the manifest and the hashed assets are sent
  again; they were lost.

## 1.0.0-alpha.3

Agents as members, the Logbook as activity and a calendar fix. A
pre-release; `:latest` points to it. The update runs a database migration
(with a backup first): existing API tokens become agents with full access.

- Agents: API tokens became agents, members of your Dingen with a name, icon
  and colour. Each agent has one token (rotate or revoke it) and scopes with a
  level: Everything, the Inbox, an area or a project, each Read, Edit or
  Manage. The MCP and the API only show an agent what is in its scope and
  refuse writes outside it (`403 agent_scope`); moving something out of the
  scope is refused too. The sync API, export and import need the scope
  Everything. Existing tokens became agents with Everything and Manage, so
  connections keep working.
- Every change records who made it (you or which agent).
- Settings → Agents (was Connections): create agents, pick icon and colour,
  give scopes with a level, show the token once, rotate or revoke. A project
  or area has a Members panel in its `…` menu, with avatars next to the title
  when an agent can reach it.
- Assigning: tasks can be assigned to you or an agent that can see them. The
  MCP takes `assignee` (`me`, a member id or null) in `create_task` and
  `update_task`, filters `list_tasks` with `assigned_to`, returns
  `assigneeId` and lists the members in `overview`.
- API: `GET /api/members`, `/api/agents` (create, change, new token, revoke)
  and `GET /api/access`; `/api/auth/me` reports the `member`. The
  `/api/auth/tokens` endpoints are gone.
- Logbook as activity: everything that was added, completed, reopened,
  changed or deleted, by you or by an agent, newest first and per day, with
  the member's avatar and what changed ("changed When from Today to Friday";
  notes only say that they changed). Filters for kind, who and period; more
  loads as you scroll. The list of completed items is the "Completed" filter.
  Changes to the same item by the same member within five minutes are one
  line. API: `GET /api/activity`; MCP: `get_activity`. An agent only sees
  activity on what it can read.
- Area icons: Bitcoin and a gamepad.
- Calendars: a changed or cancelled occurrence of a repeating appointment
  (common in Office 365 / Exchange feeds) no longer shows up under every other
  repeating appointment, so Today no longer lists the same appointment many
  times, and occurrences that clashed with another series' change are back.
  A calendar that failed to load is retried after about a minute instead of
  15, and Settings no longer says there are no calendars while loading.
  Agents need Everything (read) to see calendars and Everything (manage) to
  add, change or remove one.
- Demo: Sam has a Research assistant and a Bookkeeper with a few days of
  work and assigned tasks.
- Roadmap: location reminders in the native apps.

## 1.0.0-alpha.2

Invitation-only registration and safer updates. A pre-release; `:latest`
points to it.

- Invitations: `DINGEN_REGISTRATION=invite` lets people register only with
  an invitation link. The first account is the administrator (on existing
  servers: the oldest account) and creates, copies and withdraws links in
  Settings → Invitations. A link works once and expires after 14 days.
  API: `GET`, `POST /api/invitations`, `DELETE /api/invitations/:id`;
  `/api/auth/me` reports `isAdmin`.
- Backup before migrations: when an update brings database migrations,
  Dingen first copies the database to `DATA_DIR/backups` (ten most recent
  kept). If the copy fails it does not migrate and stops.
- Settings: the seven tabs now fit the window on every width.
- Releases: images built from `main` (pre-releases included) get the
  `latest` tag. Maintainers can let CI roll out every build to a Docker host
  through a stack webhook (`DEPLOY_WEBHOOK_DEV`, `DEPLOY_WEBHOOK_PROD`); the
  run waits until `/api/health` reports the new build. Without the secrets the
  step is skipped.

## 1.0.0-alpha.1

First alpha on the way to 1.0: reviews, calendars, reminders, export and
import, more imports and an installable web app. Not feature complete yet
(see `ROADMAP.md`); expect changes before 1.0.0. This is a
pre-release; `:latest` points to it as well.

- MCP: reviews with Claude. New tools `get_review`, `start_review`,
  `mark_reviewed`, `complete_review_step` and `complete_review`, with the same
  steps, signals and progress as the app; project and area output includes
  `reviewedAt` and signals. The skill explains how Claude guides a review.

- Reviews in the web app: a "Review" item in the sidebar (with a dot when the
  weekly or monthly review is ready), a page with the daily, weekly and
  monthly review, one screen per step with a progress bar, project and area
  cards with signals and "Reviewed" (shortcut R), and a bar on Today when the
  weekly or monthly review is ready.
- Times and reminders: a task with a date can get a time of day and a
  reminder (by default at that time, or on its own, also on an earlier day).
  The time shows in the row, in Today and in Upcoming; both go along to the
  next occurrence of a repeating task. Reminders arrive as notifications via
  web push: turn them on per device in Settings → General (needs HTTPS or
  localhost). The server sends them at the right moment in `DINGEN_TIMEZONE`.
  MCP: `create_task` and `update_task` take `time` and `reminder`.
- Export and import: Settings → Data downloads everything as one JSON file and
  reads such a file back (merging by id, newest change per field wins; importing
  the same file twice changes nothing). Tokens and sessions are never included.
  API: `GET /api/export` and `POST /api/import`.
- Reviews, groundwork (no screens yet): projects and areas get `reviewedAt`,
  a new synced entity `review` (daily, weekly, monthly) keeps progress, and
  `@dingen/core` knows when a review is due, its steps, what each step shows
  and the signals on a project or area (no next action, deadline soon, long
  quiet, not reviewed lately).
- Imports: `dingen-import todoist` (CSV export of a project, or the unzipped
  backup folder) and `dingen-import csv` (generic CSV with columns title, notes,
  project, area, tags, when, deadline, done). Both do a dry run by default,
  write with `--apply` and do not create duplicates when run again.
- Dingen is installable as an app (PWA) with its own icon, and the app itself now
  starts offline; a new version is downloaded in the background and a small bar
  offers "Reload" when it is ready. The API is never cached.
- Better on phones: the bottom bars stay clear of the iPhone home indicator and
  notch, and inputs no longer make iOS zoom in.
- The server serves `sw.js`, the manifest and `index.html` with `no-cache` and
  hashed assets as immutable.
- Calendars (read-only): add ICS feeds (`https://` or `webcal://`) under
  Settings → Calendars, give them a name and colour. Appointments show in a
  compact block at the top of Today and per day in Upcoming (the next 14 days).
  The server fetches the feeds every 15 minutes, handles repeating
  appointments, exceptions and time zones (`DINGEN_TIMEZONE`), and never sends
  a feed URL back to the browser. The web app keeps the last appointments for
  offline use.

- Claude Code plugin: `/plugin install dingen --marketplace KleijnICT/dingen-app`
  connects the MCP server and adds a skill for Dingen's workflow.
- Areas get an outline icon and a colour, chosen on the area page (also right
  after creating one) and shown in the sidebar; `create_area` in the MCP accepts both.
- Dragging areas, projects, tasks and checklist items works again when two of
  them share an order (for example after an import); the row is renumbered.
- Area titles use the full width of the page instead of being cut off.
- Every push to `main` is now a release; the version comes from `package.json`.
- The sidebar shows the version and build (commit) under the sync status;
  `/api/health` reports both.
- Development builds: `ghcr.io/kleijnict/dingen:develop` follows the `develop` branch.
- New bottom bar under every list: new task, new heading (projects) or new
  project (areas), When, Move and Search. New tasks appear as an empty row that
  opens straight away; an empty one disappears when closed. The input line at
  the top of a list is gone.
- Tasks can be selected: click selects, double click or Enter opens, arrow keys
  move the selection. When and Move in the bottom bar act on the selection.
- Search (button or `/`) finds areas, projects and open tasks and jumps to them.
- Projects, areas and headings get a `⋮` menu for their actions. A project's
  When, Deadline, Tags and area are set from that menu; under the title only
  what is set is shown.
- Task rows no longer have a delete cross: select a task and press Backspace
  or Delete, or use Delete in the open task.
- Settings open in a window with tabs (General, Account, Connections, About)
  from the button at the bottom of the sidebar; `/account` opens it too.
- The sidebar ends with "New List" (project or area) and the settings button.
- New icons: a sun for Today and a shrugging person for Someday.

## 0.1.0 (first test release)

- Lists: Inbox, Today with This Evening, Upcoming, Anytime,
  Someday and Logbook.
- Areas, projects, headings and nested tags, with drag and drop.
- When dates and deadlines; repeating tasks on a schedule or after completion.
- Checklists and notes per task.
- Offline-first web app with a local replica and sync.
- Accounts with API tokens; registration closed after the first user unless
  `DINGEN_REGISTRATION=open`.
- MCP server over Streamable HTTP (`/mcp`) and stdio.
- TickTick import from a backup CSV.
- Resizable sidebar with collapsible areas.
- Interface in English and Dutch.
- Docker image for linux/amd64 and linux/arm64 on GitHub Container Registry (`ghcr.io/kleijnict/dingen`).
