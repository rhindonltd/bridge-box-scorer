/**
 * Results benchmark (manual tool, not part of the test suite).
 *
 * Seeds throwaway games of several sizes, then times the server-side work
 * behind the live results screens and reports:
 *
 *   - time (median / p95 / max, in ms) and SQL statements per call for
 *     `buildLeaderboards`, `buildPairScorecard`, `buildTravellerPayload` and
 *     `getBoardInstances`;
 *   - JSON size of what each call returns (an approximation of what Socket.IO
 *     or an HTTP response would carry);
 *   - each of those both with nothing changed since the last call and just
 *     after a write (which the score cache must not survive);
 *   - a burst: N board results landing back to back, each a real write to the
 *     game, the real `notifyGameChanged` (a `game:changed` notification),
 *     then every open screen asking again through the real HTTP route, with 0, 5 and 10 scorecards open plus one
 *     leaderboard display. `better-sqlite3` is synchronous and the awaits in
 *     that path only yield to microtasks, so each result's recompute is one
 *     uninterrupted block: the server handles no other request or socket
 *     message while it runs. (In the live server, handlers for different
 *     results can interleave between blocks; the total is a lower bound on
 *     the time the last viewer waits.)
 *
 * Run (from the project root):
 *
 *   npm run bench:results                      # every size
 *   npm run bench:results -- --sizes small     # one or more of the size names
 *   npm run bench:results -- --runs 30 --burst 15
 *   npm run bench:results -- --json bench.json # also write the raw numbers
 *
 * Data goes to a fresh directory under the OS temp dir, removed at the end, so
 * it never touches real club data. On a Bridge Box, run it over SSH with the
 * app stopped (`sudo systemctl stop bridge-box`) so the numbers are not shared
 * with a live session, and restart afterwards. Numbers from a development
 * machine are not numbers for the appliance: label them as such.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";

// Throwaway data directories, set before any database module is loaded.
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "e2e-bench-"));
process.env.DATABASE_URL = dataDir;
process.env.DATABASE_GAMES_URL = path.join(dataDir, "games");
process.env.LOG_LEVEL = "silent";

interface SizeSpec {
  name: string;
  label: string;
  scoring: "MP" | "XIMP" | "TEAMS_IMP_VP" | "SWISS_PAIRS_MP";
  tables: number;
  rounds: number;
  boardsPerRound: number;
  sections?: number;
}

/**
 * Game sizes. Mitchell needs an odd table count. The real board and row
 * counts are measured from the seeded game and printed, so these labels are
 * only a guide.
 */
const SIZES: SizeSpec[] = [
  {
    name: "small",
    label: "13 tables, 13 rounds x 2 boards (MP)",
    scoring: "MP",
    tables: 13,
    rounds: 13,
    boardsPerRound: 2,
  },
  {
    name: "medium",
    label: "21 tables, 9 rounds x 3 boards (MP)",
    scoring: "MP",
    tables: 21,
    rounds: 9,
    boardsPerRound: 3,
  },
  {
    name: "large",
    label: "31 tables, 9 rounds x 3 boards (MP)",
    scoring: "MP",
    tables: 31,
    rounds: 9,
    boardsPerRound: 3,
  },
  {
    name: "wide",
    label: "25 tables, 25 rounds x 1 board (MP): 25-line travellers",
    scoring: "MP",
    tables: 25,
    rounds: 25,
    boardsPerRound: 1,
  },
  {
    name: "ximp",
    label: "13 tables, 13 rounds x 2 boards (Cross-IMP)",
    scoring: "XIMP",
    tables: 13,
    rounds: 13,
    boardsPerRound: 2,
  },
  {
    name: "sections",
    label: "2 sections x 11 tables, 11 rounds x 2 boards (MP)",
    scoring: "MP",
    tables: 11,
    rounds: 11,
    boardsPerRound: 2,
    sections: 2,
  },
  {
    name: "teams",
    label: "9 teams, American Whist, 3 boards per round (Teams IMP VP)",
    scoring: "TEAMS_IMP_VP",
    tables: 9,
    rounds: 8,
    boardsPerRound: 3,
  },
];

