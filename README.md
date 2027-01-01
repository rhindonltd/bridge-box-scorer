# Bridge Box Scorer

A real-time scoring application for duplicate bridge clubs. Designed to run on a local "Bridge Box" device during club sessions, it allows directors to manage games and players to enter results at their tables.

## Features

- Create and manage duplicate bridge games: Pairs, Swiss Pairs, Teams and Swiss Teams
- Real-time score entry from player devices via WebSocket
- Multiple movement types: Mitchell, Howell, American Whist
- Live session timer with director controls
- Matchpoint, IMP, and Cross-IMP scoring
- Traveller sheets and leaderboard display
- EBU player database integration
- Director access held per game on the director's device, shareable with a co-director through a short code; device settings protected by an admin key

## Tech Stack

| Layer     | Technology                            |
| --------- | ------------------------------------- |
| Framework | Next.js 16 (App Router)               |
| UI        | React 19, Tailwind CSS 4              |
| Language  | TypeScript 7                          |
| Real-time | Socket.IO 4                           |
| Database  | SQLite (better-sqlite3) + Drizzle ORM |
| State     | SWR + Socket.IO push sync             |
| Testing   | Vitest, Playwright, Storybook 11      |

## Prerequisites

- **Node.js 26** (see `.nvmrc`)
- npm 10+

## Getting Started

```bash
# Use the correct Node version
nvm use

# Install dependencies
npm install

# Run the development server (Next.js + Socket.IO on port 3000)
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

## Scripts

| Command                      | Description                                               |
| ---------------------------- | --------------------------------------------------------- |
| `npm run dev`                | Start dev server (Next.js + Socket.IO, hot reload)        |
| `npm run build`              | Production build (runs migrations first)                  |
| `npm start`                  | Start production server                                   |
| `npm test`                   | Run unit tests (Vitest)                                   |
| `npm run coverage`           | Run tests with coverage report                            |
| `npm run journey:all`        | Run the Playwright journeys (build first; see Testing)    |
| `npm run lint`               | ESLint check                                              |
| `npm run typecheck`          | TypeScript check (`tsc --noEmit`)                         |
| `npm run format`             | Prettier format                                           |
| `npm run format:check`       | Prettier check (run by CI)                                |
| `npm run knip`               | Unused files, exports and dependencies (run by CI)        |
| `npm run storybook`          | Launch Storybook on port 6006                             |
| `npm run test:storybook`     | Run Storybook stories as tests (headless browser + a11y)  |
| `npm run check:page-stories` | Verify every route `*Page`/`*Flow` has a co-located story |

## Project Structure

```
bridge-box-scorer/
├── server.ts                  # Custom server: Next.js + Socket.IO
├── src/
│   ├── app/                   # Next.js App Router (pages + API routes)
│   ├── components/            # React components
│   ├── context/               # React Contexts (Game, Play, Timer, ...)
│   ├── db/                    # Drizzle ORM schemas, queries, actions
│   ├── hooks/                 # Custom React hooks
│   ├── lib/                   # Shared utilities (socket client, fetcher, API wrappers)
│   ├── model/                 # Pure domain types and logic (the kernel)
│   ├── modules/               # Pure domain modules: movement-catalog, scoring,
│   │                          #   swiss, rulings, play-flow, timer, seating,
│   │                          #   results-views, interchange
│   ├── services/              # Server-side application logic
│   └── socket/                # Socket.IO server (handlers, middleware)
├── tests/                     # Playwright E2E tests
└── .storybook/                # Storybook configuration
```

To find where a capability lives (creating a game, seating, play, scoring,
rulings, Swiss draws, the timer, export) and how a request travels through the
code, start with the [feature map](docs/feature-map.md). See
[`docs/architecture.md`](docs/architecture.md) for the full layout and
conventions, and [`src/modules/README.md`](src/modules/README.md) for the domain
modules and their boundaries (each module has its own README).

## Database

The app uses multiple SQLite databases:

- **game-index** — registry of all games
- **per-game databases** — one `.db` file per game (boards, players, results)
- **movements** — pre-seeded movement definitions
- **players** — EBU membership data
- **system** — login sessions, settings, club details and credentials

Database locations are configured via environment variables (see `.env`).

### Migrations

```bash
# Generate a migration (per database)
npm run generate_games_migration
npm run generate_game_index_migration
npm run generate_movements_migration
npm run generate_players_migration
npm run generate_system_migration

# Migrations run automatically on build (prebuild script)
```

## Real-Time Architecture

The app uses a custom server (`server.ts`) that runs both Next.js and Socket.IO on port 3000. Data flows through:

1. **HTTP** (read with SWR) is the source of truth for every screen
2. **Socket.IO** tells devices when something changed (`game:changed`), carrying no state
3. **`useLiveGameData`** reads again when its topics change, and on every reconnect

See the "Data flow" conventions in [`docs/architecture.md`](docs/architecture.md) for the full pattern.

## Testing

```bash
# Unit tests (co-located as *.test.ts alongside source)
npm test

# Unit tests in watch mode
npx vitest --project unit

# Integration tests only (real SQLite: databases, socket handlers, routes)
npx vitest run --project unit --project unit-node .int.test

