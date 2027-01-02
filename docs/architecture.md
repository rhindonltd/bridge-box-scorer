# Architecture

How the code is laid out, the conventions it follows, and the tools that check
them. For what the product does, see the [README](../README.md); for where each
capability lives and how a request travels through the code, see the
[feature map](feature-map.md); for the pure domain modules and their
boundaries, see [`src/modules/README.md`](../src/modules/README.md).

## Project Structure

### Top level

```
server.ts                  # Custom server: boots Next.js + Socket.IO on one port
next.config.ts             # Next.js config (App Router, TS CLI flag)
drizzle.config.*.ts        # One Drizzle config per SQLite database
src/                       # Application source
tests/                     # Playwright E2E / journey tests
scripts/                   # Build/setup scripts and shims (TS6 link, `server-only` stubs)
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
- Data flow (default): server-owned state is read over HTTP with `useLiveGameData` (`src/hooks/use-live-game-data.ts`), and read again when the server announces it changed. After a change is committed, the server sends `game:changed` (`{ gameId, topics, sections? }`, no state) to the game's room through `notifyGameChanged` (`src/socket/broadcast/game-changed.ts`); the topics are `game`, `participants`, `schedule`, `entries` and `results`, and `sections` is named only when the change is known to touch just those sections. The hook reads again for its own topics (and, for one section's data, its own section; notifications within 100 ms share one request), and rejoins the game room and reads again on mount and on every reconnect. The lobby lists use `games:changed` (to every socket, no payload) through `useLobbyGames`. Route new real-time state through this pattern rather than ad-hoc socket listeners in components. The play flow follows the same rule: `followServer` (`@/modules/play-flow`) turns each fresh read of a seat's play state into the reducer's actions. Socket events remain for acknowledged commands, messages to one device (seat taken over, evicted, renumbered; director alerts and calls) and the timer. Topics, emitters and readers: `docs/design/realtime-plan-notes.md`. Reference tests: `src/socket/test/game-changed.int.test.ts`, `src/socket/test/realtime-topics.int.test.ts`.
- Socket listener hooks (`useSocketEvent`, `useFeatureSnapshot`) take no dependency list: they read the caller's handlers through `useEffectEvent`, so a handler always sees the latest props and state, and the listener re-subscribes only when the event (or, for a feature snapshot, the room's `params`) changes. New hooks should do the same rather than accept a `deps` array, which the lint rule cannot check.
- Data flow (socket-only screens): for state that lives only over Socket.IO (no HTTP resource), use a feature-scoped context provider that (a) requests its initial slice on mount — and on reconnect — via an acknowledged request event whose data is returned on the callback (e.g. `timer:requestState` → `{ success, data }`), then (b) applies live update events on top. Keep `game:join` a dumb room-join: it must not replay feature state. The bridge session timer is the one such screen (the accepted exception to the default pattern) (`src/context/TimerContext.tsx` + the `timer:requestState` handler). The timer's authority is the live engine in the process (`services/timer/engine-store.ts`); each change is saved to the game database (the `timer:<section>` metadata row) before it is pushed as a full snapshot (`timer:sync`) to the section's timer room only, never through `game:changed`. A snapshot request answers the engine's current state, `null` for "no timer" (which clears the screen) or a refusal (which keeps it). Removing a timer goes through `clearSectionTimer` (pending phase change, engine, saved state), which needs no socket server; work on an engine that was cleared meanwhile stops (`isCurrentEngine`). Finalising a game pauses its running timers (`pauseGameTimers`); reopening leaves them paused. A live timer cannot be replaced through the config route (409). A Swiss timer takes its round count from the section movement and records each accepted draw in its saved state (`drawnRound`); accepting a draw never interrupts a countdown (see `src/modules/timer/README.md`, "Swiss rounds"). Reference test: `src/socket/test/timer.real-stack.int.test.ts`.
- Data flow (results): the leaderboard, travellers, scorecards, round results and a board's hands follow the default pattern (topic `results`). HTTP is the source of truth: the score cache is keyed on the database's own change counters (`gameDataRevision`), never on notifications, and responses carry content ETags (`successWithETag`).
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
- SWR for HTTP data fetching, bridged to socket events for live updates
- Zod for validation
- bcrypt for admin-key hashing; xmlbuilder2 and csv-parse for data import/export

### Testing & quality

- Vitest, co-located as `*.test.ts(x)`; integration tests as `*.int.test.ts`. The file name picks the environment: `*.test.tsx` and `*.dom.test.ts` run in jsdom (`--project unit`), every other `*.test.ts` in Node (`--project unit-node`), which skips building a jsdom window per file. Both projects give each test file its own empty data directories (`vitest.data-dirs.ts`), so a test that reaches a database without setting one up never opens the appliance's data or another file's.
- An integration test uses real SQLite and, where devices matter, the real socket server: `src/socket/test/real-stack.ts` (the production `startSocketServer` with a started, or only created, game) and `timer-stack.ts` (the same with a live section timer). A test that builds a game's database by hand indexes it with `src/db/test/index-game.ts` rather than mocking `findGameById`. Tests that fake reads or writes to pick a branch are unit tests and are not named `.int`.
- API route tests (`src/app/api/**/route.test.ts`) run the real route against real SQLite through `src/db/test/route-fixture.ts` (import it first; it has helpers for a created, started or finalised game). Mock only the outside world: the OS (`child_process`, `nmcli`, the WiFi helpers) and network clients (`lib/bridgewebs/client`, `lib/ebu/client`). To reach an error path, use a pass-through mock (`importOriginal`) of one function and make it fail once.
- Who may call each API route and socket event is listed in `src/app/api/route-access.int.test.ts` and `src/socket/socket-access.int.test.ts`. A new route method or socket event fails those tests until it is added there with its access level.
- Coverage gate: 100% statements, branches, functions and lines (`npm run coverage`), route handlers included. Mark only genuinely unreachable code `/* v8 ignore … -- <reason> */`.
- Playwright for E2E / journey tests in `tests/`
- Storybook 11 for component development and visual tests
- ESLint (`eslint-config-next`) and Prettier for lint/format

### Common commands

```bash
# Development (Next.js + Socket.IO, hot reload)
npm run dev

