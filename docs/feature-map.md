# Feature map

Where each capability of Bridge Box Scorer lives, and how a request travels
through the code. Read this to find your way in; read
[`architecture.md`](architecture.md) for the conventions and rules, and
[`src/modules/README.md`](../src/modules/README.md) and each module's README for
the bridge rules.

Paths are under `src/` unless they start with another top-level folder.
`[gameId]` and the like are Next.js route segments.

## The layers, in the order a request passes them

| Layer         | Where                                                  | What it does                                                                                                                                                             |
| ------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Screens       | `app/**/page.tsx` and the components beside them       | One folder per screen, with the components and hooks only it uses. `app/game/[gameId]/` holds one game: `create` (setup), `join`, `play`, `manage`, `display`, `export`. |
| Shared UI     | `components/<area>/`                                   | Components used by screens in more than one area (`common/` for the basics, `lobby/`, `game/`, `sections/`, `timer/`, `results/`, …). Never imports `app/`.              |
| Live reads    | `hooks/use-live-game-data.ts`, `swr/swr-keys.ts`       | Reads server state over HTTP and reads it again when `game:changed` names a topic the screen depends on.                                                                 |
| Screen state  | `context/`, `hooks/`                                   | Per-feature providers (`GameContext`, `TimerContext`, …) and hooks.                                                                                                      |
| Client calls  | `lib/client/<area>.ts`                                 | Every call to the server, one file per area (`game`, `seats`, `sections`, `timer`, `swiss`, …), over `api-request.ts` or `socket.ts`.                                    |
| HTTP entry    | `app/api/**/route.ts`, wrapped by `lib/api/*-route.ts` | Validates, checks access (director, admin, player), calls a service, answers `success()` / `failure()`, then notifies.                                                   |
| Socket entry  | `socket/handlers/<area>/`, `socket/middleware/`        | One file per event, registered by `socket/websocket.ts` (`startSocketServer`) through `handler-wrapper.ts`.                                                              |
| Notifications | `socket/broadcast/`                                    | What routes and handlers send after a write: `game:changed`, `games:changed`, director alerts and calls, timer pushes.                                                   |
| Services      | `services/<domain>/`                                   | The work behind an entry: read, call a module, write. Shared by routes and handlers.                                                                                     |
| Domain rules  | `modules/<name>/`, kernel `model/`                     | Pure bridge logic: movements, Swiss draw, seating check, play flow, rulings, scoring, results tables, file formats, timer.                                               |
| Data          | `db/<database>/{queries,actions,tables}`               | Named reads and writes per SQLite database (below).                                                                                                                      |

The databases (`db/`): `game-index` (the list of games and their settings),
`game` (one file per game: sections, seating, boards, results, timer state),
`system` (login sessions, share codes, club, settings, credentials), `players`
(the EBU member directory), and `movements.db`, owned by
`modules/movement-catalog/storage/`.

The process: `server.ts` starts Next.js and the socket server on one port. It
runs as two bundles (the custom server and the Next.js route handlers); state
they share lives on `globalThis` (the socket server, the timer engines and
their scheduler, the SQLite connections). See "Cross-bundle server singletons"
in `architecture.md`.

## The two ways in, and how screens stay live

- **An HTTP request** (most reads and director setup): screen → `lib/client/<area>.ts`
  → `app/api/.../route.ts` → a service → `db/` → the route answers, then
  `notifyGameChanged` (`socket/broadcast/game-changed.ts`) tells the game's room
  which topics changed (`game`, `participants`, `schedule`, `entries`,
  `results`).
- **A socket event** (what happens at the table, and director commands that
  must be acknowledged): screen → `lib/client/<area>.ts` → `socket/handlers/...`
  → a service or `db/` action → acknowledgement, then the same notification.
- **Staying live:** a screen reads with `useLiveGameData(key, { topics })`;
  when `game:changed` names one of its topics it reads again over HTTP, and it
  rejoins and reads again on every reconnect. The game lists read again on
  `games:changed` (`components/lobby/use-lobby-games.ts`). The timer is the one
  exception: it is pushed as a snapshot (`timer:sync`). The topics, who reads
  what, the score cache and the timer lifecycle are in
  [Real-time updates](realtime.md).

## Capabilities

### Create and set up a game

- **Screens:** `app/create/` (Create Game: new, or carry on with one not started),
  `app/game/[gameId]/create/` (`SetupGamePage`: event details, Tables,
  Movements, Timer, Start).
- **Create:** `lib/client/game.ts` `createGame` → `POST app/api/games/route.ts`
  → `services/setup/create-game-service.ts`: the game-index row
  (`db/game-index/actions/create-game.ts`), the game's own database
  (`db/game/actions/create-game-db.ts`) and the creator's director session.
