# Contributing

Dingen is a release candidate (1.0.0-rc.5). The most useful contribution right now is a
clear issue: what you did, what you expected, what happened, and the version
(the image tag you run, or `version` from `/api/health`).

Dingen follows one way of working on purpose and keeps few settings.
Feature requests that add options are likely to be declined; requests that
make the existing workflow work better are welcome.

## Code

```sh
pnpm install
pnpm check   # must pass: lint (Biome), build, typecheck and tests (Vitest)
```

- Work on a branch from `develop`; `main` holds releases.
- Interface text and code comments are in English. Interface strings go
  through the translation files in `apps/web/src/i18n/`.
- Never put real personal data in tests, fixtures or commits.
- Changes to the web client follow [DESIGN.md](DESIGN.md): tokens only, one
  component per job, light and dark both.
- The sync protocol only grows until 2.0: new optional fields with a default
  and new entity types, nothing renamed, removed or made stricter. The
  contract test in `apps/server/test/contract/` fails on any change to it;
  update its snapshot only for an additive change.
- A change to the database schema is a new migration in
  `apps/server/drizzle/`; the migration tests run it on a database of every
  earlier release.

## Versioning

From 1.0.0 on, the server (with the web app) and every app carry a version
`<major>.<minor>.<bugfix>`, and the three numbers mean this:

- **`<major>.<minor>` is the feature set, and it is the same number
  everywhere.** Every product that carries 1.1 does what every other product
  that carries 1.1 does. A new function or a change in behaviour therefore
  goes into a new minor (1.1.x, 1.2.x), and the server and all apps share
  that number. An app that does not have every function of 1.1 yet stays on
  1.0.x until it does.
- **Stand-alone belongs to the native apps.** Using an app without a
  server ([spec/standalone.md](spec/standalone.md)) is part of feature set
  1.0 for Linux, Android and Apple. The server and the web app carry 1.0
  without it: they are the server.
- **The bugfix number is per product** and may differ: server 1.0.3 next to
  Android 1.0.1 and Linux 1.0.5 is normal. A bugfix release holds fixes
  only: no new function, no changed behaviour, and no change to the
  specification ([spec/](spec/README.md)) or the conformance set other than
  a correction of something that was wrong.
- **Products of different minors keep working together**, because the sync
  protocol only grows until 2.0 (see above): a 1.0 app syncs with a 1.2
  server and the other way round, each within what it knows.
- **Pre-releases** are `<version>-rc.N` (and `-beta.N`), per product.
- **The shared Rust core `dingen-core`** follows the feature set as well. Its
  releases are tagged `core-v<major>.<minor>.<bugfix>`: `core-v1.0.0`,
  bugfixes `core-v1.0.1`, and `core-v1.1.0` for the core of feature set 1.1.
  An app of 1.1 builds on a core of 1.1.
- **Two numbers are separate from the version** and keep their own count:
  the sync protocol version (4) and the version of the conformance set
  (`spec/conformance/manifest.json`).

Until 1.0.0 nothing changes: the betas and the release candidates are released together,
with one number for the server and the apps.

In the changelog, from 1.0.0 on, each version groups its entries under
`### Added`, `### Changed`, `### Fixed` (and `### Removed` where needed),
and so does `## Unreleased`, so it is clear before a release whether it is a
bugfix or a new minor. A bugfix release has `### Fixed` only.

### What CI checks

`.github/scripts/version-rules.mjs` runs in every pull request and on
`develop` (for a version that is not released yet) and again when a release
is made. Measured against the last final release (`vX.Y.Z` without `-`):

1. A bugfix release changes nothing under `spec/`. A commit that corrects
   the specification carries a line `Spec-Correction: <what was wrong>` in
   its message; any other commit that touches `spec/` fails the check.
2. The version is `<major>.<minor>.<bugfix>` with an optional `-alpha.N`,
   `-beta.N` or `-rc.N`, and higher than every release so far. A new minor
   starts at `.0` and raises the version of the conformance set.
3. The changelog section of a bugfix release has only `### Fixed`.
4. `featureSet` in `spec/conformance/manifest.json` is the version's
   `<major>.<minor>` (set by `FEATURE_SET` in
   `packages/core/src/conformance.test.ts`).

### Image tags

Every release gets its version tag (`1.0.1`, `1.1.0-rc.1`). Only a final
release also becomes `latest` and `<major>.<minor>`. `rc` is the newest
release candidate or final release, whichever came last, so a server on
`rc` also gets the final release. Production is rolled out for every final
release, and for a release candidate only while the repository variable
`PROD_FOLLOWS_RC` is `true`. The Home Assistant app uses the version tags,
so it offers candidates as well. The order of steps around a release
candidate on production is in [RC.md](RC.md#5-production-on-the-release-candidate).

By contributing you agree that your contribution is licensed under GPL-3.0.
