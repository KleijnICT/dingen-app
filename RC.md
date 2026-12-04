# Checks before 1.0.0

What is still unseen, unfixed or untrue in the server and the web app, on
`develop` on 2 December 2026, updated for 1.0.0-rc.1 on 4 December 2026 with
what Martien's hand round of 3 December saw. The apps keep their own list in their own
repository. Every item has one line that says how to check it by hand; tick
it off or turn it into an issue. This file goes away when 1.0.0 is out.

"Tests" below means the automated tests (`pnpm check`). "Headless" means a
Chromium without a window, driven by a script against a local demo server:
it shows that the code does the thing, not that it feels right under a
finger or works in Safari.

## 1. Never seen by hand or in a real browser

### Touch and phone width

Headless at 390 px wide with touch on: Today, Upcoming, the task page and
Settings have no sideways scroll, and a tap on a checkbox completes the task.
Nothing else was tried with a finger.

| #   | What                                                    | Check by hand                                                                                                                                                                                                                                           |
| --- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1.1 | Dragging a task between the day list and This Evening   | On a phone, in Today: hold a task, drag it under "This Evening" and back; the section appears while you drag.                                                                                                                                           |
| 1.2 | Reordering by touch in every list                       | On a phone: hold and drag a task in Today, Anytime and a project; scrolling the list must still work without a drag.                                                                                                                                    |
| 1.3 | Selecting with a long press and the toolbar on a phone  | Hold a row until it is selected, tap two more, use When, Move, Tags and Delete from the bar at the bottom.                                                                                                                                              |
| 1.4 | The drawer (sidebar on a phone)                         | Partly seen (3 Dec, Martien, Brave on his phone): the drawer, its sync footer and New List fit. The swipes are not reported. Open it with the button and with a swipe from the left edge, pick a list, see it close; close it with a swipe to the left. |
| 1.5 | The task page on a phone with the keyboard up           | Open a task, type a title and notes, add a checklist item; the field you type in stays above the keyboard.                                                                                                                                              |
| 1.6 | "By project" and focus mode in Today at phone width     | Switch Today to "By project" and to focus mode on a phone; both were only looked at on a wide screen.                                                                                                                                                   |
| 1.7 | Sign-in, "Forgot password?" and "Request an invitation" | Open the sign-in screen on a phone, go through each form; nothing may be cut off or zoom the page.                                                                                                                                                      |

### Safari, iPhone and iPad

Nothing in this repository was ever run in Safari or on iOS. Chromium is the
only browser the checks used.

| #    | What                         | Check by hand                                                                                                                     |
| ---- | ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| 1.8  | The app in Safari on a Mac   | Sign in, add a task with a date, a checklist and a repeat, check it off, reload: all there.                                       |
| 1.9  | Installed on the home screen | iPhone: Share → Add to Home Screen, open it, sign in, switch the phone to flight mode, add a task, go online: it syncs.           |
| 1.10 | Reminders on an iPhone       | In the installed app turn on Settings → General → Reminders, set a reminder two minutes ahead, lock the phone: it arrives.        |
| 1.11 | The sound on an iPhone       | Check off a task with the ringer on (it sounds) and with the silent switch on (it stays silent); music from another app plays on. |
| 1.12 | The update notice            | With the installed app open, deploy a newer build: the notice to reload appears, and reloading gives the new version number.      |
| 1.13 | Date and time fields         | In Safari pick a When date, a deadline and a reminder time with the browser's own pickers.                                        |

### The sound when you check something off

Measured, not heard in the app; Martien picked it from the files.

| #    | What                          | Check by hand                                                                                       |
| ---- | ----------------------------- | --------------------------------------------------------------------------------------------------- |
| 1.14 | It sounds, once, at the click | On dev: check off a task and complete a project: one soft tone each, no delay; reopening is silent. |
| 1.15 | Level                         | Listen on laptop speakers, a phone and headphones at your normal volume: audible, never startling.  |
| 1.16 | Android does not lower music  | In Chrome on Android with music playing, check off a task: the music does not dip or pause.         |
| 1.17 | The first check after opening | Open the app, and make checking off a task the very first thing you click: it must already sound.   |
| 1.18 | Off stays off                 | Turn the setting off, reload, check off a task: silent; "Hear it" still plays.                      |