function getFlag(flag: string): string | undefined {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const RUNS = Number(getFlag("--runs") ?? 15);
const BURST = Number(getFlag("--burst") ?? 15);
const SCORECARD_SEATS_OPEN = [0, 5, 10];
const wanted = getFlag("--sizes")?.split(",");
const jsonOut = getFlag("--json");

interface Stat {
  medianMs: number;
  p95Ms: number;
  maxMs: number;
  queries: number;
  bytes: number;
}

/** Counts every statement `better-sqlite3` prepares, process-wide. */
const counter = { prepares: 0 };

async function installQueryCounter(): Promise<void> {
  const Database = (await import("better-sqlite3")).default;
  const original = Database.prototype.prepare;
  Database.prototype.prepare = function (
    this: unknown,
    ...args: Parameters<typeof original>
  ) {
    counter.prepares += 1;
    return original.apply(this as never, args);
  } as typeof original;
}

function percentile(sorted: number[], p: number): number {
  const i = Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1);
  return sorted[Math.max(0, i)];
}

/** Time `fn` RUNS times (after two warm-ups); count its statements once. */
async function measure(fn: () => Promise<unknown>): Promise<Stat> {
  await fn();
  await fn();
  const before = counter.prepares;
  const sample = await fn();
  const queries = counter.prepares - before;
  const bytes = JSON.stringify(sample ?? null).length;
  const times: number[] = [];
  for (let i = 0; i < RUNS; i++) {
    const start = performance.now();
    await fn();
    times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  return {
    medianMs: percentile(times, 0.5),
    p95Ms: percentile(times, 0.95),
    maxMs: times[times.length - 1],
    queries,
    bytes,
  };
}

/**
 * Like {@link measure}, but with a write to the game before every call, so no
 * call can be answered from the score cache: the cost right after a result.
 */
async function measureCold(
  fn: () => Promise<unknown>,
  write: () => Promise<unknown>,
): Promise<Stat> {
  await write();
  await fn();
  await write();
  const before = counter.prepares;
  const sample = await fn();
  const queries = counter.prepares - before;
  const times: number[] = [];
  for (let i = 0; i < RUNS; i++) {
    await write();
    const start = performance.now();
    await fn();
    times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  return {
    medianMs: percentile(times, 0.5),
    p95Ms: percentile(times, 0.95),
    maxMs: times[times.length - 1],
    queries,
    bytes: JSON.stringify(sample ?? null).length,
  };
}

const fmt = (n: number) => (n >= 100 ? n.toFixed(0) : n.toFixed(1));
const kb = (bytes: number) => (bytes / 1024).toFixed(1);

function row(label: string, s: Stat): string {
  return `| ${label} | ${fmt(s.medianMs)} | ${fmt(s.p95Ms)} | ${fmt(s.maxMs)} | ${s.queries} | ${kb(s.bytes)} |`;
}

async function runSize(spec: SizeSpec) {
  const { seedGame } = await import("@/scripts/e2e/seed-game");
  const { requireGameDb } = await import("@/db/game");
  const { boards } = await import("@/db/game/tables/boards");
  const { count, countDistinct } = await import("drizzle-orm");
  const { buildLeaderboards } =
    await import("@/services/results/leaderboard-service");
  const { buildPairScorecard } =
    await import("@/services/results/scorecard-service");
  const { getBoardInstances } =
    await import("@/services/results/traveller-service");
  const { buildTravellerPayload } =
    await import("@/services/results/traveller-payload");
  const { notifyGameChanged } = await import("@/socket/broadcast/game-changed");
  const { NextRequest } = await import("next/server");
  const leaderboardRoute =
    await import("@/app/api/games/[gameId]/leaderboard/route");
  const scorecardRoute =
    await import("@/app/api/games/[gameId]/scorecard/[seat]/route");

  console.log(`\n## ${spec.name}: ${spec.label}\n`);
  const seedStart = performance.now();
  const game = await seedGame({
    scoring: spec.scoring,
    tables: spec.tables,
    rounds: spec.rounds,
    boardsPerRound: spec.boardsPerRound,
    play: "all",
    scenario: spec.sections ? { sections: spec.sections } : undefined,
  });
  const db = requireGameDb(game.gameId);
  const [shape] = await db
    .select({
      rows: count(),
      distinctBoards: countDistinct(boards.boardNumber),
    })
    .from(boards);
  const seatNames = Object.keys(game.seats);
  // A real change to the game, as a result or a ruling would make: flips one
  // board's director result between two contracts.
  const { overrideBoardResult } =
    await import("@/db/game/actions/set-board-result");
  const [someRow] = await db.select().from(boards).limit(1);
  let flip = false;
  const writeResult = () => {
    flip = !flip;
    return overrideBoardResult(db, someRow, (flip ? "4SN=" : "3NTN=") as never);
  };
  console.log(
    `Seeded in ${((performance.now() - seedStart) / 1000).toFixed(1)} s: ` +
      `${seatNames.length} seats, ${shape.distinctBoards} boards, ` +
      `${shape.rows} board rows, ${game.boardsPlayed} results confirmed.\n`,
  );

  const table: string[] = [
    "| Call | median ms | p95 ms | max ms | SQL statements | JSON KB |",
    "| --- | ---: | ---: | ---: | ---: | ---: |",
  ];
  const raw: Record<string, unknown> = {
    spec,
    boards: shape.distinctBoards,
    boardRows: shape.rows,
    seats: seatNames.length,
  };

  const leaderboard = await measure(() => buildLeaderboards(db, game.gameId));
  table.push(row("buildLeaderboards, nothing changed", leaderboard));
  raw.leaderboard = leaderboard;
  const leaderboardCold = await measureCold(
    () => buildLeaderboards(db, game.gameId),
    writeResult,
  );
  table.push(row("buildLeaderboards, just after a write", leaderboardCold));
  raw.leaderboardCold = leaderboardCold;

  if (game.gameType === "PAIRS") {
    // First, middle and last seat: the scorecard cost does not depend much on
    // which seat, so the spread shows the noise.
    const sample = [
      seatNames[0],
      seatNames[Math.floor(seatNames.length / 2)],
      seatNames[seatNames.length - 1],
    ];
    for (const seat of sample) {
      const s = await measure(() => buildPairScorecard(db, game.gameId, seat));
      table.push(row(`buildPairScorecard (${seat}), nothing changed`, s));
      const c = await measureCold(
        () => buildPairScorecard(db, game.gameId, seat),
        writeResult,
      );
      table.push(row(`buildPairScorecard (${seat}), just after a write`, c));
    }
    // All seats once each: what opening every scorecard costs in one go.
    await writeResult();
    const allStart = performance.now();
    const allBefore = counter.prepares;
    for (const seat of seatNames) {
      await buildPairScorecard(db, game.gameId, seat);
    }
    const allMs = performance.now() - allStart;
    const allQueries = counter.prepares - allBefore;
    table.push(
      `| buildPairScorecard, all ${seatNames.length} seats once after a write | ${fmt(allMs)} | | | ${allQueries} | |`,
    );
    raw.scorecardAllSeats = { ms: allMs, queries: allQueries };
  }

  const traveller = await measure(() => buildTravellerPayload(db, 1));
  table.push(row("buildTravellerPayload (board 1)", traveller));
  raw.traveller = traveller;

  const instances = await measure(() => getBoardInstances(db, 1));
  table.push(row("getBoardInstances (board 1)", instances));
  raw.boardInstances = instances;

  console.log(table.join("\n"));

  // The burst: BURST results land back to back. Each is a real write, then
  // the real `notifyGameChanged` (a `game:changed` notification), then
  // every open screen asks again over HTTP through the real route: the
  // leaderboard display, and K pairs each on their own scorecard. This is the
  // worst case, with each result far enough apart that no two share a
  // refetch (the client coalesces notifications within 100 ms).
  console.log(
    `\nBurst of ${BURST} results, each followed by every open screen asking ` +
      `again over HTTP (leaderboard display open, 3 repeats, median shown):\n`,
  );
  const burstTable = [
    "| Scorecards open | total ms (server blocked) | per result ms | SQL statements | KB sent |",
    "| ---: | ---: | ---: | ---: | ---: |",
  ];
  const burstRaw: unknown[] = [];
  const pairsGame = game.gameType === "PAIRS";
  const params = <T extends Record<string, string>>(p: T) => ({
    params: Promise.resolve(p),
  });
  const noIo = { to: () => ({ emit: () => true }) };
  for (const open of SCORECARD_SEATS_OPEN) {
    if (open > 0 && !pairsGame) continue;
    const viewers = seatNames.slice(0, open);
    const totals: number[] = [];
    let last = { queries: 0, kb: 0 };
    for (let rep = 0; rep < 3; rep++) {
      let bytes = 0;
      const before = counter.prepares;
      const start = performance.now();
      for (let b = 1; b <= BURST; b++) {
        await writeResult();
        notifyGameChanged(game.gameId, ["results"], noIo as never, ["A"]);
        const board = await leaderboardRoute.GET(
          new NextRequest(
            `http://localhost/api/games/${game.gameId}/leaderboard`,
          ),
          params({ gameId: game.gameId }),
        );
        bytes += (await board.text()).length;
        for (const seat of viewers) {
          const card = await scorecardRoute.GET(
            new NextRequest(
              `http://localhost/api/games/${game.gameId}/scorecard/${seat}`,
              { headers: { "x-player-token": game.seats[seat].token } },
            ),
            params({ gameId: game.gameId, seat }),
          );
          bytes += (await card.text()).length;
        }
      }
      totals.push(performance.now() - start);
      last = { queries: counter.prepares - before, kb: bytes / 1024 };
    }
    totals.sort((a, b) => a - b);
    const total = totals[Math.floor(totals.length / 2)];
    burstTable.push(
      `| ${open} | ${fmt(total)} | ${fmt(total / BURST)} | ${last.queries} | ${last.kb.toFixed(0)} |`,
    );
    burstRaw.push({ open, totalMs: total, ...last });
  }
  console.log(burstTable.join("\n"));
  raw.burst = burstRaw;
  return raw;
}

async function main() {
  console.log(
    `# Results benchmark\n\n` +
      `- Machine: ${os.cpus()[0]?.model ?? "unknown CPU"} x ${os.cpus().length}, ` +
      `${(os.totalmem() / 1024 ** 3).toFixed(1)} GB RAM, ${os.platform()} ${os.arch()}\n` +
      `- Node ${process.version}, runs per call: ${RUNS}, burst size: ${BURST}\n` +
      `- Data directory (deleted at the end): ${dataDir}`,
  );

  await installQueryCounter();
  const { runGameIndexMigrations } = await import("@/db/game-index/migrate");
  const { runSystemMigrations } = await import("@/db/system/migrate");
  const { runPlayersMigrations } = await import("@/db/players/migrate");
  const { runCatalogMigrations } =
    await import("@/modules/movement-catalog/server");
  await runGameIndexMigrations();
  await runSystemMigrations();
  await runPlayersMigrations();
  await runCatalogMigrations();

  const results: unknown[] = [];
  for (const spec of SIZES) {
    if (wanted && !wanted.includes(spec.name)) continue;
    try {
      results.push(await runSize(spec));
    } catch (err) {
      console.log(`\nSKIPPED ${spec.name}: ${(err as Error).message}`);
    }
  }
  if (jsonOut) {
    fs.writeFileSync(jsonOut, JSON.stringify(results, null, 2));
    console.log(`\nRaw numbers written to ${jsonOut}`);
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    const { closeAllDatabases } = await import("@/db/open-database");
    closeAllDatabases();
    fs.rmSync(dataDir, { recursive: true, force: true });
  });
