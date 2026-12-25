import { test, expect, Page } from "@playwright/test";

import { createGame } from "../fixtures/game-create";
import {
  setTableCount,
  pickSwissMovement,
  startGame,
} from "../fixtures/game-setup";
import { seatSingleSectionFieldOnDevices } from "../fixtures/join";
import { deleteGame } from "../fixtures/delete-game";
import { closeSeatDevices, newParticipant, gotoStable } from "./support";
import { confirmRound, materializedRounds } from "../fixtures/swiss-round";

/**
 * The "draw the next round?" prompt in a Swiss event.
 *
 * Once every result for a round is in, a director on a manage screen is asked
 * whether to draw the next round. Cancel leaves them where they are and the
 * round is not asked about again; Draw takes them to the Movement screen,
 * where the draw is made. Player devices never see the prompt.
 */

test.describe("Swiss draw prompt", () => {
  test("asks the director once per round; Cancel stays, Draw opens the Movement screen", async ({
    browser,
  }) => {
    test.setTimeout(150_000);

    const tables = 2;
    const directorPage = await newParticipant(browser);
    const { gameId } = await createGame(directorPage, {
      eventName: `Swiss Prompt ${Date.now()}`,
      recordOpeningLead: false,
      gameType: "SWISS_PAIRS",
    });

    let seats: Record<string, Page> = {};
    try {
      await setTableCount(directorPage, tables);
      await pickSwissMovement(directorPage);
      seats = await seatSingleSectionFieldOnDevices(
        () => newParticipant(browser),
        gameId,
        tables,
      );
      await startGame(directorPage, gameId);

      const managePath = `/game/${gameId}/manage`;
      // The dialog's own root has no box (its panel is fixed-position), so
      // visibility is checked on its heading.
      const heading = (page: Page, round: number) =>
        page.getByRole("heading", { name: `Round ${round} is complete` });
      const dialog = directorPage.getByRole("dialog", {
        name: "Round 1 is complete",
      });

      // Before the round is scored, no prompt.
      await gotoStable(directorPage, managePath);
      await expect(
        directorPage.getByRole("heading", { name: /is complete/ }),
      ).toHaveCount(0);

      // Score round 1: the director's open manage screen is asked.
      await confirmRound(gameId, 1, tables);
      await expect(heading(directorPage, 1)).toBeVisible({ timeout: 15000 });
      await expect(
        dialog.getByText("All results for round 1 are in. Draw round 2 now?"),
      ).toBeVisible();

      // A player device is never asked.
      const player = Object.values(seats)[0];
      await expect(
        player.getByRole("heading", { name: /is complete/ }),
      ).toHaveCount(0);

      // Cancel keeps the director where they are, and nothing is drawn.
      await dialog.getByRole("button", { name: "Cancel" }).click();
      await expect(heading(directorPage, 1)).toBeHidden({ timeout: 15000 });
      expect(new URL(directorPage.url()).pathname).toBe(managePath);
      expect(materializedRounds(gameId)).toBe(1);

      // Round 1 is not asked about again, even after a reload.
      await directorPage.reload();
      await expect(
        directorPage.getByRole("button", { name: "Draw round 2" }),
      ).toHaveCount(0);

      // Draw round 2 from the Movement screen, then score it from elsewhere.
      await gotoStable(directorPage, `/game/${gameId}/manage/movement`);
      await directorPage.getByTestId("draw-next-round").click();
      await directorPage.getByTestId("draw-confirm").click();
      await expect(directorPage.getByTestId("draw-notice")).toBeVisible({
        timeout: 15000,
      });
      expect(materializedRounds(gameId)).toBe(2);

      await gotoStable(directorPage, managePath);
      await confirmRound(gameId, 2, tables);
      const round2 = directorPage.getByRole("dialog", {
        name: "Round 2 is complete",
      });
      await expect(heading(directorPage, 2)).toBeVisible({ timeout: 15000 });

      // Draw takes the director to the Movement screen, ready to draw round 3.
      await round2.getByRole("button", { name: "Draw round 3" }).click();
      await directorPage.waitForURL(
        (url) => url.pathname === `${managePath}/movement`,
        { timeout: 15000 },
      );
      await expect(directorPage.getByTestId("draw-next-round")).toBeEnabled({
        timeout: 15000,
      });
      expect(materializedRounds(gameId)).toBe(2);
    } finally {
      await deleteGame(directorPage, gameId);
      await directorPage.context().close();
      await closeSeatDevices(seats);
    }
  });
});