### Two devices at once

Headless with two browsers on one account: a task checked off on one showed
as done on the other after 14 seconds (the app asks the server every 15
seconds and when it comes to the front), and only the first one sounded.
Editing at the same moment is covered by tests of the merge rules only.

| #    | What                                      | Check by hand                                                                                                                  |
| ---- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| 1.19 | A change shows up on the other device     | Laptop and phone side by side: add, rename and check off on one; within 15 seconds the other shows it, without a sound.        |
| 1.20 | Both edit the same task                   | Change the title on one and the notes on the other within a few seconds: both changes stay.                                    |
| 1.21 | One device offline                        | Phone in flight mode: reorder Today and check off two tasks; laptop: move one of them to tomorrow; phone online: no duplicate. |
| 1.22 | Reopening a repeating task on two devices | Check off a repeating task on one device, reopen it on the other after the sync: one open instance remains, not two.           |
| 1.23 | The panel open on a task that changes     | Keep a task open on the laptop while the phone renames and then deletes it: the panel follows and then closes.                 |

### Tasks that still carry a morning or an afternoon

Headless: two tasks of today were given `morning` and `afternoon` as an old
app would send them. Both stood in the day list of Today, wide and at phone
width, without a mark, and the task page showed plain "Today". Not seen on
real data.

| #    | What                              | Check by hand                                                                                                                      |
| ---- | --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| 1.24 | Old tasks on your own server      | On production after the update: tasks you once planned for the morning or afternoon stand in the day list, in a sensible order.    |
| 1.25 | Changing such a task              | Open one, choose This Evening, then Today again: it moves to the evening and back, and stays put after a reload.                   |
| 1.26 | An old app next to the new server | With a phone that still runs an app from before beta.5: plan a task for the morning there; the web app shows it without a daypart. |

### Home Assistant

Headless against a stand-in for the Supervisor (a small proxy that adds the
ingress path and the user headers): the app opened under the path, signed
the Home Assistant user in, a task could be added and checked off (with the
sound), a reload stayed under the path, no request left the path, and the
normal port ignored the Home Assistant headers. Never run in a real Home
Assistant by any check here.

| #    | What                          | Check by hand                                                                                                                                                                                                               |
| ---- | ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1.27 | The app in the sidebar        | Seen (3 Dec, Martien): opens in the sidebar signed in, add and check off work, a reload stays inside. Update the app in Home Assistant, open Dingen from the sidebar: your lists, a new task, a reload, the browser's Back. |
| 1.28 | A second Home Assistant user  | Sign in to Home Assistant as another user and open Dingen: an own, empty account.                                                                                                                                           |
| 1.29 | The Home Assistant phone app  | Open Dingen inside the Home Assistant app on a phone: drawer, task page, and the sound.                                                                                                                                     |
| 1.30 | The host port next to ingress | With port 8080 given a host port: install the web app from there and turn on reminders (they cannot work under ingress).                                                                                                    |
| 1.31 | The update of the app itself  | After the release: Home Assistant offers the update with the changelog of this version, and the update keeps the data.                                                                                                      |

### Things that happen by the clock

All of these are tested with a clock the test moves forward. None was
watched on a server over real time.

| #    | What                                                         | Check by hand                                                                                                                  |
| ---- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| 1.32 | A reminder at its minute                                     | Set a reminder a few minutes ahead with the tab closed: the notification comes within that minute, once.                       |
| 1.33 | The nightly backup                                           | The morning after: Settings → Administration → Backups shows a `daily` of last night, a little after 03:00.                    |
| 1.34 | The sign-in limit ends by itself                             | Type a wrong password until you are refused; 15 minutes later the right one works.                                             |
| 1.35 | The limits forget what they held                             | Cannot be seen from outside (memory only, no log line). Rely on the tests, or ask for a debug line if you want to see it.      |
| 1.36 | A reset link ends after an hour, an invitation after 14 days | Make a reset link by mail, use it after more than an hour: refused, with a clear message. The 14 days are tests only.          |
| 1.37 | A session ends after 30 days                                 | Tests only. In practice: a device you have not opened for a month asks you to sign in again and then sends what it still held. |
| 1.38 | Calendar feeds refresh                                       | Add an appointment to a calendar you follow: it is in Today or Upcoming within the refresh time, without a reload of the feed. |
| 1.39 | The date changes at midnight                                 | Leave the app open overnight: in the morning Today is the new day without a reload, with yesterday's unfinished tasks in it.   |
| 1.40 | A checked task leaves after 4 seconds                        | Check a task and count: it stays about 4 seconds; a click within that time puts it back in place.                              |

