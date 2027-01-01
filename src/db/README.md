# Databases

The app keeps its data in five SQLite databases. Each has one folder here (the
movement catalogue's is in its module), its own schema, migrations in
`drizzle/<name>` and a `drizzle.config.<name>.ts`. Every one is opened through
`open-database.ts`, which sets the durability options and shares each
connection between the two bundles (see `docs/architecture.md`).

| Folder                                 | Database                                                 | What it holds                                                                                                                                                                                                             | Opened with                                                        |
| -------------------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `game-index/`                          | `game-index.db`                                          | The list of games: one row per game with its event details and settings (type, scoring, format, date, tables, finalised). What the game lists and the settings screens read.                                              | `getDb()`                                                          |
| `game/`                                | one file per game, `<gameId>.db` in `DATABASE_GAMES_URL` | Everything about one game: sections, seating and occupancy (with each pair's player token), the boards and their results, entries, deals, matches, the timer state. Created when the game is, removed when it is deleted. | `getDb(gameId)` (`null` for no such game), `requireGameDb(gameId)` |
| `system/`                              | `system.db`                                              | The device: login sessions (director and admin), share and seat-transfer codes, club details, settings and stored credentials.                                                                                            | `getDb()`                                                          |
| `players/`                             | `players.db`                                             | The EBU member directory, for the player search. Refreshed from the EBU.                                                                                                                                                  | `getDb()`                                                          |
| `modules/movement-catalog/storage/db/` | `movements.db`                                           | The stored movement library (pairs and teams movements), loaded from the movement files.                                                                                                                                  | the catalog's server entry                                         |

## A game's two halves

A game lives in two places: its row in `game-index` and its own database in
`game/`. They are created and removed together by
`services/setup/create-game-service.ts` (`createBridgeGame` and `createGameDb`)
and the delete route (`deleteBridgeGame` and `removeGameDb`). The table count
the game lists show is copied onto the index row whenever a section's tables
change in the game's database (`services/setup/game-table-count.ts`). The
game-index's table is called `games`; the folder for a game's own database is
`game/`.

The operational names keep the plural: the per-game files are in
`DATABASE_GAMES_URL`, their migrations in `drizzle/games`, and the scripts are
`generate_games_migration` and `run_games_migration`.

## Inside each folder

- `queries/` — named reads, one per file; `actions/` — named writes.
- `tables/` or `schema.ts` — the Drizzle tables. Services import only the row
  types from them (`import type`); ESLint stops them querying directly.
- `index.ts` — opens the database.

Tests share helpers in `test/`: `route-fixture.ts` (real databases for route and
service tests), `db-int-harness.ts` (one fresh database),
`index-game.ts` (a game-index row for a game built by hand).
