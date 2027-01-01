# Results benchmark: baseline before the real-time changes

Measured with `npm run bench:results` (`src/scripts/bench-results.ts`) on the
code as it stood before any real-time or scorecard change. Later tasks compare
against these numbers.

**These numbers are from a development machine, not a Bridge Box.** Machine:
Apple M2 Pro, 12 cores, 16 GB, macOS, Node 24.19. Each call ran 15 times after
two warm-ups. A Raspberry Pi is slower for single-threaded work, so read the
figures as a lower bound and re-run on the appliance (below).

## What the script measures

- Time, SQL statements prepared and JSON size for `buildLeaderboards`,
  `buildPairScorecard`, `buildTravellerPayload` and `getBoardInstances`, on
  seeded, fully played games.
- A burst of 15 results through the real `broadcastResultsChanged`, with one
  leaderboard display open and 0, 5 and 10 scorecards open. `better-sqlite3` is
  synchronous and the awaits on that path yield only to microtasks, so each
  result's recompute is one uninterrupted block, and the burst total is time
  when the server handled nothing else.

## Results (development machine)

| Game                                  | Board rows | Leaderboard ms | Scorecard ms | Scorecard SQL statements | Leaderboard JSON KB |
| ------------------------------------- | ---------: | -------------: | -----------: | -----------------------: | ------------------: |
| 13 tables, 26 boards, MP              |        338 |            3-5 |           12 |                      148 |                  40 |
| 13 tables, 26 boards, Cross-IMP       |        338 |              2 |           11 |                      148 |                  41 |
| 2 sections of 11 tables, 22 boards    |        484 |              3 |           13 |                      128 |                  68 |
| 21 tables, 63 boards, MP              |        567 |              3 |           14 |                      153 |                  65 |
| 25 tables, 25 boards, MP (wide)       |        625 |              4 |           16 |                      143 |                  77 |
| 31 tables, 93 boards, MP              |        837 |              5 |           17 |                      153 |                  96 |
| 9 teams, American Whist, Teams IMP VP |        216 |              3 |      (pairs) |                        - |                  14 |

Traveller and board-instance reads take 0.3 to 0.7 ms and 5 to 12 statements in
every case. The traveller JSON is 2 to 7 KB and a scorecard is about 3 KB.

Burst of 15 results (leaderboard display open), server blocked for:

| Game                 | 0 scorecards open | 5 open | 10 open |
| -------------------- | ----------------: | -----: | ------: |
| 13 tables, 26 boards |             37 ms | 890 ms |  1.75 s |
| 25 tables, 25 boards |             61 ms |  1.2 s |  2.35 s |
| 31 tables, 93 boards |             72 ms |  1.4 s |   2.7 s |

With 10 scorecards open, a burst of 15 results runs 21,500 to 23,000 SQL
statements. With none open it runs 120.

## What the numbers say

- The leaderboard is cheap (2 to 5 ms, 8 statements). Recomputing it once per
  result is not a problem on this machine.
- The scorecard costs 10 to 17 ms because it runs a full `scoreGame` and then
  about 5 statements per board played (the N+1 loop in
  `src/services/scorecard-service.ts`). It is 90% of the burst cost.
- Cost grows linearly with the number of open scorecards, because each result
  recomputes every open scorecard.
- Earlier estimates from reading the code (10 to 30 s for the same burst) were
  too high for this machine. They are not ruled out on a Pi, which is why the
  appliance run matters.

## Running it on a Bridge Box

1. Stop the app so the numbers are not shared with a live session:
   `sudo systemctl stop bridge-box`.
2. From the project directory: `npm run bench:results -- --json /tmp/bench-pi.json`.
   It writes to a temporary directory under the OS temp dir and removes it at
   the end; it never touches the club's data.
3. Restart the app: `sudo systemctl start bridge-box`.
4. Add the Pi's table next to this one, labelled with the model and RAM.

Useful flags: `--sizes small,wide` (names: `small`, `medium`, `large`, `wide`,
`ximp`, `sections`, `teams`), `--runs 30`, `--burst 15`.

## After Task 5: the scorecard reads every board in one pass

Same machine and settings, run with `npm run bench:results`. The scorecard used
to read each board it shows with a query of its own; it now reads them all at
once (`getRuledInstancesByBoard`). Every figure it shows is unchanged: 20
golden scenarios covering every seat match exactly
(`src/services/scorecard-golden.int.test.ts`).

| Game                 | Scorecard SQL statements | Scorecard ms | All seats once, ms |
| -------------------- | -----------------------: | -----------: | -----------------: |
| 13 tables, 26 boards |            148 to **21** |  12 to **4** |     305 to **109** |
| 21 tables, 63 boards |            153 to **21** |  14 to **5** |     625 to **206** |
| 25 tables, 25 boards |            143 to **21** |  16 to **6** |     774 to **316** |
| 31 tables, 93 boards |            153 to **21** |  17 to **7** |    1070 to **406** |
| 2 sections of 11     |            128 to **21** |  12 to **5** |     546 to **226** |

The statement count is now the same for every session size, and a test holds it
there (`src/services/scorecard-queries.int.test.ts`).

Burst of 15 results, leaderboard display open, server blocked for:

| Game                 |    5 scorecards open |   10 scorecards open |
| -------------------- | -------------------: | -------------------: |
| 13 tables, 26 boards | 890 ms to **339 ms** | 1.75 s to **620 ms** |
| 25 tables, 25 boards |  1.2 s to **534 ms** |  2.35 s to **1.0 s** |
| 31 tables, 93 boards |  1.4 s to **559 ms** |  2.7 s to **1.05 s** |

What is left in each scorecard is one full event score (3 to 5 ms), repeated
for every open scorecard on every result. Sharing that one score between
scorecards is the job of the cache in Task 6.
