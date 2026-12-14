# Dingen

A task manager for a GTD-style way of working: Inbox, Today, Upcoming,
Anytime, Someday and Logbook, with areas, projects, headings, tags, deadlines,
repeating tasks and checklists. Open source, web-based and self-hosted with
Docker. Claude (or any MCP client) can read and manage your tasks through the
built-in MCP server.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/screenshots/today-dark.webp">
  <img src=".github/screenshots/today-light.webp" alt="Today in Dingen: the tasks for the day, with the sidebar of lists, areas and projects" width="1100">
</picture>

> **Status: release candidate (1.0.0-rc.2).** Dingen is used daily by its
> author and is feature complete for self-hosting. The sync protocol stays
> compatible until 2.0 (see [Compatibility](#compatibility)), and the MCP
> tools are in the shape they are meant to keep in 1.x. Back up your data
> volume and please
> [report what you run into](https://github.com/KleijnICT/dingen-app/issues).

## Features

- **Structure:** Inbox, Today (the day's calendar events, the tasks of the
  day and This Evening),
  Upcoming, Anytime, Someday, Logbook; areas, projects, headings and nested
  tags.
- **Logbook as activity:** everything that was added, completed, changed or
  deleted, by you or by an agent, newest first and per day; filter on kind,
  who and period. "Completed" keeps the list of completed items.
- **Dates:** a "when" date for planning and a separate deadline; This Evening
  for the evening, and an estimated duration.
- **Reminders:** a notification at an exact time, on the task's date or an
  earlier day, on every device where you turn them on (web push).
- **Repeating tasks:** on a schedule or after completion, with weekdays, end
  dates and deadlines.
- **Checklists and notes** on every task.
- **A soft sound** when you check something off (per device; Settings →
  General).
- **Review:** every project and area has a review frequency; the Review page
  lists what is due.
- **Offline-first web app:** installable (PWA); every browser keeps a local
  replica and syncs when it is back online.
- **Multi-user accounts** with optional two-step verification (an
  authenticator app, with recovery codes) and password resets by mail or by
  a link from the administrator, and **agents** as members: each with its own
  token, scope and level, assignable tasks, and their changes on record.
- **Administration in the app:** users, registration, backups and restores,
  mail.
- **Backups** every night and before every update; **export and import** of
  all your data as one JSON file, also to move between servers.
- **MCP server** built in (`/mcp`, Streamable HTTP) and as a stdio command.
- **Imports** from TickTick (backup CSV), Todoist (CSV export) and a generic CSV.
- **Calendars (read-only):** subscribe to ICS feeds; appointments appear in
  Today and Upcoming. The server fetches them, so feed URLs stay private.
- **Home Assistant app** (add-on), with Dingen in the sidebar.
- Interface in English and Dutch.

## Quick start

With Docker Compose, save this as `compose.yml`:

```yaml
services:
  dingen:
    image: ghcr.io/kleijnict/dingen:latest
    ports:
      - "8080:8080"
    environment:
      DINGEN_TIMEZONE: Europe/Amsterdam
    volumes:
      - dingen-data:/data
    restart: unless-stopped

volumes:
  dingen-data:
```

```sh
docker compose up -d
```

Or with plain Docker:

```sh
docker run -d --name dingen -p 8080:8080 -v dingen-data:/data ghcr.io/kleijnict/dingen:latest
```

Open http://localhost:8080. **The first visitor creates the first account**
and becomes the administrator; after that, registration is closed (change that
in **Settings → Administration**). Create your
account right after starting the container, before exposing it to anyone else.

The image is built for `linux/amd64` and `linux/arm64`.

## Configuration

| Variable              | Default            | Meaning                                                                                                                                                              |
| --------------------- | ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PORT`                | `8080`             | Port the server listens on inside the container.                                                                                                                     |
| `DATA_DIR`            | `/data`            | Directory for the SQLite database (`dingen.db`).                                                                                                                     |
| `DINGEN_REGISTRATION` | `closed`           | Starting value for who may register: `closed`, `invite` or `open`.                                                                                                   |
| `DINGEN_TIMEZONE`     | `Europe/Amsterdam` | Time zone for "today" in the MCP, calendar appointments, reminders and the nightly backup.                                                                           |
| `DINGEN_BACKUPS`      | on                 | `off` turns the nightly backups off (backups before an update stay).                                                                                                 |
| `DINGEN_PUBLIC_URL`   | (none)             | The address people open Dingen on, e.g. `https://dingen.example.com`; needed for "Forgot password?" (links in mail) and for connecting Claude by signing in (OAuth). |
| `LOG_LEVEL`           | `info`             | `debug`, `info`, `warning` or `error` (in Home Assistant: the app's `log_level` option).                                                                             |

### Mail (SMTP)

With mail set up, the sign-in screen offers **Forgot password?**: it mails a
link that works once, for one hour. The answer is the same whether or not an
address has an account. Without mail that link is hidden; an administrator can
then make a one-time reset link (valid for 24 hours) for a user and pass it on.
Using a reset link signs that account out everywhere; agents' tokens keep
working. Mail settings live only in the environment, never in the database,
and the password is never logged.

| Variable        | Default                     | Meaning                                                        |
| --------------- | --------------------------- | -------------------------------------------------------------- |
| `SMTP_HOST`     | (none: mail off)            | The mail server. Mail is on when this and `SMTP_FROM` are set. |
| `SMTP_PORT`     | `587`, or `465` with secure | Its port.                                                      |
| `SMTP_SECURE`   | on for port 465, else off   | TLS from the start (port 465). Off: STARTTLS when offered.     |
| `SMTP_USER`     | (none)                      | User name, if the server wants one.                            |
| `SMTP_PASSWORD` | (none)                      | Its password.                                                  |
| `SMTP_FROM`     | (none: mail off)            | The sender, e.g. `Dingen <dingen@example.com>`.                |

Set `DINGEN_PUBLIC_URL` as well: "Forgot password?" only appears when both
mail and the public address are set, so a link in a mail always points to your
real address and never to whatever address a request came in on. In the Home Assistant app
the same settings are the options `smtp_host`, `smtp_port`, `smtp_secure`,
`smtp_user`, `smtp_password`, `smtp_from` and `public_url`.

### Two-step verification

Anyone can turn on two-step verification in **Settings → Account**: scan the
QR code with an authenticator app (or type the key), confirm with a code, and
keep the ten recovery codes that are shown once; each works one time. Signing
in then asks for the 6-digit code after the password. Turning it off takes the
password or a code. An administrator can turn it off for a user who lost
their phone (Settings → Administration). Agents' API tokens and the MCP
endpoint do not use it.

### Administration

Administrators (the first account, and whoever they make one) manage the
server in **Settings → Administration**:

- **Users**: every account with when it joined and was last active. Make
  someone an administrator, or block an account: it is signed out everywhere,
  cannot sign in, and its API and agent tokens (also the MCP) stop working
  until it is unblocked; its data stays. A blocked account can be **deleted
  permanently** with all its own data (its spaces, tasks, agents, calendars),
  after typing its email address; a backup is made first. You cannot block,
  delete or unadmin yourself, and the last administrator stays one. A blocked
  account cannot finish a two-step sign-in or use a reset link either. Per
  user you can also make a one-time reset link, and turn off two-step
  verification (shown as "Two-step verification on").
- **Registration**: who may create an account: nobody (`closed`, the default),
  people with an invitation (`invite`) or anyone (`open`). The choice is stored
  in the database; `DINGEN_REGISTRATION` (or the Home Assistant option) is
  only the starting value of a new installation, and an existing one keeps
  its value from before the update. With invitations, create a link, copy it
  and send it to the person you mean. A link works once and expires after 14
  days; open links can be withdrawn. The very first account never needs an
  invitation. With an address under "Email invitation requests to", the
  sign-in screen offers **Request an invitation**: the visitor's email
  address, name and message are mailed to that address (a reply goes to
  them) and are not kept on the server. This needs mail (see
  [Mail](#mail-smtp)); leave the address empty to turn it off.
- **Backups**: the backups in `/data/backups` with date, kind and size;
  make one now, download one, or restore one (see [Restoring](#restoring)).
- **Email**: whether mail is set up and from which address, and a test mail
  to yourself.

All of this is under `/api/admin`, for administrators in a browser session
(or Home Assistant) only; agent and API tokens get `403 session_required`.

### Reminders (web push)

Reminders arrive as notifications through web push. Turn them on per device in
**Settings → General**. Browsers only allow this in a secure context: over
HTTPS (see below) or on `http://localhost`. Over plain HTTP on another address
the rest of Dingen works as usual, but reminders cannot be turned on. On an
iPhone or iPad, add Dingen to the home screen first (Share → Add to Home
Screen) and turn reminders on from there.

The server creates its push keys (VAPID) on first start and keeps them in the
database, so they survive updates and are part of your backup. Optional:

| Variable                   | Meaning                                                                   |
| -------------------------- | ------------------------------------------------------------------------- |
| `DINGEN_VAPID_SUBJECT`     | Contact for push services, `mailto:you@example.com` or an `https://` URL. |
| `DINGEN_VAPID_PUBLIC_KEY`  | Use your own key pair instead of the generated one (set both or neither). |
| `DINGEN_VAPID_PRIVATE_KEY` | Private key belonging to `DINGEN_VAPID_PUBLIC_KEY`.                       |

Changing the keys stops reminders on devices that were already subscribed;
turn them off and on again there.

### HTTPS and reverse proxies

Dingen speaks plain HTTP. For anything beyond your own machine, put it behind a
reverse proxy that terminates TLS (Caddy, Traefik, nginx) and forwards
`X-Forwarded-Proto: https`; session cookies are then marked `Secure`.

Example with Caddy:

```
dingen.example.com {
  reverse_proxy localhost:8080
}
```

The proxy must also set `X-Forwarded-For` to the visitor's address: the
limits on signing in, "Forgot password?" and invitation requests count per
client address, and Dingen takes the first value of that header. Without it
every visitor counts as the same address, so all visitors share one count
and reach the limits together. Caddy and Traefik set it by default. With nginx, set it to the visitor's address
instead of adding to what the visitor sent, so nobody can pick their own:

```
proxy_set_header X-Forwarded-For   $remote_addr;
proxy_set_header X-Forwarded-Proto $scheme;
```

For connecting Claude by signing in (OAuth), the proxy must pass
`/.well-known/*`, `/oauth/*`, `/connect` and `/mcp` to Dingen unchanged, on
the root of the host: Dingen under a path such as `example.com/dingen/`
gets no OAuth. Set `DINGEN_PUBLIC_URL` to the address of the proxy.

### Home Assistant

Dingen also runs as a Home Assistant app (add-on), on Home Assistant OS or
Supervised: add the repository
[KleijnICT/dingen-app-ha-addon](https://github.com/KleijnICT/dingen-app-ha-addon)
and install Dingen. It opens in the Home Assistant sidebar and signs you in
with your Home Assistant user; every Home Assistant user gets their own lists.
Port 8080 can be given a host port for the installed web app, reminders and
MCP. The app uses this same image: when it finds `/data/options.json` (or
`DINGEN_HA=1`) it also listens on port 8099 (`DINGEN_INGRESS_PORT`) for Home Assistant
ingress and only accepts the Supervisor there (`DINGEN_INGRESS_TRUSTED`,
default `172.30.32.2`). Each release shows up as an update in Home Assistant.
Connecting claude.ai by signing in does not work through Home Assistant
ingress: give port 8080 a host port, put your own reverse proxy with HTTPS in
front of it and set the app's `public_url` option (see
[HTTPS and reverse proxies](#https-and-reverse-proxies)).

### Development builds

Every push to the `develop` branch publishes `ghcr.io/kleijnict/dingen:develop`
(and `sha-<commit>`). Use it to try changes before they are released; it can
break. Every release has its version tag (`1.0.1`, `1.1.0-rc.1`). `latest`
and `<major>.<minor>` (for example `1.0`) are the newest final release; `rc`
is the newest release candidate or final release, whichever came last.

## Updating

```sh
docker compose pull
docker compose up -d
```

Database migrations run automatically at start-up. When an update brings new
migrations (or a one-time data conversion), Dingen first makes a `pre-update`
backup in `/data/backups` (see [Backups](#backups)). If that backup fails,
Dingen does not migrate and stops with a message in the log.

If a migration fails, Dingen puts that backup back itself (it is not serving
yet, so nobody saw the half-done state), logs which step failed and which file
it restored, and stops with a non-zero exit code:

```
Database migration 0008 → 0009 (0009_example) failed: …
The database was restored to /data/backups/dingen-pre-update-2026-11-13T080000Z-0008.db; it is as it was before this update. Start the previous version of Dingen and report the problem.
```

Go back to the previous image tag (for example `ghcr.io/kleijnict/dingen:1.0.0-beta.5`
instead of `rc`) and start again; your data is as it was before the update.

## Backups

All data lives in one SQLite file, `/data/dingen.db`, on the `dingen-data`
volume. Dingen backs it up by itself to `/data/backups`, so a backup of the
volume (Duplicati, restic, the Home Assistant backup) takes the backups along:

- **Every night** from 03:00 in `DINGEN_TIMEZONE` (or at the first chance after
  that when the server was off), a `daily` backup. Kept: the 7 newest, plus the
  newest of each of the last 4 weeks and of the last 3 months. Set
  `DINGEN_BACKUPS=off` to turn these off, for example when you already back up
  `/data` elsewhere.
- **Before an update** that migrates the database, a `pre-update` backup (the
  10 newest are kept). Always, also with `DINGEN_BACKUPS=off`.
- **Before a restore**, a `pre-restore` backup of what was there (10 kept).
- **Before deleting an account** in Administration, a `pre-delete` backup (10 kept).
- **By hand** with `dingen backup` or **Back up now** in Settings →
  Administration: `manual`, never removed automatically.

Every backup is one complete SQLite file, made with SQLite's backup API, so it
is consistent while Dingen runs. The name tells the kind, the moment (UTC) and
the schema version: `dingen-daily-2026-11-13T020000Z-0008.db`.

### The `dingen` command

The image has a `dingen` command for backups (outside Docker:
`node apps/server/dist/cli.js`, with the same `DATA_DIR`):

```sh
docker compose exec dingen dingen backup      # a backup now (also while running)
docker compose exec dingen dingen backups     # list: file, kind, date, schema, size
docker compose cp dingen:/data/backups/<file> ./   # copy one out
```

### Restoring

In the app: **Settings → Administration → Backups**, the restore button next
to a backup, then type `restore` (in Dutch: `terugzetten`). Dingen first makes
a `pre-restore` backup, then puts the chosen one in place and starts its
database and services again inside the running process, so this works the
same in Docker and in Home Assistant (where the command line is awkward). The
page reloads when the server is back; you stay signed in if your account is in
the backup. If the restore fails, the `pre-restore` backup goes back.

From the command line, `dingen restore <file>` puts a backup back. It only runs with the server
stopped (it checks the lock the server holds on `/data/dingen.lock`, which
works across containers), first saves the current database as a `pre-restore`
backup, and checks that the file is a Dingen database from this version or
older. An older backup is migrated at the next start. With Docker Compose:

```sh
docker compose stop dingen
docker compose run --rm dingen dingen restore dingen-daily-2026-11-13T020000Z-0008.db
docker compose start dingen
```

`<file>` is a name from `dingen backups` or a path inside the container (copy
a file in with `docker compose cp`). Devices that synced after the backup was
made notice that the server went back in time and load a fresh copy; changes
they had not sent yet are kept and sent again.

You can also export from the app: **Settings → Data → Export all data** downloads
one JSON file with your areas, projects, tasks, tags and checklists (no tokens or
sessions). **Import** reads such a file into any Dingen account, also on another
server, which is the way to move from one Dingen server to another. Items are matched
by id and merged, the most recent change per field wins, so importing the same
file twice changes nothing. The same is available over the API:
`GET /api/export` and `POST /api/import?mode=merge|reject` (`reject` refuses when
the account already has data).

The file (format version 3) holds the spaces you own, your personal space and
shared spaces you made, not spaces you are only a member of:
`{ format: "dingen-export", version: 3, appVersion, exportedAt, spaces: [{ id, kind }],
entities: { <type>: [{ id, spaceId, data, fieldTs }] } }`. On import an item that
is already on the server keeps its space; when it is in a space where you may
not edit (or cannot see), it is skipped. A new item goes back to its space when
you may edit there; on another server your personal space takes the place of
the exported one, and an exported shared space becomes a new shared space with
the same id, owned by you, so importing again finds it. Otherwise an item goes
to the space of its project, area, heading or task when you may edit there,
else to your personal space; files of version 1 (no spaces) are placed that
way too. Tasks in files of version 1 and 2 have `evening` and `time` instead of
a daypart; they are converted as on the update to dayparts (`evening` or a time from
18:00 becomes the evening daypart, and a time a reminder at that time when
the task had none). A `morning` or `afternoon` daypart in a file (written
before 1.0.0-beta.5) is kept as it is but reads as no daypart, as everywhere
in Dingen. Tags with the same name in one space become one tag. The answer is
`{ mode, counts: { <type>: { created, updated, unchanged, skipped } }, total, seq }`.

## Connecting Claude (MCP)

**claude.ai and the Claude apps** (desktop, mobile): add a custom connector
with the address `https://dingen.example.com/mcp`. Claude sends you to
Dingen, where you sign in and choose what it may reach (Everything at Edit
to start with; see [Agents](#agents)), then Allow. No token to copy. This
needs `DINGEN_PUBLIC_URL` set to an `https` address, and for claude.ai the
server must be reachable from the internet (port 443); Claude Code signs in
the same way and also reaches a server on your own network, still over
`https`. Each
connection becomes an agent in **Settings** → **Agents**, marked "connected
by signing in", where you change its access or disconnect it. The details
are in [spec/mcp-oauth.md](spec/mcp-oauth.md).

**With a token**: sign in, open **Settings** (bottom left) → **Agents** and create an agent: a
name, an icon and a colour, and what it may reach (see [Agents](#agents)). Dingen
shows its token once (it starts with `dgn_`); that token is what you give Claude.

**Claude Code plugin** (recommended): connects the MCP server and adds a skill
that teaches Claude how Dingen works (capture to the Inbox, when-dates
versus deadlines, repeating on a schedule or after completion).

```
/plugin install dingen --marketplace KleijnICT/dingen-app
```

Claude Code asks for your Dingen URL (for example `https://dingen.example.com`)
and the agent's token when you enable the plugin; the token is kept in Claude
Code's secure credential store. On older Claude Code versions, run
`/plugin marketplace add KleijnICT/dingen-app` and then
`/plugin install dingen@dingen`.

**Over HTTP**, for Claude Code without the plugin:

```sh
claude mcp add --transport http dingen https://dingen.example.com/mcp \
  --header "Authorization: Bearer dgn_..."
```

**Over stdio**, for clients that start a local command (such as Claude
Desktop), using the same image:

```json
{
  "mcpServers": {
    "dingen": {
      "command": "docker",
      "args": [
        "run",
        "--rm",
        "-i",
        "-e",
        "DINGEN_URL=https://dingen.example.com",
        "-e",
        "DINGEN_TOKEN=dgn_...",
        "-e",
        "DINGEN_TIMEZONE=Europe/Amsterdam",
        "ghcr.io/kleijnict/dingen:latest",
        "node",
        "packages/mcp/dist/stdio.js"
      ]
    }
  }
}
```

The MCP server offers these tools:

- **Reading:** `overview` (areas, projects, tags, members and counts; call it
  first), `list_tasks`, `get_task`, `search` and `get_activity`.
- **Tasks:** `create_task`, `update_task`, `complete_task`, `reopen_task`,
  `cancel_task`, `delete_task` and `convert_task_to_project`.
- **Structure:** `create_project`, `update_project`, `complete_project`,
  `reopen_project`, `delete_project`, `create_area`, `update_area`, `delete_area`,
  `create_heading`, `update_heading`, `delete_heading`, `create_tag`,
  `update_tag` and `delete_tag`. Deleting a project or area takes
  everything in it along and needs Manage on it. Deleting a heading keeps its
  tasks in the project, without a heading; renaming or deleting one needs
  Manage on its project. Deleting a tag only takes it off tasks and projects,
  and moves the tags under it to the top level; renaming or deleting a tag
  needs Manage on Everything, because a tag is in every list.
- **Review:** `review_queue` and `mark_reviewed` (see below).

Projects, areas, headings and tags can be named by id or exact title; tasks
by id. A heading title that is used more than once is refused with the
projects it is in; pass `project` or the id. Every tool says whether it only reads (`readOnlyHint`) or can delete
(`destructiveHint`), so a client can ask before it acts. Parameters are
camelCase; `assigned_to` and `max_duration` of `list_tasks` still work in 1.x
as `assignedTo` and `maxDuration`, and `complete_project` with `reopen: true`
as `reopen_project`.

`get_activity` reads the Logbook: what was added, completed, reopened,
changed or deleted, by whom and when, newest first. It filters on `kinds`,
`who` (`owner`, `me`, an agent's name or a member id) and a period (`since`,
`until`: `today`, `yesterday`, a date or a date-time), and pages with
`before`. An agent only sees activity on what it can read. The same data is
`GET /api/activity?kinds=…&actor=…&since=…&until=…&before=…&limit=…`, which
returns `{ items, nextBefore }`; changes to the same item by the same member
within five minutes are one line, and notes only say that they changed.

Every project and area has a review frequency (`reviewEvery`: every N days,
weeks, months or years; every week when not set). `review_queue` lists the
projects and areas that are due, the same list as the app's Review page, and
`mark_reviewed` marks one reviewed, so it comes back one frequency later.
`update_project` and the area tools set the frequency.

Over stdio the MCP server is a client of the sync API, so its agent needs the
scope Everything, and `DINGEN_TIMEZONE` sets "today" (inside a container the
default would be UTC). Over `/mcp` it runs in the server itself and works with
any scope. Agent tokens only work for the API and MCP; the `/mcp` endpoint
never accepts a browser session.

### Agents

An agent is a member of your Dingen, like a person would be: it has a name, an
icon and a colour, it can be assigned tasks, and the Logbook shows what it
did. Every agent has one token and its own access, made of scopes with a level
each:

| Scope      | Reaches                                                              |
| ---------- | -------------------------------------------------------------------- |
| Everything | All your areas, projects and tasks (never more than you)             |
| Inbox      | Tasks without project and area (also loose tasks in Today, Upcoming) |
| An area    | The area, its projects and their tasks                               |
| A project  | That project, its headings and tasks                                 |

| Level  | May                                                                      |
| ------ | ------------------------------------------------------------------------ |
| Read   | See what is in its scope                                                 |
| Edit   | Also create, change, complete and move tasks and checklist items         |
| Manage | Also create, change and delete projects, headings and areas in its scope |

The highest level over all scopes that reach something counts. An agent
never sees what is outside its scope: no tasks, and no titles of areas or
projects (tag names are always visible). Moving something to a place outside
the scope is refused. Only you create agents and change their access; an
agent with Manage cannot.

A connection made by signing in has no token to renew: **Disconnect** ends
it and the app has to ask again.

**Rotate** gives an agent a new token and stops the old one; **Revoke** stops
the agent for good, while its past changes stay attributed to it. Tokens from
before agents existed became agents with the same name, scope Everything and
level Manage, so existing connections keep working.

Agents with a narrower scope than Everything use the MCP over `/mcp`; the
sync API (`/api/sync`), export, import, calendars, reminders (`/api/push`) and
invitations need the scope Everything and answer `403 agent_scope` otherwise.
The API: `GET /api/members`, `GET`/`POST /api/agents`, `PATCH`/`DELETE /api/agents/:id`,
`POST /api/agents/:id/token` (new token) and
`GET /api/access?type=area|project&id=…` (who reaches it, at which level).
Managing agents needs a browser session.

## Importing

All importers work the same way: `dingen-import <source> <file>` prints a dry
run, `--apply` writes it to a running Dingen server, and running it again does
not create duplicates. The examples below run inside the container; copy the
file in first with `docker compose cp`. Use an API token (`--token` or
`DINGEN_TOKEN`) of an agent with scope Everything and level Manage, and `--url`.

### TickTick

Generate a backup in TickTick (in the web app: Settings, Account, Backup &
Restore), then:

```sh
docker compose cp ticktick-backup.csv dingen:/tmp/ticktick.csv
docker compose exec -e DINGEN_TOKEN=dgn_... dingen \
  node packages/mcp/dist/import/cli.js ticktick /tmp/ticktick.csv \
  --url http://localhost:8080
```

Folders become areas, lists become projects, subtasks become checklist items,
the TickTick inbox becomes the Inbox and a list named Someday goes to Someday.
A start or due date becomes the when-date; a due date with the highest
priority becomes a deadline. Completed and canceled tasks go to the Logbook.
Times of day and reminders are not imported. The backup does not say which
lists are closed; skip them with `--closed "List A,List B"`.

### Todoist

Todoist no longer offers a JSON backup. Use either the backup (Settings,
Backups: a zip with one CSV per project; unzip it) or "Export as CSV" from a
single project's menu, then point the importer at the file or the folder:

```sh
node packages/mcp/dist/import/cli.js todoist ~/Downloads/todoist-backup/ \
  [--area "Name"] --url http://localhost:8080
```

Each file becomes a project (`Inbox.csv` becomes the Inbox), sections become
headings, subtasks become checklist items, comments are added to the notes of
the task above them, and "every ..." dates become repeating tasks. `--area`
puts all imported projects in one area. Priorities, completed tasks, times of
day and reminders are not imported. The export has no task ids, so a task you
rename in Todoist counts as a new one on the next run.

### Generic CSV

For anything else, make a spreadsheet with these English column names (only
`title` is required) and export it as CSV (comma or semicolon separated):

| Column     | Meaning                                                                                                                           |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `title`    | Task title                                                                                                                        |
| `notes`    | Notes                                                                                                                             |
| `project`  | Project name (created if needed)                                                                                                  |
| `area`     | Area name (created if needed); a project is placed in it                                                                          |
| `tags`     | Tag names separated by commas or semicolons                                                                                       |
| `when`     | `YYYY-MM-DD`, `today`, `tomorrow`, `someday`, `anytime` or `inbox`; empty means Inbox, or Anytime when there is a project or area |
| `deadline` | `YYYY-MM-DD`                                                                                                                      |
| `done`     | `yes`, `y`, `true`, `1`, `x` or `done` for a completed task                                                                       |

```sh
node packages/mcp/dist/import/cli.js csv tasks.csv --url http://localhost:8080
```

An example file is in [examples/import-example.csv](examples/import-example.csv).

## Known limitations

- Browsers: Dingen is used daily in Chromium-based browsers (Brave, Chrome)
  on desktop and Android, and the automated browser checks run in Chromium.
  Other current browsers should work. Safari on a Mac, an iPhone or an iPad
  has not been tried by hand yet; on an iPhone or iPad add Dingen to the
  home screen first for reminders (see [Reminders](#reminders-web-push)).
- Native apps for [Linux](https://github.com/KleijnICT/dingen-app-linux) and
  [Android](https://github.com/KleijnICT/dingen-app-android) are release
  candidates as well; the Apple apps and others are in development (see the
  [roadmap](ROADMAP.md)). Everywhere else Dingen is the web app (installable
  as a PWA).
- No sharing of areas and projects with other people yet; that comes after
  1.0.
- Calendars are read-only ICS feeds; no CalDAV.
- Calendar appointments are shown in the server's time zone
  (`DINGEN_TIMEZONE`), on every device: a phone or laptop in another time
  zone shows the same clock times as the server. This stays so in 1.0.
- Connecting Claude by signing in (OAuth) needs Dingen on its own `https`
  address: not under a path prefix and not through Home Assistant ingress.

## Development

Requirements: Node 24 or newer and pnpm (see `packageManager` in
`package.json`).

```sh
pnpm install
pnpm dev        # server on :8080, web on :5173 with a proxy to the API
pnpm check      # lint, build, typecheck and tests
```

Build and run the image from source with `docker compose -f compose.dev.yml up --build`.

### Demo mode

`DINGEN_DEMO=1` is meant for development servers and screenshots only. **On
every start it wipes the whole database**: all accounts, sessions, API tokens,
invitations, calendars and tasks. It then writes a fixed set of demo data with
dates relative to today, so every list is filled: Sam Rivera (a freelance web
designer, the administrator), Morgan Rivera (a teacher) and an empty account.
Sam also follows two calendars, each linked to an area; the server writes
their appointments itself, relative to today, without fetching anything.
The sign-in screen shows a button per demo account that signs in without a
password. Never set it on a server with data you want to keep.

```sh
DINGEN_DEMO=1 DATA_DIR=/tmp/dingen-demo pnpm --filter @dingen/server dev
```

The repository is a pnpm monorepo:

- `packages/core`: data model, sync protocol, dates and repeat rules
- `packages/mcp`: MCP server and import tools
- `apps/server`: Hono server with SQLite (Drizzle)
- `apps/web`: React web app with a local replica (Dexie)

See [ROADMAP.md](ROADMAP.md), [CONTRIBUTING.md](CONTRIBUTING.md) and
[CHANGELOG.md](CHANGELOG.md).

### Sync API

Clients keep a local replica and sync it with three calls under `/api/sync`
(a session or a token with the scope Everything). Every piece of data lives in
a space: for now each account has one, its personal space. The server numbers
every change with one rising `seq`; a client keeps a cursor per space, the
highest `seq` it has seen there. `GET /api/health` reports the protocol as
`syncProtocol` (now `4`) next to the server `version`. A client names the
protocol it speaks with the header `x-dingen-protocol: 4` on every sync
request. A request that names an older protocol, or none, gets
`426 { error: "client_outdated", protocol, minProtocol, message }`: the web
app then reloads to get the new version, the MCP client tells you to update.
The shapes are defined in `packages/core/src/protocol.ts` and pinned by a
contract test (see [Compatibility](#compatibility)).

- `GET /api/sync/pull?cursor=<URL-encoded JSON {"<spaceId>": seq}>` answers
  `{ protocol, spaces, removed, cursor, hasMore }`. Each entry in `spaces` is
  a space of the user (`id`, `kind`, `level`) with its new `seq`, its
  `changes` after the cursor (oldest first) and `hasMore`. A space missing from
  the cursor (the first pull sends `{}`, or a space shared with you later)
  comes with `entities`, all its live entities, instead of changes: replace
  what you had for it. `removed` lists spaces from your cursor you are no
  longer a member of: drop their data. `cursor` is the full new cursor; pull
  again while `hasMore` (at most 500 changes per answer).
- `POST /api/sync/push` with `{ changes, cursor? }` (at most 1000 changes)
  answers `{ applied, duplicates, cursor?, placed? }`. With your cursor, the answer's
  `cursor` holds the spaces where nothing but this push happened since, moved
  past it; merge it (highest per space) to skip pulling your own changes back.
- `GET /api/sync/snapshot[?space=<id>]` answers `{ protocol, entities, spaces,
  cursor }`, every entity with its `spaceId`.

After a restore from a backup a client's cursor can lie beyond the server's
log. The server recognises that (a cursor above the highest `seq` of the
space, or in a range a restore recorded as lost) and answers that space in a
pull with `entities` and `resync: true`: replace the space, keeping changes
you have not sent yet. The same goes for a cursor older than the change log,
which keeps changes for a year.

Moving between spaces. A change may carry `spaceId` (it is not an entity
field and never shows up in `data`):

- On a new entity it names the space it goes into. Without it, a new entity
  goes into the space of its project, area, heading or task, else into your
  personal space. A container in another space than the one named is refused
  (400).
- On an existing area, project or task it moves it there, with the same id
  and its history. Its children move along: an area with its projects and
  loose tasks, a project with its headings and tasks, a task with its
  checklist items and repeat instances. References to containers that stay
  behind become null (a task moved on its own is a loose task there), and
  tags become the target space's tag with the same name (compared in lower
  case), made there when missing. A move needs edit in both spaces (else 403
  `space_access`); an agent also needs edit on everything (else 403
  `agent_scope`). Headings, checklist items and tags do not move on their own
  (400).
- The push answer adds `placed: [{ entityType, id, spaceId }]` for every
  entity it created or moved (children and new tags included). A space where
  a move happened is never in the answer's `cursor`: pull it.
- A pull reports a move per space: `arrived` lists entities that are now in
  that space and within your reach, as whole records (put them as they are,
  with that space); `left` lists `{ entityType, id }` that went out of your
  sight (drop them). Apply both after `changes`. Moving between two of your
  spaces is an arrival only.

A task has `daypart` (`evening` or null; only with a date; a `morning` or
`afternoon` from an older app reads as null and is never written) and `duration` (minutes, 1 to 1440, or null).

### Compatibility

- **Sync protocol.** From 1.0.0-beta.1 the sync protocol is 4, and it stays 4
  until 2.0: changes are additive only (new optional fields with a default,
  new entity types that older clients ignore). Nothing is renamed, removed or
  made stricter. A contract test pins the entity types, their fields and the
  pull, push and snapshot shapes in a checked-in snapshot
  (`apps/server/test/contract/`), so a change shows up in review. Older
  clients (protocol 3 and below: the web app and the stdio MCP server from
  1.0.0-alpha.9 and earlier) get `426 client_outdated` and must update; the
  web app does that by itself on its next reload. The MCP server over `/mcp`
  runs in Dingen itself and is always current.
- **MCP tools.** The tools were reviewed for 1.0 and are meant to stay as
  they are in 1.x; until 1.0.0 they change only if the release candidate
  shows a problem. The names they replaced (`assigned_to`, `max_duration`,
  `complete_project` with `reopen`) keep working in 1.x.
  The MCP server info reports the Dingen version with the protocol, for
  example `1.0.0-rc.2+protocol.4`.
- **Database.** Every release migrates databases from every earlier release,
  from 1.0.0-alpha.1 on, with a backup first (see [Updating](#updating)). CI
  migrates a test database of each alpha and each beta to the latest
  version and checks the data.
- **Export files.** Every earlier export format imports; parts that no longer
  exist (the step-by-step reviews of before 1.0.0-alpha.8) are left out.

## License

[GPL-3.0](LICENSE)
