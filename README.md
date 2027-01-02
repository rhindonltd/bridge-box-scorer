# Bridge Box Scorer

A real-time scoring application for duplicate bridge clubs. It runs on the
**Bridge Box**, a plug-in appliance that creates its own local network:
players and directors connect their phones and tablets to it and use the app
in a browser. A session needs no internet access. Directors manage games;
players enter their own results at the table; every device stays up to date.

## Features

- Pairs, Swiss Pairs, Teams and Swiss Teams games, with several sections
- Score entry from the players' devices, confirmed by both pairs at the table
- Mitchell, Howell, American Whist and other movements, or a round-by-round Swiss draw
- Session timer with director controls, and a room display for the timer and leaderboard
- Matchpoint, IMP and Cross-IMP scoring, travellers, scorecards and a live leaderboard
- Director corrections and rulings, late arrivals, withdrawals and substitutions
- EBU player search, USEBIO and PBN export, and optional uploads to BridgeWebs and the EBU
- Director access held per game on the director's device and shared with a short code; device settings protected by an admin key

The user guides are in [`docs/`](docs/README.md).

## Tech stack

| Layer     | Technology                                                |
| --------- | --------------------------------------------------------- |
| Framework | Next.js 16 (App Router) and a custom server (`server.ts`) |
| UI        | React 19, Tailwind CSS 4                                  |
| Language  | TypeScript 7                                              |
| Real-time | Socket.IO 4: change notifications, commands, the timer    |
| Database  | SQLite (better-sqlite3) and Drizzle ORM, five databases   |
| Data      | SWR, read again when the server announces a change        |
| Testing   | Vitest, Playwright, Storybook 11                          |

## Getting started

Prerequisites: Node.js 26 (the exact version is in `.nvmrc`) and npm.

```bash
nvm use                    # the Node version in .nvmrc
npm install                # also links the TypeScript 6 shim Next.js needs (postinstall)
cp .env.example .env       # keeps the databases in ./data rather than /home/bridgebox/data
npm run dev                # Next.js and Socket.IO on http://localhost:3000, hot reload
```

`npm run dev` does not run migrations. On a fresh checkout, run them once
with `npm run build` (its `prebuild` step migrates the four always-open
databases and seeds the admin key, printing it), or with
`npx tsx --require ./scripts/allow-server-only.cjs --env-file=.env src/scripts/migrate.ts`.
A game's own database is created and migrated when the game is created.

## Where to read next

| To learn about                                                       | Read                                                           |
| -------------------------------------------------------------------- | -------------------------------------------------------------- |
| Where each capability lives, and the layers a request passes         | [Feature map](docs/feature-map.md)                             |
| The folder layout, conventions, placement of UI code, enforced rules | [Architecture](docs/architecture.md)                           |
| How screens stay live, reconnecting, the score cache, the timer      | [Real-time updates](docs/realtime.md)                          |
| The bridge rules, one module each                                    | [`src/modules/README.md`](src/modules/README.md)               |
| The five databases and migrations                                    | [`src/db/README.md`](src/db/README.md)                         |
| Running the appliance: offline use, backups, restarts, logs, updates | [Deployment and operations](docs/durability-and-operations.md) |
| What the 2026–27 refactoring changed, and what is still open         | [Project status](docs/project-status.md)                       |

## Scripts

