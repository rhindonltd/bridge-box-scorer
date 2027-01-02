# Project status

The state of the code after the architecture refactoring (Tasks 1 to 15, late
2026 to early 2027): what each task did, the decisions later work must keep,
the deliberate exceptions, and what is still open. It is a handover, not a
manual. The architecture itself is described in:

- [Architecture](architecture.md): layout, conventions, where UI code goes, the enforced rules
- [Feature map](feature-map.md): where each capability lives
- [Real-time updates](realtime.md): notifications, reconnecting, the cache, the timer
- [`src/modules/README.md`](../src/modules/README.md) and each module's README: the bridge rules
- [`src/db/README.md`](../src/db/README.md): the databases and migrations
- [Deployment and operations](durability-and-operations.md): running the appliance

Update this page when a limitation is fixed or a new one is accepted.

## The tasks

The plan itself was kept outside the repository. Tasks 3 and 5 to 15 are named
in the code and docs; for Tasks 1, 2 and 4 the repository records the work
(in the first commit below) but not where each task's boundary was.

| Task | Outcome                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Commit                               |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| 1–5  | A results benchmark and its baseline (`npm run bench:results`); the proposal to move `website/` to its own repository (not acted on); the results screens read over HTTP (leaderboard, traveller, round results, scorecard, hands) with participant access; result entry, reconciliation and confirmation in one transaction, with notifications only after the commit (Task 3); the scorecard reads every board in one pass, pinned by 20 golden scenarios (Task 5); the real-stack socket harness | `e4bcb94e`                           |
| 6    | One score cache, keyed on the databases' own change counters (`gameDataRevision`), and content ETags on the results routes                                                                                                                                                                                                                                                                                                                                                                          | `f5d5e633`                           |
| 7    | Results screens follow "notify, then read": `game:changed` names a topic and the screen reads again                                                                                                                                                                                                                                                                                                                                                                                                 | `685275ac`                           |
| 8    | Every other screen moved to the same rule; the state-carrying events and rooms it replaced were removed                                                                                                                                                                                                                                                                                                                                                                                             | `d088f613`                           |
| 9    | The timer kept as the one snapshot exception, with its lifecycle fixed: clearing, finalising, reconnecting, refusing to replace a live timer, the engine store's await gaps. Follow-ups: the Swiss timer (breaks, `awaitingDraw`, `finished`, projected end times) and its screens                                                                                                                                                                                                                  | `5a2f84f9`, `b58d1b28`               |
| 10   | Tests on the real stack instead of mocks; the file name picks Node or jsdom; each test file gets its own data directories. Follow-ups: a failed timer save puts the timer back to what is saved; a Swiss timer catches up with the draws from the boards (`reconcileDrawnRound`)                                                                                                                                                                                                                    | `02ea68ef`                           |
| 11   | Targeted renames and the [feature map](feature-map.md)                                                                                                                                                                                                                                                                                                                                                                                                                                              | `c0f1a609`                           |
| 12   | Server code grouped by domain: `db/<database>/`, `services/<domain>/`, `socket/handlers/<area>/`, `socket/broadcast/`; the socket server held in `socket/io.ts`, which removed a 34-file import cycle; routes and the notification layer may not import socket handlers                                                                                                                                                                                                                             | `e1d252a0`                           |
| 13   | Each domain rule in one place: vulnerability, the finalising and not-played board statuses, whether a board needs a result, round counts, team counts, Swiss pair ids and stationary lists, who has played a board, Butler IMPs                                                                                                                                                                                                                                                                     | `b3b92253`                           |
| 14   | UI code placed by who uses it (one screen, one area, several areas); shared UI may not import `app/`                                                                                                                                                                                                                                                                                                                                                                                                | `f2400016`                           |
| 15   | This documentation set; the import-cycle, migration and client/server boundary checks in CI                                                                                                                                                                                                                                                                                                                                                                                                         | not committed at the time of writing |

## Decisions to keep

- **Notify, then read.** Server-owned state reaches a screen over HTTP; a
  socket notification only says what to read again. Never add socket events
  that carry state for a screen. ([Real-time updates](realtime.md))
- **Post-commit notifications.** Nothing is sent before the write commits.
- **One score cache,** keyed on the database, never on notifications.
- **Single process.** State shared by the HTTP routes and the socket server
  lives on `globalThis` in one process. The app does not support more than one
  instance.