# Production build (runs DB migrations first via prebuild) and start
npm run build
npm start

# Unit tests
npm test
npx vitest --project unit-node     # watch the Node tests
npx vitest --project unit          # watch the jsdom (component) tests
npm run coverage                   # with coverage report

# E2E / journeys (run `npm run build` first; Playwright starts its own server
# on port 3100 against a throwaway .e2e-data dir, wiped each run)
npm run journey:phone
npm run journey:tablet
npm run journey:all
npm run e2e_ui                     # Playwright UI mode

# Lint & format
npm run lint
npm run format
npm run format:check              # what CI runs; fails on unformatted files
npm run knip                      # unused files, exports, dependencies (CI)

# Storybook
npm run storybook                  # dev server on port 6006
npm run build-storybook
```

### Database migrations

Each SQLite database has its own Drizzle config and migration scripts. Migrations run automatically on `build` (prebuild). To manage manually:

```bash
npm run generate_<db>_migration   # e.g. generate_movements_migration
npm run run_<db>_migration        # e.g. run_movements_migration
```

Databases: `game-index`, per-game `games`, `movements`, `players`, `system`.

### Conventions & gotchas

- Prefer the `@/*` import alias over long relative paths.
- Don't export what nothing outside the file uses: CI runs knip (`knip.json`) and fails on unused files, exports and dependencies. A table's row types stay exported, tagged `@public`. Scripts run by hand live in `scripts/` or `src/scripts/`, which knip treats as entry points.
- Screens call the app's own API through `apiRequest` / `apiDownload` in `src/lib/client/api-request.ts`, not `fetch`: it sends the director or admin token, turns refusals and network failures into an `ApiError` whose message is safe to show (`userMessage(err)`), and clears an ended admin session.
- `any` is disallowed except in test files, mock factories, Storybook decorators, and `src/socket/test/**`.
- Layering is enforced by ESLint: `services/`, `db/` and `lib/` must not import `@/socket/*` (except `socket-events` and `socket-response`), hooks, contexts, components or `app/`; a service that needs to broadcast takes a callback from its caller. Route handlers, server pages and `socket/broadcast/` must not import `@/socket/handlers/*`: the two entry points share services and the notification layer, never each other. Client code (`components/`, `context/`, `hooks/`, `swr/`, `lib/` outside `lib/api/`, and `app/` outside route handlers, `page.tsx` and `layout.tsx`) may import only types from `@/db` (`import type`). Shared UI (`components/`, `context/`, `hooks/`, `swr/`) may not import `app/`.
- Database access: each database's `getDb()` (and `requireGameDb`) is synchronous, like better-sqlite3 under it. The queries and actions in `src/db/<db>/` return promises. Services never query directly: ESLint stops `services/` importing `drizzle-orm` or the table and schema modules except for types (`import type`), so a new read or write goes in `src/db/` as a named function.
- TypeScript 7 lacks the compiler API Next.js expects; `next.config.ts` sets `useTypeScriptCli: true` and there is a TS6 shim (`scripts/link-ts6.mjs` postinstall). Do not remove these.
- Do not commit or read secrets from `.env`; database directories are configured via env vars (`DATABASE_URL`, `DATABASE_GAMES_URL`, `NEXT_PUBLIC_APP_URL`).
- **Cross-bundle server singletons must live on `globalThis`.** The app ships as two separate bundles that each get their own copy of every module: the custom server (`server.ts` → esbuild `dist/server.js`, which owns Socket.IO and the timer machinery) and the Next.js route handlers (`next build` → `.next/server`, which run API routes). A module-level `let`/`const` therefore exists once _per bundle_, so state written by a route handler is invisible to the socket server and vice versa (and dev-mode HMR also wipes module state). Any in-process server state shared between HTTP routes and the socket server MUST be stored on `globalThis` behind a namespaced key (`__bridgeBox*`). Existing examples: the Socket.IO server (held by `src/socket/io.ts`, read with `getIO()`; started by `startSocketServer` in `src/socket/websocket.ts`), the in-memory timer engine store (`src/services/timer/engine-store.ts`), the phase scheduler (`src/services/timer/scheduler.ts`), and the SQLite connections (`src/db/open-database.ts`: one connection per database file, shared by both bundles; each bundle keeps only its own Drizzle wrapper around it, reused while the connection is open). This works because the appliance runs a single self-hosted process; it would not share state across a multi-instance/serverless deployment. Symptom when you get this wrong: an HTTP mutation succeeds and the DB updates, but the live socket state (or a cached engine) is stale until a full re-read.
