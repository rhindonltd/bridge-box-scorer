# Architecture

How the code is laid out, the conventions it follows, and the tools that check
them. Other topics have one home each:

| Topic                                                                   | Where                                                                        |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| What the product does; setup, scripts, tests, CI, environment variables | [README](../README.md)                                                       |
| Where each capability lives, the layers a request passes                | [Feature map](feature-map.md)                                                |
| Live updates, reconnecting, the score cache and ETags, the timer        | [Real-time updates](realtime.md)                                             |
| The domain modules and their boundaries                                 | [`src/modules/README.md`](../src/modules/README.md) and each module's README |
| The five databases, per-game files, migrations                          | [`src/db/README.md`](../src/db/README.md)                                    |
| Running the appliance: offline use, backups, restarts, logs, updates    | [Deployment and operations](durability-and-operations.md)                    |
| What was done in the refactoring, open items                            | [Project status](project-status.md)                                          |

## Project Structure

### Top level

```
server.ts                  # Custom server: boots Next.js + Socket.IO on one port
next.config.ts             # Next.js config (App Router, TS CLI flag)
drizzle.config.*.ts        # One Drizzle config per SQLite database
src/                       # Application source
tests/                     # Playwright E2E / journey tests
scripts/                   # Build scripts, shims (TS6 link, `server-only` stubs) and the CI checks (check-*.mjs)
.storybook/                # Storybook config and decorators
data/                      # Local SQLite database files (gitignored)
public/                    # Static assets
```

### `src/` layout