### Mail

Every mail test uses a pretend mail server. No mail from `develop` has ever
gone through a real one.

| #    | What                    | Check by hand                                                                                                                        |
| ---- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| 1.41 | The test mail           | On dev: Settings → Administration → Email → send a test mail; it arrives, not in spam, from the right sender.                        |
| 1.42 | "Forgot password?"      | Ask for a reset on dev: the link opens dev (not another address), works once, and signs the other devices out.                       |
| 1.43 | "Request an invitation" | Set the address in Administration, ask from a private window: the mail arrives, Reply goes to the asker, the link opens Invitations. |
| 1.44 | The texts in Dutch      | Do 1.42 and 1.43 with the app in Dutch: subject and text read well.                                                                  |

### Administration and updating

| #    | What                               | Check by hand                                                                                                                        |
| ---- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| 1.45 | Updating from beta.5               | Copy the production data to dev, start the new image on it: it starts, a `pre-update` backup appears only if something migrated.     |
| 1.46 | Restoring a backup from the app    | On dev: make a backup, change a task, restore: the page reloads, the task is as before, the phone loads a fresh copy.                |
| 1.47 | Blocking and deleting an account   | On dev with a second account: block it (its browser is signed out), delete it after typing the address, see the `pre-delete` backup. |
| 1.48 | Two-step verification with a phone | Turn it on with a real authenticator app, sign out and in, use one recovery code, turn it off.                                       |
| 1.49 | Export and import between servers  | Export on production, import into an empty account on dev: same counts; import again: nothing changes.                               |
| 1.50 | The web app updates itself         | With the app open on beta.5, deploy rc.1: the notice to reload appears, and after it the sidebar shows the new version.              |

### Claude and the importers

These get reworked in rc.1 (the new MCP library, OAuth); check them after
that work, not before.

| #    | What                                 | Check by hand                                                                                                           |
| ---- | ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| 1.51 | The plugin in Claude Code            | Install it fresh with the command in the README, give URL and token, ask for the overview and add a task.               |
| 1.52 | Over stdio from the image            | Run the `docker run … packages/mcp/dist/stdio.js` block from the README in Claude Desktop.                              |
| 1.53 | An agent with a narrow scope         | Make an agent for one project with Read: it sees that project only, and a change is refused with a clear message.       |
| 1.54 | The importers on a real, recent file | Export from TickTick and Todoist today and run each importer as a dry run: the formats may have changed since November. |

### Answers no test provokes

`apps/server/test/contract/rest-api.test.ts` lists them under
`NOT_EXERCISED`; the code path exists, nothing has ever walked it end to end.

| #    | What                                                                         | Check by hand                                                                                                          |
| ---- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| 1.55 | An invitation or reset link past its lifetime                                | See 1.36 for the reset link; the invitation only by waiting 14 days or by changing the date in a copy of the database. |
| 1.56 | Ten wrong passwords or codes in a row (change password, two-step on and off) | In Settings → Account type a wrong current password ten times: the eleventh is refused as "too many attempts".         |
| 1.57 | Ten "Forgot password?" requests in an hour from one address                  | Ask eleven times from one browser: the answer stays the same neutral text and only ten mails are sent.                 |
| 1.58 | A calendar feed over 10 MB and an import over 50 MB                          | Not worth a hand check; accept or drop.                                                                                |

### Capturing from outside the app

New in rc.1 for Linux (a drawer from the top on a shortcut) and the Omarchy
plugin (an input field); optional per platform, entities.md §12. Checked in
those apps; this line is what the server and the web app must show.

| #    | What                                    | Check by hand                                                                                                                                                                                                                                                                                       |
| ---- | --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1.59 | A captured task lands like an Inbox one | Capture "Test capture" from the Linux drawer and from the Omarchy field, once with the network off until it is captured: each shows up in the web app's Inbox, last, in the personal space. Then capture one with When "this evening" and notes: it is in Today under This Evening, with the notes. |

