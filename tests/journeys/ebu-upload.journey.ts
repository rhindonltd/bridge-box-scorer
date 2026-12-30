import { test, expect, type APIRequestContext } from "@playwright/test";
import { fetchAdminToken } from "../fixtures/settings";
import { startEbuMock, type EbuMock } from "../fixtures/ebu-mock";
import { closeDevices, openDirector, seedGame } from "../fixtures/seeded-game";
import { finaliseGame } from "../fixtures/game-setup";

/**
 * EBU results submission journey.
 *
 * Submitting to the EBU is a server-side, four-call workflow (parse the USEBIO
 * file, check the session date, check the players, submit). The app server is
 * started with `EBU_API_BASE` / `EBU_PARSE_USEBIO_URL` pointing at a local
 * stand-in (playwright.config.ts sets both; see fixtures/ebu-mock.ts), so these
 * tests never reach the real EBU. As a safety net they only run when both
 * point at a LOOPBACK host.
 *
 * This is the one run of the whole workflow through the real EBU client. The
 * other outcomes (not configured, a refused session, advisories, the EBU
 * unreachable) are checked without a browser: their messages in
 * UploadEbuPage.test.tsx, the server side in the ebu/upload route test, and
 * the client's handling of each reply in src/lib/ebu/client.test.ts.
 */
function loopback(value: string | undefined): boolean {
  if (!value) return false;
  try {
    const host = new URL(value).hostname;
    return host === "127.0.0.1" || host === "localhost" || host === "::1";
  } catch {
    return false;
  }
}
const MOCK_TARGETED =
  loopback(process.env.EBU_API_BASE) &&
  loopback(process.env.EBU_PARSE_USEBIO_URL);

async function saveEbuCredentials(
  request: APIRequestContext,
  ebuNumber: string,
  password: string,
) {
  const adminToken = await fetchAdminToken(request);
  const res = await request.post("/api/system/ebu", {
    headers: { "x-admin-token": adminToken },
    data: { ebuNumber, password },
  });
  expect(res.ok()).toBe(true);
}

/** A finished, finalised 2-table game, opened on its EBU submission page. */
async function finishedGameOnEbuPage(
  browser: import("@playwright/test").Browser,
) {
  const game = await seedGame({
    scoring: "MP",
    tables: 2,
    movement: "recommended",
    play: "all",
    eventName: `EBU Upload ${Date.now()}`,
  });
  const director = await openDirector(browser, game);
  // Uploads only open once the director has finalised the game.
  await finaliseGame(director, game.gameId);
  await director.goto(`/game/${game.gameId}/export/upload-ebu`);
  // Wait for the page to finish its director check: a caller that reloads
  // mid-check can be bounced to Manage Games.
  await expect(
    director.getByRole("button", { name: "Submit to EBU" }),
  ).toBeVisible({ timeout: 15000 });
  return { game, director };
}

test.describe.serial("EBU results submission", () => {
  test.skip(
    !MOCK_TARGETED,
    "App server must run with EBU_API_BASE / EBU_PARSE_USEBIO_URL pointed at the local mock (see the journey docstring).",
  );

  let mock: EbuMock;
  test.beforeAll(async () => {
    mock = await startEbuMock();
  });
  test.afterAll(async () => {
    await mock.close();
  });
  test.beforeEach(() => mock.reset());

  test("a finished game is parsed, its players checked, and submitted", async ({
    browser,
    request,
  }) => {
    test.setTimeout(90_000);
    await saveEbuCredentials(request, "123456", "s3cret");
    const { director } = await finishedGameOnEbuPage(browser);
    try {
      await director.getByRole("button", { name: "Submit to EBU" }).click();
      await expect(director.getByRole("status")).toContainText(
        "Submitted to the EBU (session E2E-4242)",
        { timeout: 20000 },
      );

      // The four calls ran in the documented order...
      const calls = mock.calls();
      expect(calls.map((c) => c.step)).toEqual([
        "parse",
        "session-date",
        "check-players",
        "submission",
      ]);
      // ...each as the configured club account (HTTP Basic)...
      const basic = `Basic ${Buffer.from("123456:s3cret").toString("base64")}`;
      for (const c of calls) expect(c.authorization).toBe(basic);
      // ...the USEBIO file went to the parser as `myfile`...
      const parse = calls[0];
      expect(parse.body).toContain('name="myfile"');
      expect(parse.body).toMatch(/filename="EBU_Upload_[^"]*\.xml"/);
      expect(parse.body).toContain("<USEBIO");
      // ...the players the parser found were checked...
      expect(calls[2].data).toEqual([
        { ebu: "477484", surname: "Collier" },
        { ebu: "404476", surname: "Collier" },
      ]);
      // ...and the submitted session carries the returned check keys.
      const submitted = JSON.stringify(calls[3].data);
      expect(submitted).toContain('"check":"chk-477484"');
      expect(submitted).toContain('"check":"chk-404476"');
    } finally {
      await closeDevices(director);
    }
  });
});