# E2E journeys (Playwright). They start their OWN server on port 3100 against a
# throwaway data dir (.e2e-data, wiped each run), so they never touch your real
# data or the dev server. The server runs the production build, so build first:
npm run build
npm run journey:phone          # or journey:tablet / journey:all
# Keep one E2E server running between iterations (it is not rebuilt or wiped):
E2E_REUSE_SERVER=1 npm run journey:phone

# Storybook visual tests
npm run storybook

# Story tests in a headless browser (renders every story, runs a11y checks).
# Deliberately NOT part of `npm test` — it needs a browser and is slower.
npm run test:storybook

# Guardrail: fail if a route-level *Page/*Flow component has no co-located story.
npm run check:page-stories
```

> **CI.** `.github/workflows/ci.yml` runs on every pull request and push to `main`:
> lint, format check, knip, typecheck, the page-story check, the unit tests with the
> 100% coverage gate, a production build, and the Playwright smoke and API-contract
> specs against that build. `.github/workflows/nightly.yml` runs the full Playwright
> journeys and the Storybook story tests each night.
>
> `check:page-stories` uses a shrinking allowlist (`scripts/check-page-stories.mjs`,
> `KNOWN_MISSING`) so it baselines today's gaps and fails only on _new_ uncovered route
> components. Accessibility is enforced for every story (`a11y.test: "error"` in
> `.storybook/preview.tsx`); a story opts out with `parameters.a11y.test = "todo"`
> only for a known issue, with the reason in a comment.

### Coverage scope

`npm run coverage` reports coverage for the unit + integration suite only. A few
areas are deliberately excluded because they are not unit-testable (see the
`coverage.exclude` list in `vitest.config.mts`):

- **Type-only modules** — no runtime code to execute.
- **CLI entry scripts** (`src/scripts/**`) and the **custom-server bootstrap**
  (`src/socket/websocket.ts`) — entry points/wiring, exercised by running them.
- **Next.js route-entry files** (`page`/`layout`/`loading`/`error`/`not-found`
  under `src/app/**`) — only exercised by a running app, so they are the
  responsibility of the Playwright journey/E2E suite (`tests/`), not the unit
  report. Ordinary components under `src/app/**` are intentionally left in the
  report so genuine (unit-testable) gaps stay visible.

There is currently no automated source-level coverage report for the E2E suite;
the route-entry files above are considered "journey-covered" by the specs in
`tests/`.

## Environment Variables

Server-side variables are read in one place, `src/lib/config.ts`, which also holds
the defaults. A Bridge Box runs with none of them set. In development, set
`DATABASE_URL` and `DATABASE_GAMES_URL` (in `.env`) to keep data inside the project.

| Variable                    | Default                                          | Description                                                                                               |
| --------------------------- | ------------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`              | `/home/bridgebox/data`                           | Directory for the system, game-index, players and movements DBs                                           |
| `DATABASE_GAMES_URL`        | `/home/bridgebox/data/games`                     | Directory for the per-game databases                                                                      |
| `PORT`                      | `3000`                                           | Port the server listens on                                                                                |
| `HOST`                      | `0.0.0.0`                                        | Address the server binds to                                                                               |
| `LOG_LEVEL`                 | `info` (`silent` under tests)                    | Log level                                                                                                 |
| `WIFI_CONFIG_PATH`          | `/home/bridgebox/wifi.json`                      | File the box's WiFi watcher reads                                                                         |
| `CLOUD_SYNC_STATUS_PATH`    | `/home/bridgebox/cloud-sync-status.json`         | File the box's cloud-sync job writes its status to                                                        |
| `BRIDGEWEBS_KEY_PATH`       | `<DATABASE_URL>/bridgewebs-key.txt`              | Key file used to encrypt the stored BridgeWebs password                                                   |
| `EBU_API_BASE`              | `https://www.ebu.co.uk/members/api-3.1`          | EBU members API (override to point at a stand-in)                                                         |
| `EBU_PARSE_USEBIO_URL`      | EBU USEBIO 1.1 parser URL                        | EBU USEBIO parser (override to point at a stand-in)                                                       |
| `BRIDGEWEBS_API_BASE`       | `https://www.bridgewebs.com/cgi-bin/bwx/api.cgi` | BridgeWebs API (override to point at a stand-in)                                                          |
| `APP_COMMIT`                | none                                             | Deployed commit shown on `/healthz` (`GIT_COMMIT`, `SOURCE_COMMIT` and `VERCEL_GIT_COMMIT_SHA` also work) |
| `CAPTIVE_REDIRECT_PATHS`    | none                                             | Comma-separated captive-portal probe paths to redirect rather than accept                                 |
| `NEXT_PUBLIC_APP_URL`       | `http://localhost:3000`                          | App URL (socket client outside the browser, and CORS)                                                     |
| `NEXT_PUBLIC_BRIDGE_LOCALE` | `en-GB`                                          | Device locale (`en-GB` or `en-US`); sets regional terms                                                   |

## Deployment

The app is designed to run on a local Bridge Box device (Raspberry Pi or similar). In production:

```bash
npm run build
npm start
```

The custom server handles both HTTP (Next.js) and WebSocket (Socket.IO) traffic on a single port.
