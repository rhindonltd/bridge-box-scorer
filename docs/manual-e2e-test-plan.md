# Manual End-to-End Test Plan — moved

This single-file plan has been replaced by a test suite under
**[`docs/e2e/`](e2e/README.md)**, with one file for each button on the home screen.

Start at **[`docs/e2e/README.md`](e2e/README.md)**. It has the device and environment
setup, how to build a game in a known state with one script (so you can test a
feature without playing every board by hand), and links to each test file:

| File                                               | Covers                                                                                                                 |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| [`e2e/01-create-game.md`](e2e/01-create-game.md)   | Create form, setup menu, tables, movement, timer setup, seating, the start rules                                       |
| [`e2e/02-join-game.md`](e2e/02-join-game.md)       | Taking a seat, dual-side play, scorecard, change device, Call Director, withdrawing, late arrivals, handovers          |
| [`e2e/03-manage-game.md`](e2e/03-manage-game.md)   | Manage menu, sharing, travellers, rulings, deals, Swiss draw, timer controls, Pairs and Teams screens, special scoring |
| [`e2e/04-export-game.md`](e2e/04-export-game.md)   | Finalise, USEBIO and PBN export, tournament level, uploads, reopen                                                     |
| [`e2e/05-display-game.md`](e2e/05-display-game.md) | Leaderboards for every scoring method, the timer screen, multi-section display                                         |
| [`e2e/06-settings.md`](e2e/06-settings.md)         | Settings, WiFi, club details, BridgeWebs, Cloud Backup, admin key                                                      |
| [`e2e/coverage-matrix.md`](e2e/coverage-matrix.md) | What logic each file covers                                                                                            |

The scripts that build a game in a known state are in
[`e2e/scripts/`](e2e/scripts/README.md). They run the seeder at
`src/scripts/seed-e2e-fixture.ts`, which is also available as
`npm run seed:e2e -- --scoring <METHOD> --play <all|partial|round1|none>`.
