import { test, expect, Browser, Page } from "@playwright/test";

import { createGame } from "../fixtures/game-create";
import {
  setTableCount,
  pickFirstMovement,
  startGame,
  openSetupStep,
  addSection,
} from "../fixtures/game-setup";
import { seatTwoTableField } from "../fixtures/join";
import { deleteGame } from "../fixtures/delete-game";
import { newParticipant, pickMovementForSection } from "./support";

/**
 * Session-timer journey (director manage + display, two contexts).
 *
 * Replaces the older tests/timer.spec.ts, which drove a removed "Create/Start"
 * timer UI. The current flow is:
 *   - Pre-start: configure durations on the Timer setup tab. The config
 *     AUTOSAVES on every change (debounced ~400ms) — there is no Save button.
 *     Rounds and boards-per-round are DERIVED from the section's movement and
 *     shown read-only, so they are not typed here.
 *   - On game start: the autosaved config is PROMOTED to a live (paused) timer
 *     (promoteTimerAtGameStart).
 *   - Post-start: /manage/timer shows the live controls (Start/Pause,
 *     Prev/Next phase, adjust ± with an optional "apply to later phases").
 *
 * The timer counts down in real time, so we use short durations and assert
 * observable display states (Round label, PAUSED, MM:SS, Move) with generous
 * timeouts rather than exact remaining values.
 *
 * What each control does to the clock is checked without a browser: the engine
 * (adjust, "apply to all subsequent phases", breaks, next / previous phase) in
 * src/modules/timer/bridge-timer-engine.test.ts; each control's save and
 * broadcast in src/socket/handlers/timer/*.int.test.ts; promotion at the start
 * in src/services/timer/promote-timer.int.test.ts; the director's status panel
 * in TimerLiveView.test.tsx; the display's break screen and section chooser in
 * DisplayTimerPage.test.tsx and TimerPage.test.tsx.
 */

/**
 * Resolves once a section's timer config has autosaved (it saves ~400ms after
 * the last edit), so the test can rely on it having persisted.
 */
function autosaved(page: Page, section: string) {
  return page.waitForResponse(
    (res) =>
      res.request().method() === "PUT" &&
      res.url().endsWith(`/sections/${section}/timer/config`) &&
      res.ok(),
  );
}

/**
 * Open a section's live timer display and wait until it has resolved to a real
 * timer (past the "Connecting…" placeholder). The display requests its snapshot
 * on mount; if it mounts a beat before promotion has propagated it briefly
 * shows "Connecting…", so we reload once as a cheap retry.
 */
async function openTimerDisplay(page: Page, gameId: string): Promise<void> {
  await page.goto(`/game/${gameId}/display/timer`);
  try {
    await expect(page.getByText("Connecting")).toBeHidden({ timeout: 8000 });
  } catch {
    await page.reload();
    await expect(page.getByText("Connecting")).toBeHidden({ timeout: 15000 });
  }
}

/**
 * Open the live timer controls the way a director does once play is under way:
 * Manage Game Menu → Timer.
 */
async function openTimerFromMenu(page: Page, gameId: string): Promise<void> {
  const timer = page.getByRole("button", { name: "Timer", exact: true });
  // `startGame` lands on the menu, but its own redirects can still be landing;
  // retry until the started menu (with its Timer option) is on screen.
  await expect(async () => {
    if (!new RegExp(`/game/${gameId}/manage$`).test(page.url())) {
      await page
        .goto(`/game/${gameId}/manage`, { waitUntil: "commit" })
        .catch(() => {});
    }
    await expect(timer).toBeVisible({ timeout: 5000 });
  }).toPass({ timeout: 30000 });
  await expect(page.getByRole("button", { name: "Set Up Game" })).toHaveCount(
    0,
  );
  await timer.click();
  await page.waitForURL(new RegExp(`/game/${gameId}/manage/timer$`));
  await expect(page.getByText("Timer Controls")).toBeVisible({
    timeout: 15000,
  });
}

/**
 * Set up a started two-table game whose timer was configured BEFORE the game
 * started, so starting promotes it to a live paused timer. Returns the director
 * page and gameId.
 *
 * The config autosaves as fields are edited (no Save button). Total rounds are
 * derived from the movement (the first recommended two-table movement is a
 * 3-round Howell), so the caller does not set them; play/move durations and any
 * break are the only things configured here.
 */