- `app/` — Next.js App Router: pages, layouts, and `api/` route handlers. Routes grouped by feature (`create`, `join`, `manage`, `game`, `display`, `settings`). Each route folder also holds the components and hooks only that screen uses, beside its `page.tsx` (see "Where UI code lives" below).
- `components/` — React components shared by screens in more than one feature area, one folder per area: `common/` (form controls, buttons, spinners), `layout/` (page frames and headers), `game/` (game-wide director chrome and seat views), `lobby/` (the game list and director-code claim of the entry screens), `sections/` (the section pills and add/split dialog), `timer/` (the timer setup and live control shared by setup and Manage → Timer), `results/` (renderers of `results-views` score tables: leaderboard, traveller, board result), `contract-wizard/`, `deal/`, `movement/`, `players/` (player search) and `security/` (director alerts).
- `context/` — React Contexts (Game, Assignment, Timer, Leaderboard, Traveller) for shared client state.
- `hooks/` — Custom React hooks used by more than one feature area, or generic ones (the socket listeners, `useLiveGameData`, back navigation, auto-repeat), each in a `use-<name>.ts` file named after the hook it exports. A hook one screen owns lives beside that screen.
- `swr/` — SWR cache-key helpers (`swr-keys.ts`) and shared SWR options (`play-state-options.ts`).
- `lib/` — Utilities. The top level and its subfolders are server or shared code: `config.ts`, `log.ts`, `version.ts`, the API route wrappers (`lib/api/`), and the appliance, security and third-party helpers (`net/`, `privacy/`, `security/`, `system/`, `bridgewebs/`, `ebu/`). `lib/client/` is browser-only: the token stores, the socket client, the SWR `fetcher`, navigation helpers, and the calls to the server, one file per area (`game`, `sections`, `timer`, `participants`, `standings`, `swiss`, `mismatches`) over `api-request.ts` or the socket.
- `services/` — Application services: the work behind an HTTP route or a socket event (read, call a module, write), shared by both. Grouped by domain, as in the [feature map](feature-map.md): `setup/` (create, sections, movement progress, start and its board writes), `play/` (a seat's schedule and position, who may see hands), `results/` (leaderboard and its score cache, travellers, scorecards), `swiss/` (draws, round completion, mismatches, Swiss board writes), `export/` (finalise, USEBIO, PBN, BridgeWebs, EBU), `timer/` (engine store, scheduler, lifecycle), `security/` (token checks, sign-in guard, sessions) and `call-director/`.
- `model/` — Pure domain types and logic (framework-agnostic).
- `modules/` — Pure domain modules, each imported only through its entry (`@/modules/<name>`); see `src/modules/README.md` and each module's own `README.md`. Each may import only the kernel (`src/model`) and itself, enforced by ESLint.
  - `modules/movement-catalog/` — Every movement fixed before play: the Mitchell generators (`pairs/<variant>/`, one folder per Mitchell variant, with the shared dispatcher and utils in `pairs/mitchell/`), the American Whist, Circulation, Thurner, Stagger and head-to-head teams generators (`teams/<movement>/`, beside the teams library and picker options), recommendations, preview display shapes, and planning a fixed movement for the start (`describeMovement` then `planMovement`). Pure entry `@/modules/movement-catalog` (browser-safe); server entry `@/modules/movement-catalog/server` (`server-only`) for the stored catalogue. `storage/` holds `movements.db` (`storage/db/`) and `PSMovements.txt` / `TSMovements.txt` (pair and teams movement libraries); only `server.ts` and `storage/` may use I/O.
  - `modules/interchange/` — File formats: USEBIO 1.2 results files and PBN deal files (writing, and parsing for deal import). Lays out results it is given and scores nothing. Two entries: `@/modules/interchange` (PBN, browser-safe) and `@/modules/interchange/usebio` (the USEBIO writer, server-side because `xmlbuilder2` does not load in the browser). See `src/modules/interchange/README.md`.
  - `modules/play-flow/` — The player's side of a session: the pair's schedule (`buildScheduleRounds`), where a seat is in it (`resolvePlayPhase`, reads passed in), the dual-side result confirmation (`reconcileSubmissions`), and the player's screen flow (`playReducer`). `services/play/schedule-service.ts` and `services/play/resolve-play-state.ts` only read and call it; `app/game/[gameId]/play/[initialSeat]/use-play-flow.ts` drives the screen flow.
  - `modules/timer/` — The bridge session timer: `TimerState` and its configuration, `BridgeTimerEngine` (play/move/break phases), break scheduling and validation, timeline projections and `deriveTimerView` (what a timer screen shows). The live engine store, phase scheduler and start-of-game promotion stay in the core under `services/timer/` because they hold `globalThis` state and use the games database.
  - `modules/seating/` — Whether the seated pairs let a game start: the seat check against a movement's round-1 layout (`validateStart`, `expectedSeatsFromLayout`), teams structure and the Swiss half-match group size, and combining sections all-or-nothing (`aggregateSections`, `flattenSections`). `services/setup/start-game-service.ts` reads the seating, calls these checks, plans round 1 (catalog or Swiss) and writes the boards.
  - `modules/swiss/` — The Swiss Pairs and Swiss Teams round-by-round draw (engines, director edits, history folds, round plans) and EBU §3.5 mismatch detection. The draw and mismatch services are adapters over it.
  - `modules/rulings/` — Every pre-scoring rewrite (handover ids, seat swaps, absences, standings); entry `applyRulings`, `ruledBoardInstances`. Also who holds a seat after a §2.4.7 handover: the handover rules (`chooseHandover`, `MAX_PAIRS_PER_TEAM`, board split) and the ranked / device / merged-line occupant picks. `db/game/actions/handover-seat.ts` reads, applies them and writes.
  - `modules/scoring/` — Scoring algorithms (matchpoint, cross-IMP, Swiss VP, teams) and `scoreEvent` for whole-event standings. Returns numbers only.
  - `modules/results-views/` — Turns scoring's numbers into `ScoreTable`s (traveller, leaderboard, scorecard, teams board result); entry `travellerViews`, `leaderboardViews`. May import scoring's types only.
- `socket/` — Socket.IO server (`websocket.ts`): `handlers/<area>/` (one file per event: `game/`, `timer/`, `rulings/` for `traveller:*`, `deals/` for `deal:*`, `swiss/`, `director/`), `middleware/` (director, participant and finalised checks), `broadcast/` (what routes and handlers send after a write: `game:changed`, timer pushes, director alerts and calls), and the room and event maps (`rooms.ts`, `socket-event-map.ts`, `socket-events.ts`).
- `db/` — Drizzle schemas, queries, and actions, one folder per database (see [`src/db/README.md`](../src/db/README.md)): `game-index/` (the list of games and each game's settings), `game/` (one database file per game: its sections, seating, boards, results and timer state), `players/` (the EBU member directory), `system/` (sessions, share codes, club, settings, credentials). `movements.db` is the exception: it lives in `modules/movement-catalog/storage/db/` (its migrations stay in `drizzle/movements`).
- `scripts/` — Runtime scripts (migrations, EBU sync, movement seeding) run via `tsx`. `scripts/e2e/` holds the end-to-end data tooling: `e2e-prepare.ts` (the Playwright data directory), `seed-e2e-fixture.ts` (`npm run seed:e2e`) and the game seeder it shares with the Playwright fixtures.
- `styles/`, `mocks/` — Global styles and test/dev mocks.

### Conventions

- Keep pure domain logic (`model/`, `modules/` except the catalog's `server.ts` and `storage/`) free of React and I/O so it stays unit-testable.
- File names: kebab-case for every non-component file, including hooks (`use-back-navigation.ts`); PascalCase only for a file whose main export is a React component (`PairsRosterPage.tsx`).
- Co-locate tests and stories with their source: `Name.tsx`, `Name.test.tsx`, `Name.stories.tsx`; integration tests use `*.int.test.ts`; a `.ts` test that needs the DOM or Web Storage is `*.dom.test.ts`.
- Where UI code lives, by who uses it:
  - Used by one screen: beside that screen in its route folder (`app/game/[gameId]/play/[initialSeat]/use-play-flow.ts`). A screen with several parts may group them in a subfolder without a `page.tsx` (`create/movements/`, `manage/pairs/roster/`).
  - Shared by the screens of one area: in that area's folder (`manage/SelectBoardPage.tsx` for deals and travellers, `manage/roster/` for the pairs and teams rosters).
  - Route guards shared by a segment's routes: in that segment (`app/game/[gameId]/DirectorGuard.tsx`, `StateGuards.tsx`, beside `GameGate.tsx`).
  - Shared across feature areas: `components/<area>/`, and `hooks/` for hooks.
  - Shared UI never imports from `app/`; ESLint (`SHARED_UI_NO_APP`) stops `components/`, `context/`, `hooks/` and `swr/` doing so. A type an API route and a screen share lives below both (for example `BridgewebsEventsResponse` in `lib/bridgewebs/client.ts`).
  - Route files (`page.tsx`, `layout.tsx`, `loading.tsx`) stay thin: they read params, gate, and render a screen component.
- Data flow: server-owned state is read over HTTP with `useLiveGameData` (`src/hooks/use-live-game-data.ts`). After a change commits, the server sends `game:changed` (topics, no state) through `notifyGameChanged`, and each screen showing that state reads it again; on reconnect every live read rejoins and reads again. Route new real-time state through this pattern, never through socket listeners that carry state. The results reads are cached on the database's own change counters and answer with content ETags. The session timer is the one exception: a snapshot (`timer:sync`) pushed to the section's timer room, requested again on reconnect. All of this, with the topics, who reads what and the timer lifecycle, is in [Real-time updates](realtime.md).
- Socket listener hooks (`useSocketEvent`, `useFeatureSnapshot`) take no dependency list: they read the caller's handlers through `useEffectEvent`, so a handler always sees the latest props and state, and the listener re-subscribes only when the event (or, for a feature snapshot, the room's `params`) changes. New hooks should do the same rather than accept a `deps` array, which the lint rule cannot check.
- Each database is a separate Drizzle unit; put schema/queries under the matching `src/db/<db>/` folder (for `movements.db`, `src/modules/movement-catalog/storage/db/`) and use its dedicated `drizzle.config.<db>.ts`.
- Configuration: server code reads environment variables only through `src/lib/config.ts` (lazy getters with the defaults), never `process.env` directly. The browser-side `NEXT_PUBLIC_*` reads (`lib/client/socket.ts`, `i18n/locale.ts`) and `modules/movement-catalog/storage` (a module may not import `lib/`) are the exceptions.
- API responses: routes answer with `success()` / `failure()` from `src/lib/api/`, never a hand-built `{ success: false }`. Client services call `apiRequest` from `src/lib/client/api-request.ts`, which throws an `ApiError` carrying the server's message.
- API route wrappers: `withBasicRoute`, `withAdminRoute`, `withGameRoute` and `withDirectorRoute` / `withDirectorEditRoute` all run on `runRoute` (`src/lib/api/route-core.ts`), which sets the correlation id and turns a thrown error into a logged 500. A route that declares a `bodySchema` gets 400 for a body that is missing, not JSON, or fails the schema.
- WiFi config handoff (`wifi.json`): the app commits a chosen network by writing `WIFI_CONFIG_PATH` (`/home/bridgebox/wifi.json`), which a systemd watcher on the box observes to connect to the new network. This write MUST be atomic: write a sibling temp file in the same directory, fsync it, then `rename()` it over the target. An in-place write lets the watcher fire mid-write and read a truncated/invalid file (the helper's `jq` empty check then rejects it and skips the connect). Never `writeFileSync` directly to this path — go through `writeWifiConfig` in `src/lib/system/wifi-config.ts`, which owns the atomic write. The temp file must live in the target's own directory (not `/tmp`) so the rename stays on one filesystem and is therefore atomic.

## Tech Stack

### Runtime & tooling

- Node.js 26.11.1 (pinned in `.nvmrc`; run `nvm use`)
- npm as the package manager (`package-lock.json`)
- TypeScript in `strict` mode; path alias `@/*` maps to `src/*`
- Custom server (`server.ts`) runs Next.js and Socket.IO together on one port, launched via `tsx`

### Frameworks & libraries

- Next.js 16 (App Router) with React 19
- Tailwind CSS 4 for styling; Headless UI + lucide-react for UI primitives
- Socket.IO 4 (`socket.io` / `socket.io-client`) for real-time transport
- Drizzle ORM over SQLite (`better-sqlite3`); multiple databases (see `drizzle.config.*.ts`)
- SWR for HTTP reads, read again when `game:changed` names a topic (see [Real-time updates](realtime.md))
- Zod for validation
- bcrypt for admin-key hashing; xmlbuilder2 and csv-parse for data import/export

### Testing & quality

- Vitest, co-located as `*.test.ts(x)`; integration tests as `*.int.test.ts`. The file name picks the environment: `*.test.tsx` and `*.dom.test.ts` run in jsdom (`--project unit`), every other `*.test.ts` in Node (`--project unit-node`), which skips building a jsdom window per file. Pick by what the code touches: services, `db/`, modules, API routes and socket handlers get a plain `*.test.ts` (Node); a component gets `*.test.tsx`; a hook or other `.ts` code that needs `window`, `document` or Web Storage gets `*.dom.test.ts`. Both projects give each test file its own empty data directories (`vitest.data-dirs.ts`), so a test that reaches a database without setting one up never opens the appliance's data or another file's.
- An integration test uses real SQLite and, where devices matter, the real socket server: `src/socket/test/real-stack.ts` (the production `startSocketServer` with a started, or only created, game) and `timer-stack.ts` (the same with a live section timer). A test that builds a game's database by hand indexes it with `src/db/test/index-game.ts` rather than mocking `findGameById`. Tests that fake reads or writes to pick a branch are unit tests and are not named `.int`.
- API route tests (`src/app/api/**/route.test.ts`) run the real route against real SQLite through `src/db/test/route-fixture.ts` (import it first; it has helpers for a created, started or finalised game). Mock only the outside world: the OS (`child_process`, `nmcli`, the WiFi helpers) and network clients (`lib/bridgewebs/client`, `lib/ebu/client`). To reach an error path, use a pass-through mock (`importOriginal`) of one function and make it fail once.
- Who may call each API route and socket event is listed in `src/app/api/route-access.int.test.ts` and `src/socket/socket-access.int.test.ts`. A new route method or socket event fails those tests until it is added there with its access level.
- Coverage gate: 100% statements, branches, functions and lines (`npm run coverage`), route handlers included. Mark only genuinely unreachable code `/* v8 ignore … -- <reason> */`.
- Playwright for E2E / journey tests in `tests/`
- Storybook 11 for component development and visual tests
- ESLint (`eslint-config-next`) and Prettier for lint/format

### Commands

Every npm script, and how to run each kind of test, is in the [README](../README.md#scripts). The checks CI runs on a pull request are listed under [Enforced rules](#enforced-rules) below and in the README's [CI](../README.md#ci) section.

### Database migrations

Each database has its own Drizzle config, schema and migrations; migrations run at build time (`prebuild`) and, for a game's own database, when it is created or opened. How to add one, and the check that catches a forgotten one (`npm run check:migrations`), are in [`src/db/README.md`](../src/db/README.md#migrations).

### Conventions & gotchas

- Prefer the `@/*` import alias over long relative paths.
- Don't export what nothing outside the file uses: CI runs knip (`knip.json`) and fails on unused files, exports and dependencies. A table's row types stay exported, tagged `@public`. Scripts run by hand live in `scripts/` or `src/scripts/`, which knip treats as entry points.
- Screens call the app's own API through `apiRequest` / `apiDownload` in `src/lib/client/api-request.ts`, not `fetch`: it sends the director or admin token, turns refusals and network failures into an `ApiError` whose message is safe to show (`userMessage(err)`), and clears an ended admin session.
- `any` is disallowed except in test files, mock factories, Storybook decorators, and `src/socket/test/**`.
- Layering is enforced by ESLint: `services/`, `db/` and `lib/` must not import `@/socket/*` (except `socket-events` and `socket-response`), hooks, contexts, components or `app/`; a service that needs to broadcast takes a callback from its caller. Route handlers, server pages and `socket/broadcast/` must not import `@/socket/handlers/*`: the two entry points share services and the notification layer, never each other. Client code (`components/`, `context/`, `hooks/`, `swr/`, `lib/` outside `lib/api/`, and `app/` outside route handlers, `page.tsx` and `layout.tsx`) may import only types from `@/db` (`import type`). Browser code (the same files, and `lib/client/`) may import only types from server code: services, the socket server (the shared `socket-events`, `socket-response` and `socket-event-map` excepted), `lib/api`, the appliance and third-party helpers, config, the logger and a module's server entry. Shared UI (`components/`, `context/`, `hooks/`, `swr/`) may not import `app/`. See [Enforced rules](#enforced-rules).
- Database access: each database's `getDb()` (and `requireGameDb`) is synchronous, like better-sqlite3 under it. The queries and actions in `src/db/<db>/` return promises. Services never query directly: ESLint stops `services/` importing `drizzle-orm` or the table and schema modules except for types (`import type`), so a new read or write goes in `src/db/` as a named function.
- TypeScript 7 lacks the compiler API Next.js expects; `next.config.ts` sets `useTypeScriptCli: true` and there is a TS6 shim (`scripts/link-ts6.mjs` postinstall). Do not remove these.
- Do not commit or read secrets from `.env`; database directories are configured via env vars (`DATABASE_URL`, `DATABASE_GAMES_URL`, `NEXT_PUBLIC_APP_URL`).
- **Cross-bundle server singletons must live on `globalThis`.** The app ships as two separate bundles that each get their own copy of every module: the custom server (`server.ts` → esbuild `dist/server.js`, which owns Socket.IO and the timer machinery) and the Next.js route handlers (`next build` → `.next/server`, which run API routes). A module-level `let`/`const` therefore exists once _per bundle_, so state written by a route handler is invisible to the socket server and vice versa (and dev-mode HMR also wipes module state). Any in-process server state shared between HTTP routes and the socket server MUST be stored on `globalThis` behind a namespaced key (`__bridgeBox*`). Existing examples: the Socket.IO server (held by `src/socket/io.ts`, read with `getIO()`; started by `startSocketServer` in `src/socket/websocket.ts`), the in-memory timer engine store (`src/services/timer/engine-store.ts`), the phase scheduler (`src/services/timer/scheduler.ts`), and the SQLite connections (`src/db/open-database.ts`: one connection per database file, shared by both bundles; each bundle keeps only its own Drizzle wrapper around it, reused while the connection is open). This works because the appliance runs a single self-hosted process; it would not share state across a multi-instance/serverless deployment. Symptom when you get this wrong: an HTTP mutation succeeds and the DB updates, but the live socket state (or a cached engine) is stale until a full re-read.

## Enforced rules

Each architectural rule is checked by one tool. CI runs all of these on every
pull request (`.github/workflows/ci.yml`); run them locally before pushing.

| Rule                                                                                               | Checked by                                                                                                  | Run                                                       |
| -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| A module imports only the kernel and itself; the core reaches a module only through its entry      | ESLint `no-restricted-imports` (`moduleBlock`, `MODULE_ENTRY_ONLY`)                                         | `npm run lint`                                            |
| `services/`, `db/` and `lib/` never import the socket layer, hooks, contexts, components or `app/` | ESLint (`NO_UPWARD_IMPORTS`)                                                                                | `npm run lint`                                            |
| Routes, server pages and `socket/broadcast/` never import a socket handler                         | ESLint (`NO_SOCKET_HANDLERS`)                                                                               | `npm run lint`                                            |
| Services read and write only through named functions in `db/`                                      | ESLint (`SERVICES_NO_QUERIES`)                                                                              | `npm run lint`                                            |
| Browser code imports only types from `@/db`                                                        | ESLint (`CLIENT_DB_TYPES_ONLY`)                                                                             | `npm run lint`                                            |
| Browser code imports only types from other server code                                             | ESLint (`CLIENT_NO_SERVER_CODE`); the `server-only` marker also fails the build for the files that carry it | `npm run lint`, `npm run build`                           |
| Shared UI never imports `app/`                                                                     | ESLint (`SHARED_UI_NO_APP`)                                                                                 | `npm run lint`                                            |
| No runtime import cycles under `src/` (type-only imports are ignored)                              | `scripts/check-import-cycles.mjs` (esbuild's import graph)                                                  | `npm run check:cycles`                                    |
| Every schema change has its migration                                                              | `scripts/check-migrations.mjs` (`drizzle-kit generate` writes nothing)                                      | `npm run check:migrations`                                |
| No unused files, exports or dependencies                                                           | knip (`knip.json`)                                                                                          | `npm run knip`                                            |
| Every route `*Page` / `*Flow` component has a story                                                | `scripts/check-page-stories.mjs` (a shrinking allowlist)                                                    | `npm run check:page-stories`                              |
| Types, formatting                                                                                  | `tsc`, Prettier                                                                                             | `npm run typecheck`, `npm run format:check`               |
| 100% statement, branch, function and line coverage                                                 | Vitest thresholds (`vitest.config.mts`)                                                                     | `npm run coverage`                                        |
| Who may call each route and socket event                                                           | `route-access.int.test.ts`, `socket-access.int.test.ts`                                                     | `npm run coverage`                                        |
| Every story renders and passes its accessibility checks                                            | Storybook story tests (`a11y.test: "error"`)                                                                | nightly; locally `npx storybook tools test run --changed` |

A rule that cannot be checked by a tool (for example, that route files stay
thin) is a convention above; reviewers hold it.
