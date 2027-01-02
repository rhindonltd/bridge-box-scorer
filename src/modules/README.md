# Modules

`src/modules/` holds the app's domain logic: movements, the Swiss draw,
rulings, scoring, results tables, file formats, the timer, the player's flow
and the start-of-game seat check. Each module takes plain data and returns
plain data. The rest of the app (the core: route handlers, socket handlers,
services, database code, hooks and components) reads and writes data, checks
access, calls a module and broadcasts the result. The core holds no scoring,
draw or ruling rules of its own.

This page covers the rules every module follows. Each module's own README
documents its API, the bridge rules it implements, its internals and its
tests.

## The modules

| Module                                         | What it does                                                                                                                                                                                 | Entry points                                                                                   |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| [movement-catalog](movement-catalog/README.md) | Every movement fixed before play (Mitchell variants, Howell, American Whist and the teams movements), recommendations, previews, and planning a movement for the start. Owns `movements.db`. | `@/modules/movement-catalog` (browser-safe), `@/modules/movement-catalog/server` (server-only) |
| [swiss](swiss/README.md)                       | The Swiss Pairs and Swiss Teams round-by-round draw, director edits, round plans and EBU §3.5 mismatch detection.                                                                            | `@/modules/swiss`                                                                              |
| [seating](seating/README.md)                   | Whether the seated pairs or teams let a game start, and combining a game's sections all-or-nothing.                                                                                          | `@/modules/seating`                                                                            |
| [play-flow](play-flow/README.md)               | The player's side of a session: the pair's schedule, where a seat is in it, dual-side result confirmation and the screen flow.                                                               | `@/modules/play-flow`                                                                          |
| [rulings](rulings/README.md)                   | Every rewrite applied before scoring (handovers, seat swaps, absences, standings), and who holds a seat after a §2.4.7 handover.                                                             | `@/modules/rulings`                                                                            |
| [scoring](scoring/README.md)                   | Per-board scores (matchpoints, IMPs, Cross-IMPs), Swiss VPs, teams scoring and whole-event standings. Returns numbers only.                                                                  | `@/modules/scoring`                                                                            |
| [results-views](results-views/README.md)       | Turns scoring's numbers into `ScoreTable`s: traveller, leaderboard, scorecard and teams board result.                                                                                        | `@/modules/results-views`                                                                      |
| [interchange](interchange/README.md)           | File formats: writes USEBIO 1.2 results files, and writes and parses PBN deal files. Scores nothing.                                                                                         | `@/modules/interchange` (PBN, browser-safe), `@/modules/interchange/usebio` (server-side)      |
| [timer](timer/README.md)                       | The session timer's state, its play/move/break engine, break scheduling and what a timer screen shows.                                                                                       | `@/modules/timer`                                                                              |

The shared kernel, `src/model`, sits below every module. It holds the plain
types and codecs that modules and the core exchange (rows, the movement plan,
event classification, deals, artificial scores), and the few rules several
modules share: board vulnerability (`vulnerability.ts`), which board statuses
finalise a board or are not played at a table (`game-types.ts`), and the fixed
teams movements' team counts and round count
(`selected-movement/fixed-teams-specs.ts`).

## How they depend on each other

```mermaid
graph TD
  Core["Core: routes, socket handlers, services, db, hooks, components"]
  Kernel["Kernel: src/model"]
  Core --> Catalog[movement-catalog] & Swiss[swiss] & Seating[seating] & Play[play-flow]
  Core --> Rulings[rulings] & Scoring[scoring] & Views[results-views] & Interchange[interchange] & Timer[timer]
  Views -->|types only| Scoring
  Catalog & Swiss & Seating & Play & Rulings & Scoring & Views & Interchange & Timer --> Kernel
```

A typical results read goes through several modules, with the core passing
data between them. For the leaderboard, a service reads the game's rows from
the database, `applyRulings` (rulings) rewrites them, `scoreEvent` (scoring)
turns them into standings, and the browser lays the standings out with
`leaderboardViews` (results-views). The USEBIO export takes the same standings
to `interchange/usebio` instead.

## Rules every module follows

1. **One entry point per side.** Code outside a module imports only its entry:
   `@/modules/<name>`, plus `@/modules/movement-catalog/server` and
   `@/modules/interchange/usebio`. An entry re-exports what callers need. A
   module's internal files are private.
2. **Modules depend on the kernel, not on each other.** A module may import
   `@/model` and its own files. The one exception is results-views, which may
   import scoring's types (`import type` only), because it lays out scoring's
   output.
3. **Modules are pure.** A module does not import React, Next.js, Socket.IO,
   Drizzle, `better-sqlite3`, `fs`, `node:*`, `child_process` or `server-only`,
   and nothing under `@/db`, `@/services`, `@/socket`, `@/hooks` or `@/app`. It
   holds no module-level state and starts no timers. The one exception is the
   movement catalog's `server.ts` and `storage/`, which own `movements.db` and
   the movement library files; `server.ts` starts with `import "server-only"`.
4. **In-process state stays in the core.** State shared between the custom
   server bundle and the Next.js route handlers must live on `globalThis` (see
   the cross-bundle rule in `docs/architecture.md`). Examples are the timer
   engine store and phase scheduler in `src/services/timer/`. A module provides
   the logic that such state runs on, such as the timer's `BridgeTimerEngine`.
5. **Inside a module, imports never climb out.** Files import each other with
   `./…` or `@/modules/<self>/…`, never `../`, so a relative path cannot escape
   the boundary.

Pure modules can be used in the browser as well as on the server. For
example, the Import PBN page parses a file in the browser with
`@/modules/interchange`, and the results screens build their tables with
`@/modules/results-views`.

## How the rules are enforced

The rules above are `no-restricted-imports` blocks in
[`eslint.config.mjs`](../../eslint.config.mjs), so `npm run lint` fails on a
breach:

- `moduleBlock(name, options)` builds the block for one module: no framework
  or I/O imports, no imports beyond `@/model` and the module itself, and no
  `../`. Its options cover the exceptions: `allowTypesFrom` (results-views
  reading scoring's types), `io` and `allowPatterns` (the catalog's server
  side, which may open its database through `@/db/open-database`), and
  `extraPatterns` (the catalog's pure side may not import `server.ts` or
  `storage/`).
- `MODULE_ENTRY_ONLY` stops the core importing a module's internal files.
- The kernel has its own block: it may import only itself.

Unit and integration tests (`*.test.ts(x)`, `*.int.test.ts`) are exempt, so a
test can drive an internal file directly. Two gaps are accepted: dynamic
`import()` calls are not checked, and import cycles are not detected.

## Working in a module

- **Tests.** Tests sit beside the code they test (`name.ts`, `name.test.ts`).
  Run one module's tests with
  `npx vitest --project unit-node run src/modules/<name>`. The repo enforces 100%
  coverage, so new code needs tests that reach every branch.
- **Changing the API.** Export new functions and types from the entry, not
  from an internal path, and update the module's README in the same change.
- **Adding a module.**
  1. Create `src/modules/<name>/index.ts` with a header comment saying what
     the module does and what it leaves to the core.
  2. Add `moduleBlock("<name>")` to `eslint.config.mjs`.
  3. Write `src/modules/<name>/README.md` with the same sections as the
     others: entry points, how it fits, API, rules, internals, tests, and
     changing the module.
  4. Add a row to the table above and a line to the `modules/` entry in
     `docs/architecture.md`.