async function setUpStartedGameWithSavedTimer(
  browser: Browser,
  eventName: string,
  config: {
    playSeconds: number;
    moveSeconds: number;
    /** Optional break: after which round, and its duration in minutes. */
    breakAfterRound?: number;
    breakMinutes?: number;
  },
): Promise<{ directorPage: Page; gameId: string }> {
  const directorPage = await newParticipant(browser);
  const { gameId } = await createGame(directorPage, {
    eventName,
    recordOpeningLead: false,
  });

  await setTableCount(directorPage, 2);
  await pickFirstMovement(directorPage);

  // Configure the timer on the standalone Timer manager. The config autosaves
  // on each change; wait for the config view to resolve (the "Session Length"
  // summary is present once the section's derived structure has loaded) before
  // editing, so a save can't no-op on an unresolved section.
  await directorPage.goto(`/game/${gameId}/manage/timer`);
  await expect(directorPage.getByText("Session Length")).toBeVisible({
    timeout: 15000,
  });
  // Each duration field is a StepperInput: a number spinbutton flanked by
  // "Decrease X" / "Increase X" buttons. getByLabel would match all three
  // (their accessible names share the field name), so target the spinbutton.
  const spin = (name: string) =>
    directorPage.getByRole("spinbutton", { name, exact: true });

  // Use "Per Round" timing so the play-phase length equals the entered play
  // duration directly (Per Board would multiply it by boards-per-round, which
  // makes the live-timer duration assertions depend on the movement).
  await directorPage.getByRole("radio", { name: "Per Round" }).check();
  await spin("Play minutes").fill("0");
  await spin("Play seconds").fill(String(config.playSeconds));
  await spin("Move minutes").fill("0");

  if (config.breakAfterRound != null) {
    await directorPage.getByRole("button", { name: "+ Add break" }).click();
    await spin("Break 1 after round").fill(String(config.breakAfterRound));
    await spin("Break 1 duration minutes").fill(
      String(config.breakMinutes ?? 5),
    );
  }

  // The config autosaves ~400ms after the last edit (a debounced PUT to the
  // section timer-config route). Make the final edit while WAITING for that
  // PUT to complete, so the config is definitely persisted before we navigate
  // away to seat/start — a fixed timeout raced the debounce and could leave
  // the game with no configured timer to promote.
  await Promise.all([
    directorPage.waitForResponse(
      (res) =>
        /\/sections\/[^/]+\/timer\/config$/.test(res.url()) &&
        res.request().method() === "PUT" &&
        res.ok(),
      { timeout: 15000 },
    ),
    spin("Move seconds").fill(String(config.moveSeconds)),
  ]);

  // Seat and start the game; starting promotes the autosaved config to live.
  await seatTwoTableField(directorPage, gameId);
  await startGame(directorPage, gameId);

  return { directorPage, gameId };
}

test.describe("Session timer: autosave, promote-on-start, and live control", () => {
  test("a saved timer promotes on start and the director controls drive the display", async ({
    browser,
  }) => {
    test.setTimeout(90_000);

    const { directorPage, gameId } = await setUpStartedGameWithSavedTimer(
      browser,
      `Timer Journey ${Date.now()}`,
      { playSeconds: 30, moveSeconds: 10 },
    );
    const displayPage = await newParticipant(browser);

    try {
      // The display, opened after start, shows the PROMOTED timer via
      // request-on-mount: round 1 of 3. (Promotion starts it running.)
      await openTimerDisplay(displayPage, gameId);
      await expect(displayPage.getByText("Round 1 of 3")).toBeVisible({
        timeout: 15000,
      });

      // Once the game is running, the live controls are reached from the
      // Manage Game Menu's Timer option (Set Up Game, with its Timer tab, is
      // gone).
      await openTimerFromMenu(directorPage, gameId);

      // Pause -> the display shows PAUSED. (Pause is available while running.)
      await directorPage
        .getByRole("button", { name: "Pause", exact: true })
        .click();
      await expect(displayPage.getByText("PAUSED")).toBeVisible({
        timeout: 15000,
      });

      // Start -> the display leaves PAUSED and counts down (MM:SS).
      await directorPage
        .getByRole("button", { name: "Start", exact: true })
        .click();
      await expect(displayPage.getByText("PAUSED")).toBeHidden({
        timeout: 15000,
      });
      await expect(displayPage.getByText(/^\d{2}:\d{2}$/)).toBeVisible({
        timeout: 15000,
      });

      // Next phase -> the move-for-round-2 phase shows on the display.
      await directorPage.getByRole("button", { name: "Next phase" }).click();
      await expect(displayPage.getByText("Move for Round 2")).toBeVisible({
        timeout: 15000,
      });

      // Previous phase -> steps back into a round's play.
      await directorPage
        .getByRole("button", { name: "Previous phase" })
        .click();
      await expect(displayPage.getByText(/Round \d of 3/)).toBeVisible({
        timeout: 15000,
      });
    } finally {
      await deleteGame(directorPage, gameId);
      await directorPage.context().close();
      await displayPage.context().close();
    }
  });
});