## 2. Known faults and limits

Things that are known to be wrong or surprising today. None of them blocks
a release candidate by itself; each needs a decision: fix, document or
accept.

| #    | What                                                                                                                                                                                      | Check by hand                                                                                                                                            |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2.1  | Decided and built: dropping a task on another project's or area's group asks "Move … to …?" first (entities.md §11).                                                                      | Today → By project: drag a task into another group: the question; Cancel leaves it, Move moves it.                                                       |
| 2.2  | Duplicates of repeating tasks made before beta.4 are not cleaned up.                                                                                                                      | Search for the title of a repeating task: two open instances with the same date means one to delete by hand.                                             |
| 2.3  | Reopening only takes back the next instance when that instance was made by beta.4 or newer, or in the same millisecond as the completion.                                                 | Reopen a repeating task you completed before the update to beta.4: the next instance stays; delete it by hand.                                           |
| 2.4  | A client that names an MCP protocol version the server's library does not know is refused (400, since beta.5 no longer a 500). Claude clients on protocol 2026-07-28 are the likely case. | After the move to the new MCP library: connect claude.ai or the newest Claude Code; no refusal in the server log.                                        |
| 2.5  | Fixed: the tests now migrate a database of every release, alpha.1 to beta.5, each made by that release's own code.                                                                        | 1.45 on real data is still worth doing once.                                                                                                             |
| 2.6  | Some refusals of an import are written in Dutch (`dubbel id`, `onbekende ruimte`), also when the app is in English (api.md §8.7).                                                         | Import a file you damaged by hand (a doubled id): read the message.                                                                                      |
| 2.7  | Calendar appointments are shown in the server's time zone (`DINGEN_TIMEZONE`), not the device's (api.md §8.3). Decided: kept for 1.0, stated in the README's Known limitations.           | Set the laptop to another time zone and look at an appointment in Today: its time did not move.                                                          |
| 2.8  | After a restart a calendar whose feed cannot be fetched shows nothing until a fetch works (api.md §8.4).                                                                                  | Restart dev with the network to a feed cut off: its appointments are gone until a fetch works; see what Settings → Calendars tells you about it.         |
| 2.9  | Without a proxy that passes `X-Forwarded-For`, every visitor counts as one address for the sign-in limits (protocol.md §12.8).                                                            | Done for rc.1: the README section on proxies says it now, with an nginx example. Read the README section on proxies; decide whether it needs a sentence. |
| 2.10 | Decided and built: changing your password offers "Also sign out on your other devices", on by default (api.md §3.2); agents and Claude connections stay.                                  | Change the password on the laptop with the choice on: the phone asks to sign in; with it off, the phone stays signed in.                                 |
| 2.11 | A browser tab muted by the browser cannot be seen by the page; the sound is silenced by the browser, not skipped by Dingen. Harmless, but the brief asked for "do nothing".               | Mute the tab and check off a task: silent.                                                                                                               |
| 2.12 | The web app has no keyboard shortcut to check off the selected task and no "complete" for a selection; the spec (entities.md §11, §9.3) describes both for the apps.                      | Select three tasks: the toolbar has When, Move, Tags and Delete, not Complete. Decide whether 1.0 needs it.                                              |

## 3. Open points of the specification

Facts about what the server does not offer, from `spec/api.md` §8 and
`spec/protocol.md` §12. They are written for the apps; each one is also a
choice for 1.0: leave, or do. The check shows that the point still holds.

### spec/api.md §8

