# Dingen specification

Everything a client needs to work with a Dingen server, without reading the
TypeScript code. Written for native clients in other languages.

| File                                  | What it is                                                                                                                   |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| [protocol.md](protocol.md)            | The sync protocol (version 4): signing in, push, pull, snapshot, and the algorithm a client follows.                         |
| [entities.md](entities.md)            | Every entity type and field, with defaults and rules.                                                                        |
| [api.md](api.md)                      | The REST endpoints besides sync: calendars, account and settings, agents and activity, administration, export and import.    |
| [mcp-oauth.md](mcp-oauth.md)          | Connecting an app to the MCP server by signing in (OAuth 2.1).                                                               |
| [standalone.md](standalone.md)        | The native apps without a server: the local profile, back-ups in a file, linking to a server later, signing out with a copy. |
| [conformance/](conformance/README.md) | The test set: operations with their input and expected output, as JSON. A client must pass it.                               |

## Rules for a client

- Build against these files. Where they are silent or unclear, that is a gap
  in the specification: report it, do not guess from the web app.
- Data (areas, projects, headings, tasks, checklist items, tags) goes only
  through the sync protocol. Signing in, account, settings, calendars,
  agents, activity, administration, export and import use the endpoints in
  [protocol.md](protocol.md) §10–11 and [api.md](api.md), and no others.
- Logic that every client needs to agree on (views, review, Today, tags,
  search, durations, reminders, …) is fixed by the conformance set, not by
  the web app's code.
- The sync protocol only grows until 2.0: new optional fields with a default,
  new entity types. A client must ignore entity types it does not know and
  must keep fields it does not know.
- A client records which version of the test set it passes
  (`conformance/manifest.json`, `version`).

## Versions

Three numbers, each with its own meaning:

- **The product version**, `<major>.<minor>.<bugfix>`, from 1.0.0 on.
  `<major>.<minor>` is the feature set and is the same for the server and
  every client: a client carries 1.1 only when it has every function of
  1.1. The bugfix number is per product. A bugfix release changes nothing in
  these files except a correction. The rules are in
  [CONTRIBUTING.md](../CONTRIBUTING.md#versioning) of the main repository;
  the other repositories refer to them.
  Feature set 1.0 includes using the native apps without a server
  ([standalone.md](standalone.md)); the server and the web app carry 1.0
  without it, because they are the server.
- **The sync protocol version** (now 4), which only grows until 2.0, so
  products of different minors keep syncing with each other.
- **The version of the conformance set** (`conformance/manifest.json`,
  `version`), which goes up whenever a case is added or changed. The same
  file says which feature set it describes, as `featureSet` (`"1.0"`).

A new minor comes with the specification of what is new: the text here and
the cases in the conformance set are part of that minor, and a client moves
to it when it passes them.

### Checks for the app repositories

The main repository checks its own releases (CONTRIBUTING.md, "What CI
checks"). Every app and the shared core `dingen-core` should check the same
in its own CI, against its own last final release:

1. **Version.** `<major>.<minor>.<bugfix>` with an optional `-beta.N` or
   `-rc.N`, higher than every earlier release of that product. The core is
   tagged `core-v<version>`.
2. **Feature set.** The product's `<major>.<minor>` equals `featureSet` in
   the copy of `conformance/manifest.json` whose cases it passes. An app
   that does not pass every case of 1.1 yet keeps the 1.0 copy and stays on
   1.0.x.
3. **Bugfix releases.** The copy of the specification and the conformance
   set does not change between two releases with the same `<major>.<minor>`,
   except for commits marked `Spec-Correction:` in the main repository. A
   newer copy with another `featureSet` means a new minor.
4. **Changelog.** The section of a bugfix release has only `### Fixed`.

## How the files stay true

`conformance/*.json` is generated from `@dingen/core`
(`packages/core/src/conformance.test.ts`) and pinned in CI: a change in
behaviour fails the build until the files and the version are updated with
it. The shapes of the protocol are pinned the same way in
`apps/server/test/contract/sync-protocol.json`, which is the machine-readable
form (JSON Schema) of entities.md and of the requests and answers in
protocol.md.

The REST endpoints are pinned in `apps/server/test/contract/rest-api.json`:
for every endpoint of api.md (and the auth endpoints of protocol.md §10.5
that settings use) its route, who may call it, its request (from the
server's own validation), its answers and its errors, plus the limits
(lifetimes, rate limits, sizes). The test calls every endpoint on a server
and fails when an answer has a field more or less than its schema, an error
is not in the list, or an endpoint lets in someone its `auth` excludes. Every
listed answer and error is provoked at least once, except the few the test
names in `NOT_EXERCISED` (they need hours of waiting, 50 MB bodies or a
state no endpoint can make).

### Not pinned yet

What api.md describes but no test fails on when it changes:

- The text around the shapes: orders (calendars, agents, users, back-ups,
  invitations), the meaning of fields, which side effects an endpoint has
  (sessions ended by blocking or a reset, the back-up before deleting a
  user), the order in which checks run.
- How activity lines are made: folding, the kinds, which fields an
  `updated` line lists, and paging with the scan budget. The server's own
  tests (`apps/server/src/activity/activity.test.ts`) cover it, not the
  contract.
- How calendar events are expanded from ICS (repeats, exceptions, time
  zones, all-day and multi-day); only the event shape is pinned. Covered by
  `apps/server/src/calendar/ics.test.ts` and `calendars.test.ts`.
- The rules of import (where records land, merging, skipping), beyond the
  answer shape.
- The contents of `issues` (deliberately not a contract).
- `POST /api/auth/login`, `POST /api/auth/login/two-step`,
  `POST /api/auth/logout` and `GET /api/health` (protocol.md §10–11) are
  not in rest-api.json; `me`, `status`, `members` and `access` are.