| Command                                 | What it does                                                                                                                          |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run dev`                           | Development server (Next.js and Socket.IO, hot reload)                                                                                |
| `npm run build`                         | Production build; `prebuild` runs the migrations first                                                                                |
| `npm start`                             | Start the production build (`dist/server.js`)                                                                                         |
| `npm test`                              | Unit and integration tests, watch mode (both Vitest projects)                                                                         |
| `npm run coverage`                      | The same tests once, with the 100% coverage gate; HTML report in `coverage/`                                                          |
| `npm run journey:phone`                 | Playwright journeys on the phone project (build first)                                                                                |
| `npm run journey:tablet`                | The same on the tablet project                                                                                                        |
| `npm run journey:all`                   | Both                                                                                                                                  |
| `npm run e2e_ui`                        | Playwright UI mode                                                                                                                    |
| `npm run storybook`                     | Storybook on port 6006                                                                                                                |
| `npm run test:storybook`                | Every story's play function and accessibility checks, in a headless browser                                                           |
| `npm run build-storybook`               | Static Storybook build                                                                                                                |
| `npm run lint`                          | ESLint, including the architectural import rules                                                                                      |
| `npm run typecheck`                     | `tsc --noEmit`                                                                                                                        |
| `npm run format` / `format:check`       | Prettier write / check                                                                                                                |
| `npm run knip`                          | Unused files, exports and dependencies                                                                                                |
| `npm run check:page-stories`            | Every route `*Page` / `*Flow` component has a story                                                                                   |
| `npm run check:cycles`                  | No runtime import cycles under `src/`                                                                                                 |
| `npm run check:migrations`              | Every Drizzle schema matches its committed migrations                                                                                 |
| `npm run generate_<db>_migration`       | Generate a migration (`game_index`, `games`, `movements`, `players`, `system`); see [`src/db/README.md`](src/db/README.md#migrations) |
| `npm run sync:ebu-players`              | Refresh the EBU player directory (needs the internet and EBU credentials)                                                             |
| `npm run sync:movements`                | Reload the stored movement library from the movement files                                                                            |
| `npm run seed-admin-key`                | Seed the admin key if none is set                                                                                                     |
| `npm run seed:e2e`                      | Build a game in a known state for hand testing (see [`docs/e2e/`](docs/e2e/README.md))                                                |
| `npm run bench:results`                 | Results benchmark (see [the baseline](docs/design/results-benchmark-baseline.md))                                                     |
| `npm run usebio-samples`, `pbn-samples` | Write sample export files                                                                                                             |
| `npm run licences`                      | Third-party licence report                                                                                                            |

## Testing

```bash
npm test                              # watch mode, both projects
npx vitest --project unit-node        # watch only the Node tests
npx vitest --project unit             # watch only the jsdom (component) tests
npx vitest run --project unit --project unit-node src/modules/scoring   # one folder, once
npx vitest run --project unit --project unit-node .int.test             # integration tests only
npm run coverage                      # everything once, with the 100% gate
```

Two Vitest projects: `*.test.tsx` and `*.dom.test.ts` run in jsdom
(`unit`), every other `*.test.ts` in Node (`unit-node`). Which to use, the
real-stack helpers and the rules for mocks are in
[Architecture → Testing & quality](docs/architecture.md#testing--quality).

**Coverage.** `npm run coverage` fails below 100% statements, branches,
functions and lines. It covers the unit and integration suites. Excluded
(`coverage.exclude` in `vitest.config.mts`): type-only modules, CLI scripts
(`src/scripts/**`), the custom-server bootstrap, and Next.js route-entry files
(`page`, `layout`, `loading`, `error`, `not-found`), which only a running app
exercises and the Playwright journeys cover. Ordinary components under
`src/app/**` stay in the report.

**Playwright.** The specs and journeys in `tests/` run against the production
build, so run `npm run build` first. Playwright starts its own server on port
3100 against a throwaway `.e2e-data` directory, wiped each run, with the
third-party services pointed at local mocks, so it never touches your data or
your dev server. `E2E_REUSE_SERVER=1 npm run journey:phone` keeps one server
running between iterations (not rebuilt or wiped). The journeys run on two
projects, `journeys-phone` (WebKit) and `journeys-tablet` (Chromium);
`scripts/run-journeys.mjs` runs the box-wide journeys one at a time, then the
rest in parallel.

**Storybook.** `npm run storybook`, then `npx storybook tools test run --changed`
runs the stories your changes affect, with their accessibility checks
(`a11y.test: "error"` in `.storybook/preview.tsx`; a story opts out with
`parameters.a11y.test = "todo"` only for a known issue, with the reason in a
comment). `npm run test:storybook` runs every story. Hand-run checks on a real
Bridge Box are in [`docs/e2e/`](docs/e2e/README.md).

## CI

`.github/workflows/ci.yml` runs on every pull request and every push to `main`.

- **verify:** `lint`, `format:check`, `knip`, `typecheck`, `check:page-stories`,
  `check:cycles`, `check:migrations`, then `coverage` (the 100% gate). The
  coverage report is uploaded when it fails.
- **build:** `npm run build` (migrations into the runner's temp directory), then
  Playwright against that build: `smoke`, `api-contract`, `socket-broadcast`
  (both bundles share one Socket.IO server), `results-cache` (a result written
  over the socket reaches the other bundle's leaderboard) and four phone
  journeys (`mismatch`, `leaderboard-live`, `traveller-live`, `reconnect`).
  The Playwright report is uploaded when it fails.

`.github/workflows/nightly.yml` runs at 02:00 on `main`, and on demand from the
Actions tab: every Playwright spec on WebKit, `journey:all` on both devices,
and `test:storybook`. These take too long for every pull request.

Nothing in CI depends on local state: `npm ci` from the lock file, Node from
`.nvmrc`, databases in the runner's temp directory, and the E2E suite's own
data directory and service mocks.

## Environment variables

Server code reads these only through `src/lib/config.ts`, which holds the
defaults. A Bridge Box runs with none of them set. For development, copy
`.env.example` to `.env`, which sets the two data directories to `./data`.
Never put secrets in the environment: the admin key and the BridgeWebs and
EBU credentials live in the data directory.

| Variable                             | Default                                          | Description                                                                                               |
| ------------------------------------ | ------------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                       | `/home/bridgebox/data`                           | Directory for the system, game-index, players and movements databases                                     |
| `DATABASE_GAMES_URL`                 | `/home/bridgebox/data/games`                     | Directory for the per-game databases                                                                      |
| `PORT`                               | `3000`                                           | Port for HTTP and Socket.IO                                                                               |
| `HOST`                               | `0.0.0.0`                                        | Address the server binds to                                                                               |
| `LOG_LEVEL`                          | `info` (`silent` under tests)                    | pino log level                                                                                            |
| `WIFI_CONFIG_PATH`                   | `/home/bridgebox/wifi.json`                      | File the box's WiFi watcher reads                                                                         |
| `CLOUD_SYNC_STATUS_PATH`             | `/home/bridgebox/cloud-sync-status.json`         | File the box's cloud-sync job writes its status to                                                        |
| `BRIDGEWEBS_KEY_PATH`                | `<DATABASE_URL>/bridgewebs-key.txt`              | Key file used to encrypt the stored BridgeWebs password                                                   |
| `EBU_API_BASE`                       | `https://www.ebu.co.uk/members/api-3.1`          | EBU members API (override to point at a stand-in)                                                         |
| `EBU_PARSE_USEBIO_URL`               | EBU USEBIO 1.1 parser URL                        | EBU USEBIO parser (override to point at a stand-in)                                                       |
| `BRIDGEWEBS_API_BASE`                | `https://www.bridgewebs.com/cgi-bin/bwx/api.cgi` | BridgeWebs API (override to point at a stand-in)                                                          |
| `APP_COMMIT`                         | none                                             | Deployed commit shown on `/healthz` (`GIT_COMMIT`, `SOURCE_COMMIT` and `VERCEL_GIT_COMMIT_SHA` also work) |
| `CAPTIVE_REDIRECT_PATHS`             | none                                             | Comma-separated captive-portal probe paths to redirect rather than accept                                 |
| `NEXT_PUBLIC_APP_URL`                | `http://localhost:3000`                          | App URL (socket client outside the browser, and CORS)                                                     |
| `NEXT_PUBLIC_BRIDGE_LOCALE`          | `en-GB`                                          | Device locale (`en-GB` or `en-US`); sets regional terms                                                   |
| `BRIDGEBOX_TRUST_TEST_DEVICE_HEADER` | unset                                            | **Test only.** Lets the E2E suite name simulated devices by a header. Never set on a Bridge Box           |

## Deployment

The app runs as one process on the Bridge Box, serving HTTP and Socket.IO on
one port over the box's own network:

```bash
npm ci          # the only step that needs the internet
npm run build   # migrations, then the build; makes no network calls
npm start
```

The operating system, the process manager, the hotspot, backups and updates
are provisioned from the separate `bridge-box` repository. What the app
expects from the box, and how it behaves offline, after a power cut and during
an update, is in [Deployment and operations](docs/durability-and-operations.md).