| #    | Open point                                                                              | Check by hand                                                                                                                     |
| ---- | --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| 3.1  | No author in pull answers                                                               | Let an agent assign a task to you: the web app shows who did it only in the Logbook, not on the task.                             |
| 3.2  | Web push only                                                                           | The Android and Linux apps get no notice of an assignment while they are closed. Not before 1.0 (the relay).                      |
| 3.3  | Calendar events in the server's time zone                                               | See 2.7.                                                                                                                          |
| 3.4  | Calendar feeds cached in memory only                                                    | See 2.8.                                                                                                                          |
| 3.5  | No server-side review                                                                   | Nothing to see: Review gives the same list in the web app and through the MCP (`review_queue`).                                   |
| 3.6  | Links in mail open the web app                                                          | Open a reset link on a phone with the Android app installed: the browser opens, not the app.                                      |
| 3.7  | Validation `issues` are not a contract, some in Dutch                                   | See 2.6.                                                                                                                          |
| 3.8  | Withdrawing an invitation or turning off two-step does not say whether anything changed | Withdraw an invitation in two tabs: both say it worked.                                                                           |
| 3.9  | No list of sessions, no way to end the others                                           | See 2.10; Settings → Account has no list of devices.                                                                              |
| 3.10 | `last_admin` cannot be reached over HTTP                                                | As the only administrator, try to take your own role away: the app refuses because it is you, never because you are the last one. |
| 3.11 | No streaming for activity                                                               | Keep the Logbook open while the phone completes a task: the line appears at the next refresh, not at once.                        |

### spec/protocol.md §12

| #    | Open point                             | Check by hand                                                                                                  |
| ---- | -------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| 3.12 | No token in the response body          | For the apps: signing in works in Android and Linux, so they read the cookie. Nothing to check in the web app. |
| 3.13 | Sessions end after 30 days             | See 1.37. Decide whether an app that is used daily should really ask for the password every month.             |
| 3.14 | No device sessions                     | See 3.9.                                                                                                       |
| 3.15 | No way to create or join shared spaces | Not before 1.0 (sharing).                                                                                      |
| 3.16 | Spaces have no name                    | Not before 1.0 (sharing).                                                                                      |
| 3.17 | No change notification                 | See 1.19: the other device follows within 15 seconds, not at once.                                             |
| 3.18 | No native push notifications           | See 3.2.                                                                                                       |
| 3.19 | Rate limit without a proxy             | See 2.9.                                                                                                       |

The point that probably deserves a decision before 1.0 rather than after:
3.13 with 3.9 (a session that ends every 30 days whatever you do, and no way
to see or end sessions), because OAuth for the MCP server touches the same
code in rc.1.

## 4. Documentation that is not right for rc.1

### To change at the release (they name the version or the phase)

| #    | Where                                                                                    | What is wrong for rc.1                                                                                                                                                                                                                                                        |
| ---- | ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 4.1  | `README.md`, status block                                                                | Done for rc.1. "Status: beta (1.0.0-beta.5)" and "the MCP tools may still change until 1.0": with rc.1 the tools are reviewed and about to be a promise.                                                                                                                      |
| 4.2  | `README.md`, Known limitations                                                           | Done for rc.1. "Web only … native apps are in development": Linux and Android are part of 1.0. "Sharing … comes after the beta": after 1.0. "OAuth … is not supported yet": it is in rc.1.                                                                                    |
| 4.3  | `README.md`, Connecting Claude                                                           | Done for rc.1. The tool list and the three ways to connect are from before the new MCP library and OAuth; rewrite after that work, and add connecting from claude.ai.                                                                                                         |
| 4.4  | `README.md`, Compatibility                                                               | Done for rc.1. "MCP tools. The tools may still change until 1.0" and the example `1.0.0-beta.1+protocol.4`.                                                                                                                                                                   |
| 4.5  | `ROADMAP.md`                                                                             | Done for rc.1. "Now: the beta"; phase 3 lists every app as "in development" (1.0 ships Linux and Android; Apple follows; terminal and Windows are open); OAuth stands under Hosted (phase 6) but comes in rc.1; the channels (GitHub, AUR, Obtainium, Flathub) are not named. |
| 4.6  | `CONTRIBUTING.md`                                                                        | Done for rc.1. "Dingen is in beta (1.0.0-beta.5)".                                                                                                                                                                                                                            |
| 4.7  | `spec/api.md` line 9 and the export example                                              | Done for rc.1. "what the server does at 1.0.0-beta.5" and `"appVersion": "1.0.0-beta.5"`.                                                                                                                                                                                     |
| 4.8  | `plugins/dingen/.claude-plugin/plugin.json`, `packages/mcp/package.json`, `package.json` | Done for rc.1. The version, as at every release.                                                                                                                                                                                                                              |
| 4.9  | `CHANGELOG.md`                                                                           | Done for rc.1. "Unreleased" becomes `## 1.0.0-rc.1`; say what rc.1 promises (tools stable at 1.0) and that the database of beta.5 needs no migration, if that is still so.                                                                                                    |
| 4.10 | `.github/workflows/release.yml`                                                          | Decided: only a final release becomes `:latest`; a candidate becomes `:rc`, and production is only rolled out for a final release (or for a candidate when `PROD_FOLLOWS_RC` is set). Choose what production runs during rc.1.                                                |

