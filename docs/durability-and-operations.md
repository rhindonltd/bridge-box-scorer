# Deployment and operations

How the app runs on the Bridge Box: what it needs from the box, how it
behaves without the internet, how it keeps data safe through a restart or a
power cut, and how to see what it is doing. It pairs with the device and OS
work in the separate `bridge-box` provisioning repository, which owns the
operating system, the hotspot, the process manager, the backups and the
update mechanism. This document describes only the app's side of that
contract; anything marked **to confirm** depends on the provisioning
repository and is not verified here.

## What the app needs from the box

- **One process** running `npm start` (`dist/server.js`), serving HTTP and
  Socket.IO on one port (`PORT`, default 3000), bound to every interface
  (`HOST`, default `0.0.0.0`) so phones on the box's WiFi reach it.
- **A data directory** (`DATABASE_URL`, default `/home/bridgebox/data`) and a
  games directory inside it (`DATABASE_GAMES_URL`, default
  `/home/bridgebox/data/games`), writable by the app, on persistent storage.
- **A correct clock.** Running timers are saved as wall-clock times, so a
  timer carries on across a restart only if the clock is right when the box
  comes back (the box has a clock battery).
- **Files for the box's own services:** `WIFI_CONFIG_PATH`
  (`/home/bridgebox/wifi.json`, watched by the box to join a network),
  `CLOUD_SYNC_STATUS_PATH`, and the helper scripts under
  `/usr/local/bridgebox/bin/` (WiFi control, cloud sync, restart, reboot),
  run with `sudo -n`.
- **A restart on failure.** On an uncaught exception the app shuts down
  cleanly and exits non-zero, expecting to be restarted. The code comments and
  this document have referred both to PM2 (`pm2 reload`) and to a systemd unit
  named `bridge-box` (`Restart=on-failure`, `journalctl -u bridge-box`).
  **To confirm:** which one the current image uses. The commands below assume
  systemd.