- **Sections and tables:** `lib/client/sections.ts` → `app/api/games/[gameId]/sections/**`
  → `db/game/actions/` (`create-section`, `split-section`,
  `update-section-tables`, …); the game list's table count follows
  (`services/setup/game-table-count.ts`).
- **Movement choice:** `app/api/movements/**` lists what fits
  (`modules/movement-catalog`, server entry); the choice is saved per section
  by `app/api/games/[gameId]/sections/[section]/movement/route.ts`. Changing it
  removes the section's timer (`socket/broadcast/reset-timer-if-movement-changed.ts`).
- **Timer setup:** see [The session timer](#the-session-timer).

### Seat the players

- **Screens:** `app/join/` (pick a game), `app/game/[gameId]/join/` (pick a
  seat, enter names); director view `app/game/[gameId]/manage/pairs|teams/`.
- **Taking a seat:** `lib/client/seats.ts` `createParticipant` → socket
  `game:createParticipant` → `socket/handlers/game/create-participant/`
  → `db/game/actions/create-pair-with-players.ts`. The device keeps a player
  token (`lib/client/player-token.ts`).
- **Moving a seat:** another device (`game:createSeatTransfer`,
  `game:claimSeatTransfer`, `socket/handlers/game/seat-transfer/`), the same
  device (`game:handoverSameDevice`, rules in `modules/rulings`), leaving
  (`game:leaveTable`), watching for a takeover (`game:watchSeat`).
- **Late and absent pairs:** expected-late seats
  (`app/api/games/[gameId]/expected-late-seats`, `game:setSeatExpectedLate`),
  withdrawals (`game:withdrawPair` for a player;
  `app/api/games/[gameId]/participants/[seat]` and `lib/client/participants.ts`,
  `standings.ts` for the director), absences and substitutions
  (`app/api/games/[gameId]/absences`, `substitutions`).

### Start the game

- **Screen:** `app/game/[gameId]/create/StartGameScreen.tsx`; the check it shows
  comes from `app/api/games/[gameId]/start-check`.
- **Start:** `lib/client/game.ts` `startGame` → `app/api/games/[gameId]/start/route.ts`
  → `services/setup/start-game-service.ts`: the seat check (`modules/seating`), the
  plan (`modules/movement-catalog` `planMovement`, or Swiss round 1 from
  `modules/swiss`), the board write (`services/setup/materialize-movement.ts`,
  `materialize-swiss-round.ts`, `materialize-swiss-teams-round.ts`, all Swiss
  rounds through `services/swiss/append-round.ts`). The route then promotes each
  configured timer (`services/timer/promote-timer.ts`).

### Play a board and enter the result

- **Screens:** `app/game/[gameId]/play/[initialSeat]/`: `PlayPage` and
  `PlayStateRouter` pick the screen for where the seat is (round info, move,
  contract entry, waiting, sit-out, results, game complete).
- **Where the seat is:** `app/game/[gameId]/play/[initialSeat]/use-play-flow.ts` runs `playReducer`
  (`modules/play-flow`) over the seat's position, read from
  `app/api/games/[gameId]/play-state/[seat]` → `services/play/resolve-play-state.ts`
  → `services/play/schedule-service.ts`.
- **Entering a result:** `ContractWizard` → `app/game/[gameId]/play/[initialSeat]/use-play-flow.ts` → socket
  `game:submitResult` →
  `socket/handlers/game/submit-result/` → `db/game/actions/record-result-entry.ts`,
  which records this side's entry and, in the same transaction, confirms the
  board when both sides agree (`reconcileSubmissions`, `modules/play-flow`) or
  records a clash. Then `game:changed` (`entries`, `results`).
- **Hands:** a seat enters the deal it played (`deal:submit`, sent by
  `app/game/[gameId]/play/[initialSeat]/use-play-flow.ts`) and reads a board's hands from
  `app/api/games/[gameId]/boards/[boardNumber]/deal` (who may see them:
  `services/play/deal-access.ts` reads the rows, `hasPlayedBoard` in
  `modules/play-flow` decides: the director for any board, a pair once it has
  played it, nobody else). Hands are never in a traveller payload. Showing
  everyone the hands after a session is an open policy question; only the PBN
  download does so, once the game is finalised.

### Results: scoring, leaderboard, travellers, scorecards

- **Screens:** the play screens' results pages, `app/game/[gameId]/manage/travellers/`,
  `app/game/[gameId]/display/leaderboard/`, the scorecard
  (`play/[initialSeat]/scorecard`).
- **Leaderboard:** `context/LeaderboardContext.tsx` → `app/api/games/[gameId]/leaderboard`
  → `services/results/leaderboard-service.ts`: reads the rows and the director's
  decisions, `applyRulings` (`modules/rulings`), `scoreEvent`
  (`modules/scoring`); cached on the database's change counters
  (`db/data-revision.ts`). The browser lays it out with `modules/results-views`.
- **Traveller:** `context/TravellerContext.tsx` →
  `app/api/games/[gameId]/boards/[boardNumber]/traveller` →
  `services/results/traveller-payload.ts` → `services/results/traveller-service.ts`
  (every table's line, rulings applied, names; team-match framing).
- **Round results and scorecards:** `app/api/games/[gameId]/round-results`
  (`services/results/traveller-service.ts`), `scorecard/[seat]`
  (`services/results/scorecard-service.ts`, the same scoring run as the leaderboard).

### Director rulings and corrections

- **Screens:** `app/game/[gameId]/manage/travellers/` (correct a result, rule on
  a board or match), `manage/mismatches/`.
- **Rulings:** `manage/travellers/director-ruling.ts` → socket `traveller:*`
  (override, cancel, seats swapped, void a match, remove a teams board, mark a
  mismatch) → `socket/handlers/rulings/<ruling>.handler.ts`, all through
  `director-board-ruling.ts` (director check, write, `game:changed` `results`).
- **How rulings change scores:** `modules/rulings` rewrites the rows before
  `modules/scoring` runs; see its README.

### Swiss events: drawing each round

- **Screens:** `app/game/[gameId]/manage/movement/` (`SwissDrawControl`,
  `SwissTeamsDrawControl`, preview and edit), the "Round N is complete" prompt
  (`manage/SwissDrawPrompt*.tsx`, `app/game/[gameId]/manage/use-swiss-draw-prompt.ts`).
- **Draw:** `lib/client/swiss.ts` → socket `swiss:previewNextRound` /
  `swiss:drawNextRound` (teams: `swissTeams:*`) →
  `socket/handlers/swiss/draw-next-round.handler.ts` →
  `services/swiss/draw-swiss-round-service.ts` (standings from the leaderboard, the
  draw from `modules/swiss`, boards written by `materialize-swiss-round.ts`).
  After the commit, `broadcast-after-draw-commit.ts` notifies and tells the
  timer (`services/timer/accept-draw-in-timer.ts`).
- **When the next round may be drawn:** `app/api/games/[gameId]/swiss-draw-status`
  → `services/swiss/swiss-draw-status-service.ts` and `swiss-round-completion.ts`.
- **Mismatches (EBU §3.5):** `app/api/games/[gameId]/mismatch-candidates`
  → `services/swiss/detect-swiss-mismatch-service.ts`.

### The session timer

- **Screens:** setup and live controls `components/timer/` (`TimerSetup.tsx`),
  shown by setup's Timer tab and by `app/game/[gameId]/manage/timer/`; the room
  display `display/timer/`; both read `context/TimerContext.tsx`.
- **Setup:** `lib/client/timer.ts` → `app/api/games/[gameId]/sections/[section]/timer/config`.
  The start promotes it (`services/timer/promote-timer.ts`).
- **Controls:** socket `timer:start|pause|nextRound|previous|adjustTime` →
  `socket/handlers/timer/*.handler.ts` through `with-director-timer.ts`.
  Snapshots: `timer:requestState`, pushed as `timer:sync` to the section's
  timer room (`socket/broadcast/timer-sync.ts`).
- **Server state:** the live engines (`services/timer/engine-store.ts`) and
  their phase changes (`scheduler.ts`), on `globalThis`. Every save goes through
  `save-timer.ts`, which puts the timer back to what is saved if the save fails.
  Restart recovery: `resume-timers.ts`; finalising pauses them
  (`pause-game-timers.ts`); Swiss timers catch up with the draws made
  (`reconcile-drawn-round.ts`).
- **Rules:** `modules/timer` (engine, breaks, Swiss rounds, what a screen shows).

### Call the director, and director alerts

- **Call:** `CallDirectorDialog` → socket `game:callDirector` →
  `socket/handlers/game/call-director/` (where the caller sits:
  `services/call-director/locate-caller.ts`) → director devices
  (`socket/broadcast/director-calls.ts`); answered with `director:answerCall`.
- **Alerts:** director devices join their rooms with `director:watch`
  (`socket/handlers/director/`); security alerts (someone became a director, or
  keeps failing to) come from `socket/broadcast/director-alerts.ts`.

### Director access and security

- **Becoming a director:** the creator gets a director token; co-directors
  claim a share code (`app/api/games/[gameId]/share-code`,
  `app/api/director-codes/claim`, `lib/client/director-access.ts`). Tokens are
  kept per game on the device (`lib/client/director-token.ts`).
- **Checks:** HTTP routes through `lib/api/director-route.ts`,
  `game-route.ts`, `admin-route.ts`, `basic-route.ts` (all on `route-core.ts`);
  socket events through `socket/middleware/` (`director-auth`,
  `participant-auth`, `finalised-guard`). Token checks:
  `services/security/`; sessions and codes: `db/system/`.
- **Who may call what:** `app/api/route-access.int.test.ts` and
  `socket/socket-access.int.test.ts` list every route and event.
- **Device settings:** protected by the admin key (`app/api/system/admin-key*`,
  `lib/client/admin-token.ts`).

### Finalise, export and publish

- **Screens:** `app/game/[gameId]/manage/finalise/`, `app/game/[gameId]/export/`
  (and `app/export/` to pick a finalised game).
- **Finalise:** `app/api/games/[gameId]/finalise-check` and `finalise` →
  `services/export/finalise-game-service.ts`; the route pauses running timers.
- **Files and uploads:** USEBIO (`app/api/games/[gameId]/usebio` →
  `services/export/usebio-service.ts` → `modules/interchange/usebio`), PBN
  (`pbn` → `services/export/pbn-service.ts` → `modules/interchange`), BridgeWebs
  (`bridgewebs/upload` → `services/export/bridgewebs-upload-service.ts` →
  `lib/bridgewebs/`), EBU (`ebu/upload` → `services/export/ebu-upload-service.ts` →
  `lib/ebu/`).
- **Deals for the whole set:** `app/game/[gameId]/manage/deals/` (enter them,
  or import a PBN file, parsed in the browser by `modules/interchange`) →
  socket `deal:override` / `deal:importBulk`, sent from `EnterDealsWizard.tsx`.

### The Bridge Box itself

- **Settings:** `app/settings/` → `app/api/system/**` → `lib/system/` (WiFi and
  the box's own network through `nmcli`, with the atomic `wifi.json` write in
  `wifi-config.ts`; the captive portal; cloud sync), `lib/net/`, and
  `db/system/` (club, settings, credentials).
- **Player directory:** `app/api/players/search` → `db/players/`, filled by
  `src/scripts/sync-ebu-players.ts`.
- **Start-up:** `server.ts` starts Next.js and the socket server on one port,
  then resumes running timers. Database migrations run at build time
  (`prebuild`).

## Socket events and their handlers

Each handler file registers one event. Areas map to folders under
`socket/handlers/`.

| Events                                                                                                     | Handler folder                                                                          |
| ---------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `game:join`, `game:leave`                                                                                  | `game/join-game/`, `game/leave-game/`                                                   |
| `game:createParticipant`, `game:leaveTable`, `game:watchSeat`                                              | `game/create-participant/`, `game/leave-table/`, `game/watch-seat/`                     |
| `game:createSeatTransfer`, `game:claimSeatTransfer`, `game:inspectSeatTransfer`, `game:handoverSameDevice` | `game/seat-transfer/`, `game/handover-same-device/`                                     |
| `game:setParticipantStanding`, `game:setSeatExpectedLate`, `game:withdrawPair`                             | `game/set-participant-standing/`, `game/set-seat-expected-late/`, `game/withdraw-pair/` |
| `game:submitResult`, `game:withdrawSubmission`                                                             | `game/submit-result/`, `game/withdraw-submission/`                                      |
| `game:callDirector`, `director:answerCall`, `director:watch`                                               | `game/call-director/`, `director/`                                                      |
| `traveller:*` (rulings)                                                                                    | `rulings/`                                                                              |
| `deal:*`                                                                                                   | `deals/`                                                                                |
| `swiss:*`, `swissTeams:*`                                                                                  | `swiss/`                                                                                |
| `timer:*`                                                                                                  | `timer/`                                                                                |

Sent by the server: `game:changed` and `games:changed` (`socket/broadcast/game-changed.ts`),
`timer:sync` and `timer:cleared` (`socket/broadcast/timer-sync.ts`),
`game:seatTakenOver`, `game:seatRenumbered`, `game:seatEvicted`,
`game:directorCallAnswered`, `director:alert`. The names are in
`socket/socket-events.ts`; rooms in `socket/rooms.ts`.

## Tests

- Beside the code: `name.test.ts(x)`; integration tests `name.int.test.ts`;
  `.ts` tests that need a browser `name.dom.test.ts`.
- Real databases for route and service tests: `db/test/route-fixture.ts`;
  a real socket server with a started game: `socket/test/real-stack.ts`, with a
  live timer: `socket/test/timer-stack.ts`.
- End-to-end journeys: `tests/journeys/` (Playwright); hand-run checks:
  [`docs/e2e/`](e2e/README.md).
- How to run each kind, and what CI runs: the [README](../README.md#testing).