### Wrong or missing today, whatever the version

| #    | Where                                                      | What                                                                                                                                                                                                     |
| ---- | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 4.11 | `CONTRIBUTING.md`, Code                                    | Done for rc.1. "the migration tests run it on a database of every earlier release": they stop at beta.1 (see 2.5). Add a beta.5 database to the tests, or say so.                                        |
| 4.12 | `README.md`, Updating                                      | Done for rc.1. The example image tag for going back is `1.0.0-alpha.9`; use a current one.                                                                                                               |
| 4.13 | `README.md`, Backups, the export paragraph                 | Done for rc.1. Says moving "between self-hosted and hosted" as if hosted exists; and it describes the old `evening`/`time` conversion but not that `morning` and `afternoon` in a file now read as none. |
| 4.14 | `README.md`                                                | Done for rc.1. No section on browsers: which ones are supported, and that nothing was tried in Safari or on an iPhone beyond what the Reminders section says (see 1.8 to 1.13).                          |
| 4.15 | `README.md`, HTTPS and reverse proxies                     | Done for rc.1. Says to forward `X-Forwarded-Proto`; does not say that `X-Forwarded-For` is what keeps the sign-in limits per visitor (see 2.9).                                                          |
| 4.16 | `spec/README.md`, Not pinned yet                           | Still true, and a risk for the apps: signing in, two-step sign-in, signing out and health are not in the contract test.                                                                                  |
| 4.17 | `DESIGN.md`                                                | Done for rc.1. Does not mention sound at all; `spec/entities.md` §11 does. One sentence that points there is enough.                                                                                     |
| 4.18 | The website (`dingen-app-website`, not in this repository) | Not checked here. It needs: Today with This Evening only, the sound setting, "Request an invitation", the retention times of the limits, the apps and where to get them, and the version rules.          |
| 4.19 | The Home Assistant app repository                          | Not checked here: its own README and options (`smtp_*`, `public_url`, `log_level`) against the README of this repository.                                                                                |

Fixed in the same change as this file: the README now names the sound and
`DINGEN_INGRESS_PORT`, and no longer says that CI migrates "each alpha"
only; `CONTRIBUTING.md`, `ROADMAP.md` and `spec/README.md` have the version
rules from 1.0.0 on.

## 5. Production on the release candidate

Decided: production (doe.dingen.app) runs the release candidate. The image
tag `rc` is the newest candidate or final release, whichever came last; the
release workflow rolls production out for a candidate only while the
repository variable `PROD_FOLLOWS_RC` is `true`. Portainer takes the compose
file from `main` of `KleijnICT/infra` at every rollout, and only rolls out on
the webhook (or by hand); merging in infra alone changes nothing on the
server. The same steps, in Dutch, are in `docs/dingen-releasestraat.md` of
the infra repository.

### At 1.0.0-rc.1

1. **Back-up.** `docker exec -u node dingen-prod dingen backup` on the
   server (a `manual` back-up in `/data/backups`), and check that last
   night's Duplicati run has the volume `dingen-prod-data`.
2. **Make `rc` exist before production asks for it.** Until rc.1 there is no
   `rc` tag. Point it at the image production runs now:
   `docker buildx imagetools create -t ghcr.io/kleijnict/dingen:rc ghcr.io/kleijnict/dingen:1.0.0-beta.5`.
3. **Merge the infra pull request** that sets `dingen-prod` to `:rc`. Then in
   Portainer, Stacks → dingen-prod → "Pull and redeploy" with "Re-pull
   image" on. `https://doe.dingen.app/api/health` still reports 1.0.0-beta.5:
   Portainer finds `rc`, and nothing changed for the users.
