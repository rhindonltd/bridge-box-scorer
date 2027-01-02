import { test, expect, type Page } from "@playwright/test";

import { applyRuling, hubChoices, openHub } from "../fixtures/director-rulings";
import {
  parseScore,
  readScoreTables,
  tableWithHeader,
} from "../fixtures/score-tables";
import {
  closeDevices,
  openDirector,
  seedGame,
  type SeedGameOptions,
} from "../fixtures/seeded-game";
import { dismissSwissDrawPrompts } from "../fixtures/swiss-round";

/**
 * A director ruling end to end: the hub on a Swiss Pairs traveller offers the
 * rulings for that kind of game, voiding a match saves, and the standings
 * update. (Overriding a result to a contract or an adjusted score is covered
 * in director-override.)
 *
 * The rest is checked without a browser:
 * - which rulings each kind of game offers: rulingOptionsFor in
 *   director-ruling.test.ts and StepAdjustmentType.test.tsx;
 * - what each ruling does to the scores, from the ruling writer to the
 *   standings: src/services/results/ruling-scoring.int.test.ts (teams void 40% / 60%,
 *   a removed board's 3 IMPs, mismatches) and pairs-void-scoring.int.test.ts;
 * - cancel / foul board: CorrectResultPage.test.tsx (the event sent) and
 *   set-board-result.int.test.ts (what is stored).
 */

/** A 4-table field for the Swiss rulings (Swiss Teams needs an even field). */
const SWISS_GAME = {
  tables: 4,
  rounds: 3,
  boardsPerRound: 2,
  play: "all",
} satisfies Omit<SeedGameOptions, "scoring">;

/**
 * Open the room-display leaderboard and wait for its rows. A saved ruling ends
 * on the manage menu, whose own redirects can still be landing; retry until the
 * leaderboard is what's actually on screen.
 */
async function openLeaderboard(page: Page, gameId: string): Promise<void> {
  await expect(async () => {
    await page
      .goto(`/game/${gameId}/display/leaderboard`, { waitUntil: "commit" })
      .catch(() => {});
    await expect(page).toHaveURL(/\/display\/leaderboard$/, { timeout: 2000 });
    await expect(page.getByTestId("leaderboard-row").first()).toBeVisible({
      timeout: 5000,
    });
  }).toPass({ timeout: 30000 });
}

test.describe("Director rulings", () => {
  test("Swiss pairs: voiding a match removes it from the field and credits the pairs by fault", async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const game = await seedGame({
      ...SWISS_GAME,
      scoring: "SWISS_PAIRS_MP",
      eventName: `Rulings swiss void ${Date.now()}`,
    });
    const director = await openDirector(browser, game);
    await dismissSwissDrawPrompts(director);

    /** Round 1 VP by pair, read from the leaderboard's pair table. */
    const roundOneVp = async (): Promise<Record<string, number>> => {
      await openLeaderboard(director, game.gameId);
      const table = tableWithHeader(await readScoreTables(director), "PAIR");
      const out: Record<string, number> = {};
      for (const row of table.rows) out[row[1]] = parseScore(row[2]);
      return out;
    };

    try {
      await openHub(director, game.gameId, 1, "traveller-row-1-1");
      expect(await hubChoices(director)).toEqual([
        "Enter Contract",
        "Adjusted Score",
        "Weighted Score",
        "Cancel / Foul Board",
        "Mark Played Reversed",
        "Void Match (Pairs)",
        "Mismatch (Swiss)",
      ]);

      const before = await roundOneVp();
      const ns = "PA1NS North PA1NS South";
      const ew = "PA1EW North PA1EW South";
      // The scores handed out are 20 VP a match, whatever the result.
      expect(before[ns] + before[ew]).toBe(20);

      // Table 1's opponents (EW) were at fault: this table is compensated, the
      // opponents are penalised.
      await applyRuling(
        director,
        game.gameId,
        1,
        "traveller-row-1-1",
        "Void Match (Pairs)",
        /Opponents \(EW\) at fault/,
      );
      const after = await roundOneVp();
      expect(after[ns]).toBeGreaterThan(10);
      expect(after[ew]).toBeLessThan(10);
      expect(after[ns] + after[ew]).toBe(20);

      // The voided match no longer counts in the field the others are scored
      // against, so the whole round still hands out 20 VP a match.
      const total = Object.values(after).reduce((a, b) => a + b, 0);
      expect(total).toBe(80);
    } finally {
      await closeDevices(director);
    }
  });
});
