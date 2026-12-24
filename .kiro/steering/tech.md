# Tech Stack

## Runtime & tooling

- Node.js 26.11.1 (pinned in `.nvmrc`; run `nvm use`)
- npm as the package manager (`package-lock.json`)
- TypeScript in `strict` mode; path alias `@/*` maps to `src/*`
- Custom server (`server.ts`) runs Next.js and Socket.IO together on one port, launched via `tsx`

## Frameworks & libraries

- Next.js 16 (App Router) with React 19
- Tailwind CSS 4 for styling; Headless UI + lucide-react for UI primitives
- Socket.IO 4 (`socket.io` / `socket.io-client`) for real-time transport
- Drizzle ORM over SQLite (`better-sqlite3`); multiple databases (see `drizzle.config.*.ts`)
- SWR for HTTP data fetching, bridged to socket events for live updates
- Zod for validation
- bcrypt for admin-key hashing; xmlbuilder2 and csv-parse for data import/export

## Testing & quality

- Vitest for unit tests (jsdom, `--project unit`), co-located as `*.test.ts(x)`; integration tests as `*.int.test.ts`
- API route tests (`src/app/api/**/route.test.ts`, `--project unit-node`) run the real route against real SQLite through `src/db/test/route-fixture.ts` (import it first; it has helpers for a created, started or finalised game). Mock only the outside world: the OS (`child_process`, `nmcli`, the WiFi helpers) and network clients (`lib/bridgewebs/client`, `lib/ebu/client`). To reach an error path, use a pass-through mock (`importOriginal`) of one function and make it fail once.
- Who may call each API route and socket event is listed in `src/app/api/route-access.int.test.ts` and `src/socket/socket-access.int.test.ts`. A new route method or socket event fails those tests until it is added there with its access level.
- Coverage gate: 100% statements, branches, functions and lines (`npm run coverage`), route handlers included. Mark only genuinely unreachable code `/* v8 ignore … -- <reason> */`.
- Playwright for E2E / journey tests in `tests/`
- Storybook 11 for component development and visual tests
- ESLint (`eslint-config-next`) and Prettier for lint/format

## Common commands

```bash
# Development (Next.js + Socket.IO, hot reload)
npm run dev

# Production build (runs DB migrations first via prebuild) and start
npm run build
npm start

# Unit tests
npm test
npx vitest --project unit          # watch mode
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

## Database migrations

Each SQLite database has its own Drizzle config and migration scripts. Migrations run automatically on `build` (prebuild). To manage manually:

```bash
npm run generate_<db>_migration   # e.g. generate_movements_migration
npm run run_<db>_migration        # e.g. run_movements_migration
```

Databases: `game-index`, per-game `games`, `movements`, `players`, `system`.

## Conventions & gotchas

- Prefer the `@/*` import alias over long relative paths.
- Don't export what nothing outside the file uses: CI runs knip (`knip.json`) and fails on unused files, exports and dependencies. A table's row types stay exported, tagged `@public`. Scripts run by hand live in `scripts/` or `src/scripts/`, which knip treats as entry points.
- Screens call the app's own API through `apiRequest` / `apiDownload` in `src/lib/client/api-request.ts`, not `fetch`: it sends the director or admin token, turns refusals and network failures into an `ApiError` whose message is safe to show (`userMessage(err)`), and clears an ended admin session.
- `any` is disallowed except in test files, mock factories, Storybook decorators, and `src/socket/test/**`.
- Layering is enforced by ESLint: `services/`, `db/` and `lib/` must not import `@/socket/*` (except `socket-events` and `socket-response`), hooks, contexts, components or `app/`; a service that needs to broadcast takes a callback from its caller. Client code (`components/`, `context/`, `hooks/`, `swr/`, `lib/` outside `lib/api/`, and `app/` outside route handlers, `page.tsx` and `layout.tsx`) may import only types from `@/db` (`import type`).
- TypeScript 7 lacks the compiler API Next.js expects; `next.config.ts` sets `useTypeScriptCli: true` and there is a TS6 shim (`scripts/link-ts6.mjs` postinstall). Do not remove these.
- Do not commit or read secrets from `.env`; database directories are configured via env vars (`DATABASE_URL`, `DATABASE_GAMES_URL`, `NEXT_PUBLIC_APP_URL`).
- **Cross-bundle server singletons must live on `globalThis`.** The app ships as two separate bundles that each get their own copy of every module: the custom server (`server.ts` → esbuild `dist/server.js`, which owns Socket.IO and the timer machinery) and the Next.js route handlers (`next build` → `.next/server`, which run API routes). A module-level `let`/`const` therefore exists once _per bundle_, so state written by a route handler is invisible to the socket server and vice versa (and dev-mode HMR also wipes module state). Any in-process server state shared between HTTP routes and the socket server MUST be stored on `globalThis` behind a namespaced key (`__bridgeBox*`). Existing examples: the Socket.IO server (`src/socket/websocket.ts`, `getIO()`), the in-memory timer engine store (`src/services/timer/game-store.ts`), the phase scheduler (`src/services/timer/scheduler.ts`), and the SQLite connections (`src/db/open-database.ts`: one connection per database file, shared by both bundles; each bundle keeps only its own Drizzle wrapper around it, reused while the connection is open). This works because the appliance runs a single self-hosted process; it would not share state across a multi-instance/serverless deployment. Symptom when you get this wrong: an HTTP mutation succeeds and the DB updates, but the live socket state (or a cached engine) is stale until a full re-read.