4. **Set the variable**: `gh variable set PROD_FOLLOWS_RC --body true -R KleijnICT/dingen-app`.
5. **Release rc.1**: version `1.0.0-rc.1` with its changelog entry on
   `develop`, then `develop` into `main`. The workflow pushes the image
   (`1.0.0-rc.1` and `rc`), calls the webhook and waits until
   `/api/health` reports the new build.
6. **Check**: the health answer has the new version; sign in, open Today, run
   1.45 and 1.50 of this list.

If step 5's rollout fails: Portainer "Pull and redeploy" by hand. To go back,
set the compose file to `ghcr.io/kleijnict/dingen:1.0.0-beta.5` and put the
`pre-update` back-up of step 5 back if the update migrated the database (see
the README, Restoring); a migrated database does not run on the older
version.

Steps 2 and 3 can be done days before the release: with `rc` on beta.5 any
rollout in between gives the same image. Without step 2, a rollout between
step 3 and step 5 fails (the tag does not exist yet; the running container
stays).

### Connecting claude.ai, on production after rc.1

Decided: the real test with claude.ai is done on production once rc.1 runs
there, not on dev (dev is tailnet-only). `DINGEN_PUBLIC_URL` is already
`https://doe.dingen.app` in the prod compose file; OAuth is on with it.

1. **Before.** `curl -s https://doe.dingen.app/.well-known/oauth-authorization-server`
   answers JSON with `"issuer":"https://doe.dingen.app"`. A 404 means OAuth is
   off: check that Portainer does not override `DINGEN_PUBLIC_URL` (the
   `docker inspect` line in the infra docs). `curl -si -X POST https://doe.dingen.app/mcp`
   answers 401 with a `www-authenticate` header that names
   `resource_metadata`.
2. **Add the connector.** In claude.ai: Settings → Connectors → "Add custom
   connector", name `Dingen`, address `https://doe.dingen.app/mcp`; leave
   the advanced fields (client ID, secret) empty. Click Connect.
3. **What you should see.** The browser opens doe.dingen.app and asks you to
   sign in (with the second step if you have it). Then "Connect an app" with
   "An app at claude.ai wants to work in your lists" (not "on this
   computer"), and Access at Everything, Edit. Allow: the browser goes back
   to claude.ai and the connector shows as connected.
4. **Use it.** In a chat with the connector on, ask what is in the Inbox,
   then have Claude add a task "Test van Claude". It appears in Dingen;
   the Logbook shows it added by the agent `claude.ai`. Settings → Agents
   lists `claude.ai` with "connected by signing in" and a recent "last used".
5. **Narrow it.** In Settings → Agents, edit `claude.ai` to one project at
   Read. Without signing in again, Claude sees only that project and a
   change is refused with a clear message.
6. **Disconnect.** Settings → Agents → ⋯ → Disconnect. Claude's next call
   fails and claude.ai asks to connect again. Remove the connector in
   claude.ai (Settings → Connectors) and delete the test task.

**When something goes wrong, report:** the step number; what the screen
showed (a screenshot; the address bar, but without the `code=` value); the
time, so the log lines can be found; and the log of those minutes:
`docker logs dingen-prod --since 30m 2>&1 | grep -iE "oauth|mcp|refus"`.
Never paste a token or code (anything starting with `dga_`, `dgr_` or
`dgc_`). If claude.ai says it cannot connect without ever opening a Dingen
page, the metadata of step 1 is not reachable from outside.

### Further candidates (rc.2, …)

Nothing to do: the variable stays `true`, each candidate moves `rc` and is
rolled out. Make a back-up first when the candidate migrates the database.

### At 1.0.0

1. **Back-up**, as above.
2. **Release 1.0.0.** It becomes `latest`, `1.0` and also `rc`, and the
   workflow rolls production out: production, still on `rc`, gets 1.0.0.
3. **Afterwards, in any order**: remove the variable
   (`gh variable delete PROD_FOLLOWS_RC -R KleijnICT/dingen-app`), and set
   `dingen-prod` back to `:latest` in infra (a pull request to `main`; both
   tags are then the same image, so a rollout in between changes nothing).
   Then "Pull and redeploy" once and check `/api/health`.

Remove the variable before the next candidate (1.1.0-rc.1) if production
should stay on 1.0 until 1.1.0; leave production on `rc` and the variable on
if it should run every candidate from then on.