test.describe("Timer config screen (pre-start)", () => {
  test("shows a session-length preview and Connecting… on a fresh display", async ({
    browser,
  }) => {
    test.setTimeout(60_000);

    const directorPage = await newParticipant(browser);
    const { gameId } = await createGame(directorPage, {
      eventName: `Timer Config ${Date.now()}`,
      recordOpeningLead: false,
    });
    const displayPage = await newParticipant(browser);

    try {
      await setTableCount(directorPage, 2);
      await pickFirstMovement(directorPage);

      // A display opened before any timer exists shows the "Connecting…"
      // placeholder (no timer state yet).
      await displayPage.goto(`/game/${gameId}/display/timer`);
      await expect(displayPage.getByText("Connecting")).toBeVisible({
        timeout: 15000,
      });

      // The pre-start config screen shows the derived round structure and a
      // session-length preview (it autosaves; there is no Save button and no
      // run controls).
      await directorPage.goto(`/game/${gameId}/manage/timer`);
      await expect(directorPage.getByText("Session Length")).toBeVisible({
        timeout: 15000,
      });
      await expect(directorPage.getByText("Session End")).toBeVisible();
      // No run controls on the pre-start config screen.
      await expect(
        directorPage.getByRole("button", { name: "Start", exact: true }),
      ).toHaveCount(0);
    } finally {
      await deleteGame(directorPage, gameId);
      await directorPage.context().close();
      await displayPage.context().close();
    }
  });

  // NOTE: the invalid-break-timing alert ("Break timing is invalid") is NOT
  // covered here. Triggering it end-to-end depends on wall-clock projection of
  // a resume-time break against the live schedule, which is timing-fragile in a
  // browser test. It is already covered at the unit level: the validation logic
  // in `src/modules/timer/breaks.test.ts` and the alert rendering in
  // `TimerConfigView.test.tsx` / `TimerLiveView.test.tsx`.
});

test.describe("Timer config (multi-section): per-section picker & autosave", () => {
  test("the section picker switches sections and each section keeps its own autosaved config", async ({
    browser,
  }) => {
    test.setTimeout(120_000);

    // A two-section game that is NOT started -> /manage/timer shows the
    // per-section CONFIG view with a section picker. The config autosaves per
    // section (no Save / Apply-to-all buttons); each section is independent.
    const page = await newParticipant(browser);
    const { gameId: gid } = await createGame(page, {
      eventName: `Timer Cfg Sections ${Date.now()}`,
      recordOpeningLead: false,
    });
    try {
      await setTableCount(page, 2);
      // Add a second section via the "+ Add section" pill + naming modal.
      await openSetupStep(page, "Movement");
      await addSection(page);
      // Section B's pill appears once the sections list has the new section.
      await expect(
        page.getByRole("tab", { name: "B", exact: true }),
      ).toBeVisible({
        timeout: 15000,
      });

      // The timer config takes its round structure from each section's
      // movement, so both sections need one selected or the config shows
      // "Select a movement first" instead of the editable fields.
      await pickMovementForSection(page, "A");
      await pickMovementForSection(page, "B");

      // Open the standalone timer manager (game not started -> config view).
      await page.goto(`/game/${gid}/manage/timer`);

      // The section picker (role=tab) shows sections A and B.
      const tabA = page.getByRole("tab", { name: "A", exact: true });
      const tabB = page.getByRole("tab", { name: "B", exact: true });
      await expect(tabA).toBeVisible({ timeout: 15000 });
      await expect(tabB).toBeVisible();

      // Section A: set a distinctive play-seconds value. It autosaves (no Save
      // button); wait past the debounce.
      await expect(page.getByText("Session Length")).toBeVisible({
        timeout: 15000,
      });
      const playSeconds = () =>
        page.getByRole("spinbutton", { name: "Play seconds", exact: true });
      await Promise.all([autosaved(page, "A"), playSeconds().fill("15")]);

      // Section B: a different value, independently autosaved.
      await tabB.click();
      await expect(page.getByText("Session Length")).toBeVisible({
        timeout: 15000,
      });
      await Promise.all([autosaved(page, "B"), playSeconds().fill("30")]);

      // Back to Section A: its own value persisted (sections are independent —
      // B's edit did not overwrite A). The provider re-requests A's saved
      // config on section change.
      await tabA.click();
      await expect
        .poll(async () => playSeconds().inputValue(), { timeout: 15000 })
        .toBe("15");

      // And B still holds its own value.
      await tabB.click();
      await expect
        .poll(async () => playSeconds().inputValue(), { timeout: 15000 })
        .toBe("30");
    } finally {
      await deleteGame(page, gid);
      await page.context().close();
    }
  });
});