- **Layers.** Routes and socket handlers are entry points that call services;
  services call modules and `db/`; modules are pure and import only the kernel
  (`src/model`). Dependencies point down; the [enforced rules](architecture.md#enforced-rules)
  check it.
- **One authority per rule.** The domain rules Task 13 consolidated each have
  one implementation; add to it rather than writing a second.
- **UI placement** as in [Architecture → Conventions](architecture.md#conventions).
- **Hands** are shown only to the director and to a pair that has played the
  board, and never in a traveller payload.
- **The accepted Swiss draw is the authority** for the rounds drawn; the
  timer's `drawnRound` is a copy that catches up from the boards.

## Deliberate exceptions (not unfinished work)

| Exception                                                                                                                                                                                                                  | Why                                                                                                                                               |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| The session timer is pushed as a snapshot (`timer:sync`)                                                                                                                                                                   | It changes by itself, must reach every screen within a second, and is the same for everyone ([why](realtime.md#the-timer-the-snapshot-exception)) |
| One-off socket messages to one device (seat taken over, evicted, renumbered; director alerts and calls)                                                                                                                    | They are events for one device, not shared state                                                                                                  |
| Operational names keep the plural: `DATABASE_GAMES_URL`, `drizzle/games`, `drizzle.config.games.ts`, `*_games_migration`                                                                                                   | Renaming them would break deployed boxes and scripts; the source folder is `db/game/`                                                             |
| Socket event names and URLs were not renamed                                                                                                                                                                               | They are public APIs                                                                                                                              |
| Similar-looking scoring rules left separate: cross-IMPs summed vs averaged; the Swiss VP scorers that skip only `SIT_OUT`; the Teams round gate counting `SIT_OUT` as complete; `isBoardEntered` vs the finalised statuses | They answer different questions; see the module READMEs                                                                                           |
| Four route components without a story (`KNOWN_MISSING` in `scripts/check-page-stories.mjs`)                                                                                                                                | Thin containers whose children are storied; the list can only shrink                                                                              |
| Route-entry files (`page`, `layout`, …) excluded from unit coverage                                                                                                                                                        | Only a running app exercises them; the Playwright journeys cover them                                                                             |
| `context/AssignmentContext.tsx` is used only by the play screens but stays in `context/`                                                                                                                                   | `context/` is the screen-state layer the real-time docs point to                                                                                  |

## Known limitations

- A seat renumbered or evicted while its device was offline is not recovered
  on reconnect ([details](realtime.md#reconnecting)).
- A screen with several live reads joins the game room several times, and a
  seat can read its play state twice for one `game` notification.
- The timer's remaining risks: best-effort pausing at the finalise, a one-await
  window for a director command during a finalise, clock offset without
  latency, no promotion without a socket server, a generic error after a
  failed save ([details](realtime.md#known-timer-risks)).
- Migrations are forward only; rolling back needs the earlier build and a
  backup of the data ([details](durability-and-operations.md#updates-and-rollback)).
- `power cut` + `synchronous = NORMAL`: the last transactions before a cut may
  be rolled back (the database stays consistent).
- Whether everyone may see the hands after a session is an open policy
  question; only the PBN download does so, after the finalise.

## Outstanding validation

Nothing has been measured or soak-tested on a Bridge Box. Every timing figure
in the docs is from a development machine (Apple M2). The list of checks to
run on the appliance, and the provisioning details to confirm (process
manager, backup schedule, watchdog interval, movement library seeding), is in
[Deployment and operations → Outstanding checks](durability-and-operations.md#outstanding-checks-on-a-bridge-box).

## Technical debt

- **Size and complexity warnings.** `npm run lint` reports 28 warnings (13
  functions over 150 lines, 11 over complexity 20, 1 file over the line
  limit, 1 nesting depth, 2 unused variables). They are warnings by design, a
  budget to work down, not errors.
- **Storybook docgen.** Storybook 11 cannot read component types with
  TypeScript 7 and falls back to `react-docgen`, which Storybook 12 removes.
  Before upgrading Storybook, install TypeScript 6 beside 7 as its startup
  message describes.
- **Flaky tests.** `teams-movement-play.int.test.ts` can hit its 20 s timeout
  on a loaded machine, and a traveller check in `swiss-teams.journey.ts`
  occasionally fails. Both pass on a re-run (CI retries Playwright twice).
- **Code comments name both PM2 and systemd** (`server.ts`,
  `src/db/resolve-migrations-folder.ts`) until the process manager is confirmed.
- **`components/game/`** mixes director chrome with seat views; folders such as
  `create/movements/` look like routes but have no `page.tsx`. Both were left as
  they are in Task 14.
- **Design records** in `docs/design/` and `docs/swiss-teams-triples-design.md`
  record decisions at the time they were made; their file paths were updated in
  Task 15, but their descriptions of code are not kept current. Read the module
  READMEs for the current rules.