A single process is a requirement, not a default: state shared by the HTTP
routes and the socket server (the Socket.IO server, the timer engines and
their scheduler, the database connections) lives on `globalThis` in that one
process. See "Cross-bundle server singletons" in
[`architecture.md`](architecture.md#conventions--gotchas).

## First-time setup

1. **Online:** `npm ci` (dependencies only).
2. **Offline from here:** `npm run build`. Its `prebuild` step creates and
   migrates the four always-open databases (`game-index`, `movements`,
   `players`, `system`) and, on first run only, generates the admin key. The
   key is printed and written to `admin-key.txt` in the data directory, for
   the device label. It never overwrites a key the owner has changed.
3. Start the process. Per-game databases are created when a game is created.

The build also writes two stand-alone scripts that run with plain `node`:
`dist/sync-movements.js`, which provisioning runs to fill `movements.db` from
the committed movement files (`PSMovements.txt`, `TSMovements.txt`), and
`dist/sync-players.js`, which refreshes the EBU player directory and needs the
internet and the club's EBU credentials. Run each with
`node -r ./scripts/allow-server-only.cjs dist/<script>.js`; in development,
`npm run sync:movements` and `npm run sync:ebu-players`. The build migrates
`movements.db` but does not fill it, so a box whose library was never loaded
offers only the generated movements. **To confirm:** that provisioning runs
`dist/sync-movements.js` after every build.

## Offline operation

Running a session needs no internet and no cloud service: creating and
setting up games, seating, play and score entry, the timer, the leaderboard
and travellers, rulings, finalising, and downloading USEBIO and PBN files all
work on the box's own network. Fonts are self-hosted and no page loads
anything from outside the box.

These features reach the internet, and fail on their own without it:

| Feature                                  | Calls                       | Without the internet                                                                                                     |
| ---------------------------------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| BridgeWebs event list on the create form | BridgeWebs (when set up)    | The route answers no events after the request fails or times out (30 s); the form still works                            |
| Upload to BridgeWebs, upload to the EBU  | BridgeWebs, EBU             | The upload is refused with a message ("Could not reach the EBU…"); the results stay on the box and can be uploaded later |
| Refreshing the EBU player directory      | EBU (`sync-players`)        | Run by hand, never by the build or at start-up; the player search uses the last copy                                     |
| Cloud backup ("sync now")                | the box's cloud-sync job    | Owned by the provisioning repository                                                                                     |
| Software updates                         | the provisioning repository | Owned by the provisioning repository                                                                                     |

### Offline builds

The appliance has one WiFi radio, so it runs either its hotspot or a client
connection to the internet, never both. Provisioning fetches dependencies in
a short online window (`npm ci`) and then runs `npm run build` with no
network. `npm run build` must therefore make no network calls; only `npm ci`
may use the network.

- **Fonts are self-hosted.** Inter is loaded with `next/font/local` from the
  committed woff2 files in `src/app/fonts/` (SIL OFL, see
  `src/app/fonts/OFL.txt`). Do not use `next/font/google`, which fetches at
  build time and fails offline.
- **No other build-time fetches.** No remote `next/image` sources optimised at
  build, and no `fetch` during `next build` (server components,
  `generateStaticParams`). The `prebuild` migration touches only the local
  databases.

To check from a clean checkout:

```bash
rm -rf node_modules .next
npm ci            # network allowed here
# disconnect the network, then:
npm run build     # must succeed with no internet
```

## Databases and persistence

Five SQLite databases; what each holds is in
[`src/db/README.md`](../src/db/README.md). On disk:

- `game-index.db`, `players.db`, `system.db`, `movements.db` in the data
  directory;
- `games/<gameId>.db`, one per game (the id is 32 lowercase hex characters),
  created with the game and removed when it is deleted.

Every file uses `.db` and lives under the data directory, so a backup that
finds `*.db` (and `*.sqlite`, `*.sqlite3`) recursively picks up every
database, including games created after start-up.

**Open settings.** Every database, including a game's when it is opened, goes
through one helper (`src/db/open-database.ts`), so each one gets:

- `journal_mode = WAL`: write-ahead logging; a power cut cannot corrupt the
  database;
- `synchronous = NORMAL`: far fewer fsyncs than `FULL`. The trade-off: after a
  power cut the last transactions committed before it may be rolled back
  (the database stays consistent);
- `busy_timeout = 5000`: wait up to 5 s for a lock rather than erroring.

## Backups

With WAL, an online backup of any database while the app is serving is safe
and consistent, a game in play included:

```bash
sqlite3 /home/bridgebox/data/game-index.db ".backup '/path/to/backup.db'"
```

No downtime or coordination is needed. The provisioning repository runs this
on an hourly timer across every database it finds (**to confirm** the
current schedule there). The app's part is to keep every file discoverable
under the data directory and never do anything that would make a live
`.backup` unsafe.

To restore, stop the app, put the backed-up files back in the data directory
(a game's file under `games/`), remove any `-wal` and `-shm` files left beside
them, and start the app. A game's row in `game-index.db` and its own file are
a pair: restore them from the same backup.

## Startup, shutdown and recovery

**Startup.** `server.ts` starts Next.js and the socket server on one port,
then resumes the session timers. Migrations do not run at start-up for the
four always-open databases (they run at build time); a game's database is
migrated when it is opened, so a game created by an earlier release picks up
new migrations the first time it is used after an update.

**Shutdown.** On `SIGINT` or `SIGTERM` (a service restart, a reboot, a
power-down through the OS) the server stops accepting connections, closes
Socket.IO, checkpoints the WAL (`wal_checkpoint(TRUNCATE)`) and closes every
open database, the per-game ones included. This leaves no `-wal` or `-shm`
growth and avoids "database is locked" on the next start. A 10 s watchdog
forces the exit if a close hangs.

**Power loss.** A power cut skips the clean shutdown. The database stays
consistent and the next open replays the log, but with `synchronous = NORMAL`
the last transactions committed before the cut (typically the last moment's
writes) may be rolled back. A device whose result was lost that way sees it as
not entered on its next read and enters it again. A result a device had sent
but the server had not committed is lost the same way.

**Timers across a restart.** Each section's timer is saved on every change,
with the wall-clock time its phase started. At start-up a timer still within
its phase carries on; one whose phase ran out while the box was off is paused
at 0:00 and flagged to the director; paused, finished, not-started and Swiss
waiting timers are left alone. Details: [Real-time updates → Restart
recovery](realtime.md#restart-recovery).

**Devices.** Every screen rejoins and reads again when its connection comes
back, so phones recover on their own after a restart. See
[Reconnecting](realtime.md#reconnecting), including the one case that does
not recover (a seat renumbered or evicted while the device was offline).

## Health check

`GET /healthz` answers `200` only when the app can serve requests and reach
its always-open core databases (`game-index`, `players`, `system`) with a
cheap `SELECT 1`, and `503` otherwise. The device watchdog polls it (about
every two minutes, **to confirm** in the provisioning repository) to catch
a process that is alive but not serving, which a crash-restart does not.
The body also reports the running version and commit:

```json
{
  "status": "ok",
  "version": "0.1.0",
  "commit": null,
  "checks": { "game-index": "ok", "players": "ok", "system": "ok" }
}
```

## Logging

The server logs through one structured logger (pino, `src/lib/log.ts`). All
server code logs through it; `console.*` in server code fails lint
(`no-console`). CLI scripts, migrations, tests and React components are
exempt.

- **Format and level.** In production each line is one JSON object on stdout,
  for the journal. In development it is pretty-printed. `LOG_LEVEL` sets the
  level (`fatal`, `error`, `warn`, `info`, `debug`, `trace`; default `info`).
  `debug` adds socket connects and disconnects and engine connection errors.
- **Reading logs on the box** (assuming the systemd unit, above):

  ```bash
  journalctl -u bridge-box -f
  journalctl -u bridge-box --since "1 hour ago"
  ```

  Pipe archived JSON through `pino-pretty` to read it off the box.

- **Correlation ids.** Every HTTP request and socket event gets a
  `correlationId` on a child logger, so all lines for one request share it.
  HTTP reads an incoming `x-correlation-id` header (or makes one) and echoes it
  on the response, so an id a user reports leads straight to the server log.
- **Redaction.** Player and director tokens, secret keys, the `x-admin-token`
  header, EBU and national ids and seat-transfer codes are logged as
  `[redacted]` wherever they appear. Log identifiers (game id, section, seat),
  never a token.
- **Errors.** An unhandled error is logged with its stack under `err` and
  never sent to a client: routes answer a generic 500, socket handlers a
  generic "Internal error". Precondition failures (`ClientError` → HTTP 400,
  `HandlerError` → a socket refusal) carry a safe message and are not logged as
  errors. `uncaughtException` is logged `fatal`, shuts down cleanly and exits
  non-zero for a restart; `unhandledRejection` is logged at `error` and the
  process keeps serving.

## Updates and rollback

The update mechanism is the provisioning repository's. The app's side:

- **Which version is running:** `/healthz` (`version`, `commit`) and the
  footer on the main menu. The commit comes from `APP_COMMIT` (or
  `GIT_COMMIT`, `SOURCE_COMMIT`, `VERCEL_GIT_COMMIT_SHA`) at build time, or
  falls back to the `package.json` version.
- **An update** is `npm ci` (online), `npm run build` (offline; it migrates the
  always-open databases), then a restart. Each game's database is migrated
  the first time it is opened afterwards.
- **Migrations are forward only.** Drizzle keeps no down migrations, and an
  earlier release cannot be assumed to run against a database a later one has
  migrated. A rollback therefore means the earlier build **and** the backup of
  the data directory taken before the update. Back up (or confirm the hourly
  backup has run) before every update. **To confirm:** whether the
  provisioning repository's update takes that backup itself.
- Avoid updating during a session: the restart itself is safe (timers and
  devices recover, above), but a migration that changes a table in use is not
  something to test in front of a club.

## WiFi handoff

The app commits a chosen network by writing `WIFI_CONFIG_PATH`, which a
watcher on the box reads to connect. The write is atomic (a temp file in the
same directory, fsync, rename) through `writeWifiConfig` in
`src/lib/system/wifi-config.ts`; see the WiFi rule in
[`architecture.md`](architecture.md#conventions).

## Outstanding checks on a Bridge Box

Nothing in this repository has been measured or soak-tested on a Bridge Box.
Every timing figure in the docs is from a development machine. These are
still to do on the appliance:

| Check                                                                                             | How                                                                                                                                                             | Status            |
| ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| Results benchmark on the Pi (leaderboard, scorecard, a burst of 15 results)                       | `npm run bench:results -- --json /tmp/bench-pi.json`, with the app stopped; see [the baseline](design/results-benchmark-baseline.md#running-it-on-a-bridge-box) | Not run           |
| 30 devices reading again after one change (42–78 ms on an Apple M2)                               | A full room on the box's hotspot, or a scripted equivalent                                                                                                      | Not run           |
| Build time and memory of `npm run build` on the Pi, offline                                       | The offline build check above, timed                                                                                                                            | Not recorded      |
| Power cut during play: no committed result lost, timers resume, devices recover                   | Pull the power mid-round; check the game, the timer screen and the players' screens                                                                             | Not recorded      |
| A running timer across a reboot keeps time (relies on the clock battery)                          | Reboot mid-phase; compare with a watch                                                                                                                          | Not recorded      |
| Update and rollback with a migration, on real data                                                | Update a box with a game in progress on a copy of its data; roll back with the backup                                                                           | Not recorded      |
| The hand-run end-to-end plan                                                                      | [`docs/e2e/`](e2e/README.md)                                                                                                                                    | Not recorded here |
| Which process manager the image uses (PM2 or systemd), the backup schedule, the watchdog interval | The provisioning repository                                                                                                                                     | To confirm        |
