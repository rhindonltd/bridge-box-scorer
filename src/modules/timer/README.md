# timer

The bridge session timer. This module holds the shape of a timer (`TimerState` and its configuration), the engine that steps a section through play, move and break phases (`BridgeTimerEngine`), the rules for scheduling and validating breaks, the projection of when each round finishes, and `deriveTimerView`, which turns a state into what a timer screen shows.

The module is pure domain code. It does not:

- start timers or call `setTimeout` (the engine only does arithmetic on timestamps);
- keep any state of its own, so there are no module-level variables and no store of engines;
- read or write a database;
- know about Socket.IO, React, Next.js or HTTP.

The one outside input is the wall clock. The engine reads `Date.now()` itself (see [Time and the clock](#time-and-the-clock)). The projection and view functions take the time as an argument.

The shared rules for every pure module (import only `@/modules/<name>`, depend only on the kernel `@/model` and on itself, ESLint `moduleBlock`) are in [../README.md](../README.md). This module imports nothing from `@/model`. Its only third-party import is `zod`, in `break-config-schema.ts`.

## Entry points

There is one entry, `@/modules/timer` ([index.ts](./index.ts)). It is browser-safe, and both server and client code import it.

```ts
import {
  BridgeTimerEngine,
  buildConfiguredTimerState,
  breakConfigSchema,
  toBreakConfigs,
  computePlayEndByRound,
  validateStateBreaks,
  deriveTimerView,
  type TimerState,
  type BreakConfig,
  type BreakProblem,
} from "@/modules/timer";
```

Everything else in the folder (`TimerConfig`, `GapPhase`, `breakAfterRound`, `gapPhaseAfterRound`, `resolveBreakDurationMs`, `projectPlayEndByRound`, `validateBreaks`, `DEFAULT_WARNING_SECONDS`, `getWarningSeconds`) is internal. Outside the module only tests import from a deep path such as `@/modules/timer/timer-state`, to build fixtures or mock a single file.

## How it fits

The module supplies the rules. The core under `src/services/timer/` supplies everything that has to be alive in the process: the engines, the timeouts and the database writes.

```mermaid
flowchart LR
  subgraph module["@/modules/timer (pure)"]
    S[TimerState]
    E[BridgeTimerEngine]
    B[breaks and projections]
    V[deriveTimerView]
  end
  subgraph core["Core (globalThis state, DB, sockets)"]
    GS["services/timer/engine-store.ts<br/>engines on globalThis"]
    SC["services/timer/scheduler.ts<br/>setTimeout per section"]
    PR["services/timer/promote-timer.ts<br/>start of game"]
    RS["services/timer/resume-timers.ts<br/>server start-up"]
    DB[("games DB<br/>timer state")]
    SH["socket/handlers/timer/*<br/>commands and requestState"]
    CF["PUT .../timer/config route"]
  end
  subgraph client["Browser"]
    TC["context/TimerContext.tsx"]
    UI["TimerPage, TimerSetup"]
  end
  CF -->|buildConfiguredTimerState| S
  PR --> GS
  RS --> GS
  GS -->|new BridgeTimerEngine| E
  SH --> GS
  SC -->|nextPhase| E
  E --> DB
  SH -->|timer:sync| TC
  TC -->|TimerState, now| V
  V --> UI
```

### Pieces around the module

| Piece                   | File                                                                                           | Role                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ----------------------- | ---------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Engine store            | [engine-store.ts](../../services/timer/engine-store.ts)                                        | A `Map` of `BridgeTimerEngine` keyed by `${gameId}:${section}`, held on `globalThis.__bridgeBoxTimerEngines`. `createEngine` builds a live state (phase `play`, paused) and persists it. `getEngine` returns the cached engine or rebuilds one from the saved state. `clearEngine` drops it. `isCurrentEngine` says whether an engine is still the section's live one. `createEngine` makes its engine live before saving it (and removes it if the save fails); `getEngine` drops a saved state that a clear overtook while it was being read. `reloadSavedEngine` drops an engine whose change could not be saved and reads the section back, so the saved state stays the authority (used by `saveTimer` in [save-timer.ts](../../services/timer/save-timer.ts) and the scheduler). |
| Scheduler               | [scheduler.ts](../../services/timer/scheduler.ts)                                              | One `setTimeout` per running section, held on `globalThis.__bridgeBoxScheduledGames`. After `getRemainingMs() + 1000` it calls `engine.nextPhase()`, saves, broadcasts and re-arms. It arms nothing for a paused, `finished` or `awaitingDraw` timer. An engine that is no longer the live one (the timer was cleared or replaced) is not advanced, saved, announced or re-armed.                                                                                                                                                                                                                                                                                                                                                                                                      |
| Promotion at game start | [promote-timer.ts](../../services/timer/promote-timer.ts)                                      | For each section whose saved state has `phase === null` and is not running, builds an engine with `createEngine`, calls `start()`, saves, broadcasts and schedules, stopping if the timer is cleared meanwhile (`isCurrentEngine`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Clearing a timer        | [clear-section-timer.ts](../../services/timer/clear-section-timer.ts)                          | `clearSectionTimer` cancels the pending phase change, drops the engine and deletes the saved state, with or without a socket server. Used by a movement change (`resetTimerIfMovementChanged`) and a section split, which then send `timer:cleared` when a server is running.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Pausing at the finalise | [pause-game-timers.ts](../../services/timer/pause-game-timers.ts)                              | `pauseGameTimers` (called by the finalise route) pauses every running section timer: cancels its pending phase change, pauses it, saves it and pushes `timer:sync` when a server runs. Reopening leaves timers paused; the director resumes them.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Resume after restart    | [resume-timers.ts](../../services/timer/resume-timers.ts)                                      | At server start-up, re-arms or pauses every timer that was running. See [Restart behaviour](#restart-behaviour).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Config route            | [timer/config/route.ts](../../app/api/games/[gameId]/sections/[section]/timer/config/route.ts) | `PUT` refuses (409) a section whose timer is already live (started, running or paused), validates the body, uses `breakConfigSchema` and `toBreakConfigs`, builds a "configured but not started" state with `buildConfiguredTimerState`, saves it, cancels any pending phase change, calls `clearEngine` and broadcasts `timer:sync`. It sets `requiresDrawBetweenRounds` from the section's movement (Swiss).                                                                                                                                                                                                                                                                                                                                                                         |
| Director commands       | [with-director-timer.ts](../../socket/handlers/timer/with-director-timer.ts)                   | `makeDirectorTimerRunner` checks the director token and the finalised guard, resolves the engine ("Timer not found" if there is none, or it was cleared meanwhile), runs one engine method, saves, broadcasts and re-arms the scheduler. Pause cancels the schedule instead. If the timer is cleared while the state is being saved, nothing is announced or re-armed. The handlers are `timer:start`, `timer:pause`, `timer:nextRound`, `timer:previous`, `timer:adjustTime`.                                                                                                                                                                                                                                                                                                         |
| Snapshot request        | [request-state.handler.ts](../../socket/handlers/timer/request-state.handler.ts)               | `timer:requestState` joins the section's timer room and acknowledges with the current snapshot, or `null` when there is no timer. A read failure is a refusal (`success: false`), never `null`. `timer:leave` leaves the room. No director token is needed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Broadcast               | [broadcast-timer.ts](../../socket/broadcast/timer-sync.ts)                                     | `buildTimerSyncPayload` sends the full `TimerState` plus `section`, `serverNow` and `breakProblems` (from `validateStateBreaks`). `timer:cleared` tells clients to drop their state.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Swiss draw              | [accept-draw-in-timer.ts](../../services/timer/accept-draw-in-timer.ts)                        | After a draw commit, calls `engine.acceptDraw(round)` on the live engine. It saves and broadcasts when something changed, and cancels and re-arms the schedule only when the move countdown started, so a break keeps its pending end. It stops if the timer is cleared meanwhile.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Client                  | [TimerContext.tsx](../../context/TimerContext.tsx)                                             | `TimerProvider` requests the snapshot with `timer:requestState` on mount and on reconnect and replaces its state with the answer (`null` clears it: the timer was removed while the device was offline; a refusal keeps what it had), applies `timer:sync` and `timer:cleared`, and keeps a clock offset from `serverNow`. It exposes `timerState`, `breakProblems` and `now()`.                                                                                                                                                                                                                                                                                                                                                                                                       |
| Screens                 | `TimerPage.tsx` (display), `components/timer/TimerSetup.tsx` (setup and Manage → Timer)        | Call `deriveTimerView(timerState, now())`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |

TimerContext is the one socket-only screen state: the snapshot exception described in [Real-time updates](../../../docs/realtime.md#the-timer-the-snapshot-exception), which also covers the timer's lifecycle across the services. The server owns the state. The browser never advances it. It only recomputes the view from the last `TimerState` and a corrected clock.

### Inputs and outputs

- In: a `TimerState` (from `buildConfiguredTimerState`, from the database, or built by `createEngine`), director commands as method calls on the engine, and timestamps.
- Out: the mutated state (read with `getState()`), numbers (`getRemainingMs`, projections), `BreakProblem[]`, and the view object from `deriveTimerView`.

### Phase transitions

`phase` is `"play" | "move" | "break" | "awaitingDraw" | "finished" | null`. The type is not exported by name. Use `TimerState["phase"]`.

```mermaid
stateDiagram-v2
  [*] --> null: buildConfiguredTimerState
  null --> play: promoted at game start (createEngine, start)
  play --> move: nextPhase, no break after this round
  play --> break: nextPhase, break after this round
  play --> awaitingDraw: nextPhase, Swiss, next round not drawn, no break
  play --> finished: nextPhase, last round
  move --> play: nextPhase
  break --> play: nextPhase, not Swiss
  break --> move: nextPhase, Swiss, next round drawn
  break --> awaitingDraw: nextPhase, Swiss, next round not drawn
  awaitingDraw --> move: acceptDraw (Swiss)
  finished --> move: acceptDraw, event lengthened (Swiss)
  finished --> play: previousPhase
```

`null` is a configured timer that has not started. The engine never produces `null`, and promotion replaces the saved state with a new live one. `previousPhase` also moves between phases; see [API](#api).

## API

### State and configuration

| Export                              | Kind     | Summary                                                                                  |
| ----------------------------------- | -------- | ---------------------------------------------------------------------------------------- |
| `TimerState`                        | type     | The whole persisted and broadcast state of one section's timer.                          |
| `BreakConfig`                       | type     | One scheduled break: either a fixed duration or a resume time.                           |
| `buildConfiguredTimerState(config)` | function | Builds a "configured but not started" `TimerState` from a configuration.                 |
| `breakConfigSchema`                 | Zod      | Discriminated union on `mode` that validates one break from untrusted input.             |
| `toBreakConfigs(breaks)`            | function | Narrows the Zod-parsed array to `BreakConfig[]`. It is a type cast and does no checking. |

`TimerState` fields:

| Field                        | Meaning                                                                                                               |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `version`                    | Always `1` in the code that builds states.                                                                            |
| `phase`                      | Current phase, or `null` before start.                                                                                |
| `board`                      | Current board number. The engine never changes it; `createEngine` and `buildConfiguredTimerState` set it to `1`.      |
| `round`                      | Current round, 1-based. In a `move` or `break` it is already the round that follows the gap.                          |
| `boardsPerRound`             | Boards per round. Used only for the board label.                                                                      |
| `totalRounds`                | Number of rounds.                                                                                                     |
| `playDuration`               | Seconds of play per round.                                                                                            |
| `moveDuration`               | Seconds of move between rounds.                                                                                       |
| `timingMode?`                | `"perRound"` or `"perBoard"`. Records how the director typed the play time. The engine always runs on `playDuration`. |
| `breaks?`                    | `BreakConfig[]`. Absent is treated as none.                                                                           |
| `warningSeconds?`            | Seconds before the end of a phase for the "last minute" warning. Defaults to 60 in the view.                          |
| `requiresDrawBetweenRounds?` | `true` for Swiss: the next round waits for the director's draw (see [Swiss rounds](#swiss-rounds)).                   |
| `drawnRound?`                | Swiss: the highest round whose draw was accepted, saved with the state.                                               |
| `isRunning`                  | Whether the countdown is live.                                                                                        |
| `phaseStartedAt`             | Epoch ms at which the running phase is counted from. `null` when paused.                                              |
| `remainingMs`                | Frozen remaining time while paused. `null` while running.                                                             |
| `pausedByRestart?`           | `true` when a restart found the phase already over and paused the timer.                                              |
| `breakDurationMs?`           | Full length of the current break in ms, fixed on entry. `null` outside a break.                                       |

`BreakConfig` is one of:

```ts
{
  afterRound: number;
  mode: "duration";
  durationSeconds: number;
}
{
  afterRound: number;
  mode: "resumeTime";
  resumeAtMs: number;
} // epoch ms
```

`buildConfiguredTimerState` copies the configuration into a state with `phase: null`, `isRunning: false`, `round: 1`, `board: 1`, `phaseStartedAt: null`, `remainingMs: null` and `breakDurationMs: null`. `breaks` defaults to `[]`.

```ts
const configured = buildConfiguredTimerState({
  boardsPerRound: 3,
  totalRounds: 8,
  playDuration: 18 * 60,
  moveDuration: 90,
  breaks: toBreakConfigs(breakConfigSchema.array().parse(body.breaks)),
});
```

`breakConfigSchema` requires `afterRound` to be a positive integer, `durationSeconds` a non-negative integer and `resumeAtMs` a non-negative integer. It does not check that `afterRound` is below `totalRounds`, nor that two breaks do not share a round.

### Engine

`new BridgeTimerEngine(initial: TimerState)` keeps `initial` itself and mutates it. It does not copy the object. Pass a state you own. `getState()` returns a shallow copy, so the `breaks` array is shared with the engine.

| Method                                        | Behaviour                                                                                                                                                                                                                                    |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `getState()`                                  | Shallow copy of the state.                                                                                                                                                                                                                   |
| `getRemainingMs(now = Date.now())`            | Paused: `remainingMs`, or the full phase duration when that is `null`. Running: phase duration minus time since `phaseStartedAt`, floored at 0. `awaitingDraw` has duration 0.                                                               |
| `start()`                                     | Starts a paused timer or resumes it. A no-op when `finished` or already running. Keeps `remainingMs` if set, otherwise the full phase duration, and back-dates `phaseStartedAt` so the countdown shows that value. Clears `pausedByRestart`. |
| `pause()`                                     | Freezes the remaining time into `remainingMs`, clears `phaseStartedAt`. A no-op when not running. Does not clear `pausedByRestart`.                                                                                                          |
| `pauseAfterRestart()`                         | `pause()` and then sets `pausedByRestart = true`.                                                                                                                                                                                            |
| `nextPhase()`                                 | Moves to the next phase. See below.                                                                                                                                                                                                          |
| `acceptDraw(round)`                           | Swiss: records the accepted draw and starts the round's move if the timer was waiting for it. See [Swiss rounds](#swiss-rounds).                                                                                                             |
| `applyRoundCount(totalRounds)`                | Records a changed round count; finishes a Swiss timer waiting for a round the event no longer has. See [Swiss rounds](#swiss-rounds).                                                                                                        |
| `restartPhase()`                              | Resets the current phase to its full length and pauses it. A no-op when `finished`. For a break it recomputes the length as if the previous play had just ended.                                                                             |
| `previousPhase()`                             | Steps back one phase, restarted. Resumes only if the timer was running.                                                                                                                                                                      |
| `adjustTime(deltaMs, applyToFutureSameType?)` | Adds or subtracts time on the current phase and clears `pausedByRestart`. No-op for `finished`, `awaitingDraw` and `null`.                                                                                                                   |

`nextPhase()` in detail:

1. From `move` or `break`: enter `play` (the round was already advanced when the gap was entered). Starts the clock if the timer was running.
2. From `play` on the last round (`round >= totalRounds`): `finished`.
3. From `play` with a break after the current round: `break`. `round` is incremented, `breakDurationMs` and `remainingMs` are set to the resolved length, and the clock starts if it was running.
4. Otherwise: `move`, `round` incremented, clock continues if it was running.

For a Swiss timer (`requiresDrawBetweenRounds`) the rules differ; see [Swiss rounds](#swiss-rounds).

`nextPhase()` does nothing for `awaitingDraw` (the next round starts with `acceptDraw`), `finished` and `null` (a timer set up but not started). Only a round in play, a move or a break has a next phase.

`previousPhase()` by phase: `finished` and `awaitingDraw` go to `play` of the current round. `move` and `break` go to `play` of the previous round (`round` is decremented, minimum 1). `play` in round 2 or later goes to the gap before it (`break` if one follows the previous round, else `move`). `play` in round 1 is only restarted.

`adjustTime`:

- The remaining time of the current phase changes by `deltaMs`, floored at 0.
- In a `break`, `breakDurationMs` changes by the same amount, so the break's length changes. `applyToFutureSameType` has no effect on a break.
- With `applyToFutureSameType` in `play` or `move`, `playDuration` or `moveDuration` also changes by `Math.round(deltaMs / 1000)` seconds, floored at 0, so later phases of that type inherit it.
- A running timer is re-anchored so that the remaining time equals the new value.

```ts
const engine = new BridgeTimerEngine(state);
engine.start();
engine.adjustTime(-30_000, true); // 30 s less now, and in every later play phase
engine.pause();
const left = engine.getRemainingMs();
```

### Breaks

| Export                                | Summary                                                                                                              |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `BreakProblem`                        | `{ afterRound: number; overrunMs: number }`. A resume-time break that cannot be honoured. `overrunMs` is always > 0. |
| `validateStateBreaks(state, now)`     | Returns the `BreakProblem[]` for a state at time `now`.                                                              |
| `computePlayEndByRound(params)`       | Projects the end of play of every round from a start time. Used for setup screens.                                   |
| `breakConfigSchema`, `toBreakConfigs` | Listed above under state and configuration.                                                                          |

`validateStateBreaks(state, now)` projects the end of each round's play from the current position (`projectPlayEndByRound`) and reports every `resumeTime` break whose preceding play is projected to end after `resumeAtMs`. Duration breaks are always valid. When a break's round is not in the projection (a past round, or a `finished` or `null` timer), the preceding play end falls back to `now`. A `null` or `finished` timer therefore yields a problem only for a resume time already in the past. The system does not silently clamp such a break to zero in the validation result. It reports it, and the director must change or remove the break. At run time the break length is still clamped to 0 by `resolveBreakDurationMs`.

```ts
const problems = validateStateBreaks(timerState, Date.now());
// [{ afterRound: 4, overrunMs: 120_000 }] means round 4 is projected to end 2 minutes after the break's resume time
```

### Timeline

`computePlayEndByRound({ start, totalRounds, playMs, moveMs, breaks, moveAfterBreak })` returns a `Map<number, number>` from round number to the epoch ms at which that round's play ends. It adds `playMs` per round. After each round except the last it adds the break after that round if there is one (a duration, or `max(0, resumeAtMs - cursor)`), plus `moveMs` when `moveAfterBreak` is set (Swiss), otherwise `moveMs`. The earliest legal resume time for a break after round N is the value for round N, and the last value is the projected end of the session. It is a pure function of its arguments and does not read the clock.

The internal `projectPlayEndByRound(state, now)` does the same for a live state. It starts from the current phase's remaining time, so it only returns rounds from the current one on, and an empty map for `null` and `finished`. For a Swiss timer (`requiresDrawBetweenRounds`) it adds a move after each break, as the engine runs one, and assumes every draw is accepted in time; `awaitingDraw` is projected as if the move were about to start. The Swiss setup screen passes `moveAfterBreak` to `computePlayEndByRound` for the same rule.

### Derived view

`deriveTimerView(state: TimerState | null, now: number)` returns an object with these fields:

| Field                | Value                                                                                                                    |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `remaining`          | Whole seconds left in the current phase. `0` for `finished` and `awaitingDraw`.                                          |
| `phase`              | `state.phase`.                                                                                                           |
| `round`              | `state.round`, or `null` with no state.                                                                                  |
| `title`              | See below.                                                                                                               |
| `isRunning`          | `state.isRunning`.                                                                                                       |
| `projectedEndDate`   | `Date` of the projected end of the session. It is `now` when nothing is left to project, and `null` for `awaitingDraw`.  |
| `nextRoundStartDate` | In a `break`: `Date` when the next round's play starts (the end of the break, plus the move in Swiss). Otherwise `null`. |
| `warningSeconds`     | `state.warningSeconds ?? 60`.                                                                                            |
| `pausedByRestart`    | `state.pausedByRestart === true`.                                                                                        |

Titles: no state `"Connecting…"`, `finished` `""` (the display's panel says "Session complete"), `break` `"Break"`, `awaitingDraw` `""` (no title: the display's waiting panel carries the message), `move` `` `Move for Round ${round}` ``, and `play` or `null` `` `Round ${round} of ${totalRounds}` ``.

Rounding: a running `play` or `move` phase uses `duration - floor(elapsed seconds)`. A paused phase uses `ceil(remainingMs / 1000)`, or the full duration when `remainingMs` is `null`. Both are floored at 0 when running.

A running break is timed from `breakDurationMs`, the length the engine froze on entering it, because `remainingMs` is `null` while any phase runs: `ceil((breakDurationMs - elapsed) / 1000)`, floored at 0. A state saved without `breakDurationMs` falls back to `remainingMs`, then 0. The session-end projection uses the same length for the current break.

`projectedEndDate` for a `null` phase is projected as if round 1 play were starting now. For `finished` it is `now`. For `awaitingDraw` it is `null`: the next round starts whenever the director accepts its draw, so there is no end to show. In a Swiss event each break is followed by a move, and the projection counts both, assuming each draw is accepted by the time it is needed.

With no state, `projectedEndDate` is `new Date()`. This is the only place in the module's view code that reads the clock itself.

```ts
const view = deriveTimerView(timerState, now()); // now() from useTimerContext()
if (view.remaining <= view.warningSeconds) showWarning();
```

## Rules

### Phases and rounds

A session is `totalRounds` rounds. Each round is a `play` phase. Between two rounds there is one gap, which is a `move` or, when a break is configured after that round, a `break`. A break replaces the move and never adds to it, except in a Swiss event (see [Swiss rounds](#swiss-rounds)), where the move to the new draw's tables follows the break. No gap follows the last round. A break configured after the last round has no effect.

The gap belongs to the round it leads into. When the engine leaves `play` of round N, it increments `round` to N + 1 and enters the gap, so during a move or break `round` already names the next round. The view's title for a move reads `Move for Round N+1` for this reason.

### Swiss rounds

A Swiss timer (`requiresDrawBetweenRounds`) cannot know the next round until the director accepts its draw. `drawnRound` records the highest round whose draw was accepted; it is saved with the rest of the state, in the same write as the phase, so it survives a restart and a reconnect. Round 1 is drawn at the start (`createEngine` sets `drawnRound: 1`), so it begins in play. `totalRounds` is the event's round count from the section movement (the config route and a round-count change set it), not the timer form.

`nextPhase()` for a Swiss timer:

1. `move` of round N: `play` of round N.
2. `play` of round N, the last (`N >= totalRounds`): `finished`. No break, even if one is configured after it.
3. `play` of round N, with a break configured after it: that `break` (`round` becomes N + 1), which starts by itself.
4. `play` of round N, round N + 1 already drawn: `move` of round N + 1.
5. `play` of round N otherwise: `awaitingDraw`, `round` N, stopped at 00:00, nothing scheduled.
6. `break` before round N + 1: its `move` if round N + 1 is drawn, else `awaitingDraw` (`round` back to N).

`acceptDraw(round)` (the director accepted the draw) never interrupts a countdown. It returns `"started"` when the timer was waiting for that round (`awaitingDraw` after the round before it, or `finished` one round short after the event was lengthened): the round's `move` starts now. It returns `"recorded"` in a break or an earlier phase: only `drawnRound` changes, and the current countdown's end goes straight to the move (rules 4 and 6). It returns `"unchanged"` for a draw already recorded, so a repeated acceptance resets nothing.

The rounds actually drawn are the section's boards, written with each draw; `drawnRound` is the timer's copy. When that copy falls behind (its save failed), the service layer hands the true figure to `acceptDraw` (`reconcileDrawnRound` in [reconcile-drawn-round.ts](../../services/timer/reconcile-drawn-round.ts)) on the director's Start, before each Swiss `nextPhase()` the scheduler makes, and when timers resume after a restart. `acceptDraw`'s rules then pick the phase, so a countdown is never reset and no round starts twice.

`applyRoundCount(totalRounds)` records a changed round count. A timer waiting for a round the event no longer has (`awaitingDraw`, or the break before it) becomes `finished`; a `finished` timer stays finished until another draw is accepted; any countdown carries on. The movement route refuses a count below the rounds already drawn.

`finished` is terminal for `start`, `restartPhase` and `adjustTime`. `previousPhase()` is the only way back, into `play` of the last round, restarted.

### Durations

- `play`: `playDuration` seconds. `move`: `moveDuration` seconds. Both are read at the time they are needed, so `adjustTime(..., true)` changes later phases.
- `break`: the length is fixed when the break is entered and stored in `breakDurationMs`. It is not recomputed while the break runs, so a break keeps its length if the config changes.
- `awaitingDraw` and `finished` have no duration.
- The director's per-board input is converted to `playDuration` before the state reaches the module. `timingMode` only records which input was used.

### Breaks

A break is one of two modes, both tied to `afterRound`.

- `duration`: `durationSeconds * 1000` ms, floored at 0.
- `resumeTime`: the break runs until the wall-clock time `resumeAtMs`. Its length is `max(0, resumeAtMs - priorPlayEndMs)`, where `priorPlayEndMs` is the (real or projected) time at which the preceding play ended. When the engine enters the break, `priorPlayEndMs` is the time of the `nextPhase()` call.

Validation: a `resumeTime` break is invalid when the preceding play is projected to end after `resumeAtMs`, which would need a negative break. The module reports it as a `BreakProblem` with the overrun in ms. It does not change the break. The socket layer recomputes problems on every `timer:sync`, so they are never persisted. If `breaks` holds two entries for one round, the first is used. Every offending break is reported, not only the first.

### Pause, resume and adjust

- Running state is `isRunning: true`, `phaseStartedAt` set and `remainingMs: null`. Paused state is `isRunning: false`, `phaseStartedAt: null` and `remainingMs` set (or `null`, meaning the full phase).
- `start()` resumes from `remainingMs`. It sets `phaseStartedAt = Date.now() - (phaseDuration - remaining)`, so the phase's original length stays the reference.
- `nextPhase()` and `previousPhase()` preserve whether the timer was running, with one exception: `enterAwaitingDraw` leaves it paused. Entering a break with `nextPhase()` sets `remainingMs` to the break length, so a paused timer shows the full break.
- Changing phase clears `pausedByRestart`, and so do `start()` and `adjustTime`: any director action on the timer dismisses the restart notice. `pause()` does not.

### Restart behaviour

State is saved after each command and each phase transition, and `phaseStartedAt` is an epoch timestamp, so a saved running timer still describes the right remaining time after the box restarts. What a restart loses is the in-memory engine and its `setTimeout`.

The logic is split:

- Detection and re-arming are in [resume-timers.ts](../../services/timer/resume-timers.ts), `resumeTimersAtStartup(broadcast)`. For each section of each started, open game whose saved state has `isRunning` and a phase other than `null`, `finished` or `awaitingDraw`, it loads the engine through `getEngine` and checks `engine.getRemainingMs() > 0`.
- Time left: it calls `scheduleGame`, so the timer carries on and its phase ends on schedule.
- Phase ran out: it calls `engine.pauseAfterRestart()`, saves and broadcasts. The state is paused at 0:00 with `pausedByRestart: true`.
- A failure for one section is logged and the next section is tried.

The module's part is `pauseAfterRestart()` and the flag. `deriveTimerView` copies the flag so the screen can say why the timer is paused. After the director presses start, the timer has `remainingMs = 0`, so `start()` re-anchors at 0 and the scheduler fires about a second later (the one-second buffer), moving to the next phase.

### Time and the clock

All times are epoch milliseconds. The engine's running state stores `phaseStartedAt` as an epoch value, not an elapsed counter, which is what makes persistence and restart work.

- `BridgeTimerEngine` reads `Date.now()` inside `start`, `pause`, `adjustTime`, `nextPhase` and the paths that re-anchor the clock. Only `getRemainingMs` accepts an optional `now`.
- `validateStateBreaks`, `deriveTimerView` and `computePlayEndByRound` (a start time) take the time as a parameter. `deriveTimerView(null, …)` is the one exception and builds `new Date()`.
- On the client, `TimerContext` supplies `now()`, which is `Date.now()` plus the offset learned from `serverNow` in the last `timer:sync`. A display with a wrong clock therefore still counts down correctly.
- The scheduler adds 1000 ms to the remaining time before it calls `nextPhase()`. The displayed value reaches 0:00, the client renders it, and then the server moves on.

## Internals

| File                                               | Role                                                                                                                                                                                                       |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [index.ts](./index.ts)                             | The pure entry. Re-exports the public names.                                                                                                                                                               |
| [timer-state.ts](./timer-state.ts)                 | `TimerState`, `BreakConfig`, the internal `Phase` and `TimerConfig` types, `buildConfiguredTimerState`, `DEFAULT_WARNING_SECONDS`, `getWarningSeconds`.                                                    |
| [bridge-timer-engine.ts](./bridge-timer-engine.ts) | `BridgeTimerEngine`. Private helpers `clearRuntimeFields`, `reanchorTo`, `breakDurationAfter`, `getPhaseDurationMs`, `enterBreak`, `enterPlay`, `enterAwaitingDraw`, `finish`, `stepToPreviousPhase`.      |
| [breaks.ts](./breaks.ts)                           | `breakAfterRound`, `gapPhaseAfterRound`, `resolveBreakDurationMs`, `projectPlayEndByRound`, `validateBreaks`, `validateStateBreaks`, `computePlayEndByRound`, and the `GapPhase` and `BreakProblem` types. |
| [break-config-schema.ts](./break-config-schema.ts) | `breakConfigSchema` (Zod) and `toBreakConfigs`.                                                                                                                                                            |
| [timer-derived.ts](./timer-derived.ts)             | `deriveTimerView`, including the session-end projection.                                                                                                                                                   |
| `*.test.ts`                                        | Co-located unit tests, one per source file except `break-config-schema.ts` and `index.ts`.                                                                                                                 |

The engine and `timer-derived.ts` both import `breaks.ts`. `breaks.ts` and `break-config-schema.ts` import types from `timer-state.ts`. There are no cycles.

## Tests

The tests are beside the source: `bridge-timer-engine.test.ts`, `breaks.test.ts`, `timer-derived.test.ts` and `timer-state.test.ts`.

```bash
npx vitest --project unit-node run src/modules/timer
npm run coverage
```

The whole repository has a 100% gate for statements, branches, functions and lines (`vitest.config.mts`). Unreachable lines here carry `/* v8 ignore … -- <reason> */` comments, for example the defensive `?? 0` in `enterBreak` and the final `return` in the session projection of `timer-derived.ts`. `timer-state.ts` is listed in the coverage exclusions as a type-only module, although it also holds `buildConfiguredTimerState` and `getWarningSeconds`; `timer-state.test.ts` covers the former.

The engine tests call `vi.useFakeTimers()` and `vi.setSystemTime(new Date("2024-01-01T12:00:00Z"))` in `beforeEach`, so every `Date.now()` call is deterministic. The clock stays frozen, and tests create elapsed time by back-dating `phaseStartedAt` (for example `Date.now() - 480_000`) and by passing `now` explicitly. `makeState(overrides)` builds a `TimerState` fixture. The `breaks` and `timer-derived` tests mostly pass `now` explicitly.

The consumers have their own tests: `src/services/timer/*.test.ts` and `*.int.test.ts` (store, scheduler, promotion, restart), `src/socket/handlers/timer/*` and `src/app/game/[gameId]/display/timer/TimerPage.test.tsx`. Changes to behaviour here usually need those updated too.

## Changing this module

Invariants:

- Keep it pure. No React, Next, Socket.IO, Drizzle, `fs`, `setTimeout` or module-level state. Add no import from outside `@/model` and the module itself. ESLint (`moduleBlock("timer")`) enforces the import rule.
- Do not add timers here. Timeouts belong to `services/timer/scheduler.ts`, whose state lives on `globalThis`. A module-level map here would exist once per bundle, and the server and the route handlers would stop seeing each other's engines (see the cross-bundle singleton note in the repo's tech rules).
- Keep `TimerState` JSON-serialisable and backward compatible. It is persisted and sent whole in `timer:sync`. New fields should be optional with a default, as `breaks`, `warningSeconds` and `pausedByRestart` are, because saved states from earlier versions must still load.
- Keep `phaseStartedAt` as an epoch timestamp. The restart logic and the client clock offset depend on it.
- Keep `index.ts` as the only way in. Code outside the module imports from `@/modules/timer`, not from a file inside it.

Gotchas:

- The engine mutates the state object it is given. `createEngine` and `getEngine` pass a state that nothing else keeps.
- Any new phase must be handled in `getPhaseDurationMs`, `nextPhase`, `previousPhase`, `adjustTime`, the scheduler's early returns, `wasCountingDown` in `resume-timers.ts`, `deriveTimerView`, and `projectPlayEndByRound`.
- A break's duration is frozen in `breakDurationMs` on entry. Any code that changes a break must update `breakDurationMs` as well as `remainingMs`.
- `deriveTimerView` and `projectPlayEndByRound` both walk the session and have separate copies of the "remaining in current phase" logic. Change both.
- Whoever runs a transition must save and broadcast afterwards. The engine does neither.

When you change behaviour, also check:

- `src/services/timer/` and `src/socket/handlers/timer/` and their tests;
- the timer config route, and the setup components and hooks in `src/components/timer/`;
- `src/socket/socket-access.int.test.ts`, if you add a socket event;
- the entry's exports in [index.ts](./index.ts), and knip, which fails on unused exports.
