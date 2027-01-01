// @vitest-environment node
/**
 * Who may call each API route, checked against the real route modules and real
 * SQLite databases (system + one game), with nothing mocked.
 *
 * `ACCESS` lists every exported method of every `route.ts`. The test finds the
 * route files on disk, so a new route or method fails here until it is given
 * an access level. That makes "who can call this?" a decision rather than an
 * accident.
 *
 * For each protected method it sends the request with no credential and with
 * each wrong one, and expects 401. It never sends a valid credential, so no
 * handler runs and nothing is changed: the route-level tests cover what each
 * route does once it is let in. Public methods are not called at all (some
 * shell out to the OS or reach the internet); their entry here records that
 * they are meant to be open.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import path from "node:path";
import fs from "node:fs";
import {
  GAME,
  SEATS,
  TOKENS,
  setUpAccessDatabases,
} from "@/db/test/access-fixture";

/**
 * - `public`: anyone on the network.
 * - `director`: the game's director (`x-director-token`).
 * - `admin`: the device's admin key (`x-admin-token`).
 * - `player`: the pair holding the seat in the path (`x-player-token`); not
 *   even the director.
 * - `participant`: the game's director, or a seated pair naming its seat
 *   (`x-player-token` with `?seat=`).
 */
type Access = "public" | "director" | "admin" | "player" | "participant";

const ACCESS: Record<string, Access> = {
  // Claiming a share code is how a co-director gets access, so it is open.
  "POST /api/director-codes/claim": "public",
  "PATCH /api/games/[gameId]/absences": "director",
  "GET /api/games/[gameId]/boards": "public",
  // A board's hands: the director, or a seated pair (which the route then
  // lets see only boards it has played: see the route's own tests).
  "GET /api/games/[gameId]/boards/[boardNumber]/deal": "participant",
  // A traveller carries players' names and results, and no hands.
  "GET /api/games/[gameId]/boards/[boardNumber]/traveller": "participant",
  "POST /api/games/[gameId]/bridgewebs/upload": "director",
  "DELETE /api/games/[gameId]/delete": "director",
  "GET /api/games/[gameId]/director/validate": "director",
  "POST /api/games/[gameId]/director/logout": "director",
  "POST /api/games/[gameId]/ebu/upload": "director",
  "GET /api/games/[gameId]/expected-late-seats": "director",
  "GET /api/games/[gameId]/finalise-check": "director",
  "GET /api/games/[gameId]/swiss-draw-status": "director",
  // The standings are shown to the whole room.
  "GET /api/games/[gameId]/leaderboard": "public",
  "POST /api/games/[gameId]/finalise": "director",
  "DELETE /api/games/[gameId]/finalise": "director",
  "GET /api/games/[gameId]/mismatch-candidates": "director",
  "GET /api/games/[gameId]/movement": "public",
  "GET /api/games/[gameId]/pairs": "director",
  "PATCH /api/games/[gameId]/pairs": "director",
  "DELETE /api/games/[gameId]/participants/[seat]": "director",
  // Answers whether the caller's player token holds the seat; a wrong token
  // just gets `held: false`.
  "GET /api/games/[gameId]/participants/[seat]/verify": "public",
  "GET /api/games/[gameId]/participants": "public",
  // Results files: the routes themselves refuse until the game is finalised.
  "GET /api/games/[gameId]/pbn": "public",
  "GET /api/games/[gameId]/play-state/[seat]": "public",
  "GET /api/games/[gameId]/results-summary": "director",
  "GET /api/games/[gameId]/round-results": "participant",
  // A pair's own scorecard: only that pair.
  "GET /api/games/[gameId]/scorecard/[seat]": "player",
  "GET /api/games/[gameId]": "public",
  "PATCH /api/games/[gameId]": "director",
  "PUT /api/games/[gameId]/sections/[section]/movement": "director",
  "PATCH /api/games/[gameId]/sections/[section]": "director",
  "DELETE /api/games/[gameId]/sections/[section]": "director",
  "PUT /api/games/[gameId]/sections/[section]/tables": "director",
  "PUT /api/games/[gameId]/sections/[section]/timer/config": "director",
  "GET /api/games/[gameId]/sections": "public",
  "POST /api/games/[gameId]/sections": "director",
  "POST /api/games/[gameId]/sections/split": "director",
  "POST /api/games/[gameId]/share-code": "director",
  "GET /api/games/[gameId]/start-check": "director",
  "POST /api/games/[gameId]/start": "director",
  "PATCH /api/games/[gameId]/substitutions": "director",
  "GET /api/games/[gameId]/teams": "director",
  "PUT /api/games/[gameId]/tournament-level": "director",
  // The file carries players' EBU numbers.
  "GET /api/games/[gameId]/usebio": "director",
  "GET /api/games/all": "public",
  // Used by the create-game form, before anyone is the game's director.
  "GET /api/games/bridgewebs/events": "public",
  "GET /api/games/finalised": "public",
  "GET /api/games/joinable": "public",
  "GET /api/games/not-started": "public",
  // Whoever creates a game becomes its director.
  "POST /api/games": "public",
  "GET /api/movements/detail/[movementId]": "public",
  "GET /api/movements/pairs/[tables]": "public",
  "GET /api/movements/teams/[tables]": "public",
  "GET /api/movements/teams/detail/[movementId]": "public",
  "GET /api/players/search": "public",
  "POST /api/system/admin-key/logout": "admin",
  "POST /api/system/admin-key": "admin",
  "GET /api/system/admin-key/validate": "admin",
  // Signing in with the admin key (rate-limited by the sign-in guard).
  "POST /api/system/admin-key/verify": "public",
  // The status GETs say whether credentials are set; they never return them.
  "GET /api/system/bridgewebs": "public",
  "POST /api/system/bridgewebs": "admin",
  "POST /api/system/cloud-sync": "admin",
  "GET /api/system/cloud-sync/status": "public",
  "GET /api/system/club": "public",
  "POST /api/system/club": "admin",
  "GET /api/system/ebu": "public",
  "POST /api/system/ebu": "admin",
  "GET /api/system/network": "public",
  "GET /api/system/wifi/diagnostics": "admin",
  "POST /api/system/wifi": "admin",
  "POST /api/system/wifi/scan": "admin",
  "POST /api/system/wifi/test": "admin",
};

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
const API_DIR = path.join(process.cwd(), "src/app/api");

/** Every `METHOD /api/...` exported by a route file on disk. */
function discoverRoutes(): { key: string; file: string; method: string }[] {
  const found: { key: string; file: string; method: string }[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name === "route.ts") {
        const source = fs.readFileSync(full, "utf8");
        const route = `/api/${path.relative(API_DIR, path.dirname(full)).split(path.sep).join("/")}`;
        for (const method of METHODS) {
          const exported = new RegExp(
            `export\\s+(const|async\\s+function|function)\\s+${method}\\b`,
          );
          if (exported.test(source)) {
            found.push({ key: `${method} ${route}`, file: full, method });
          }
        }
      }
    }
  };
  walk(API_DIR);
  return found.sort((a, b) => a.key.localeCompare(b.key));
}

/** The wrong credentials to try against each access level. */
const WRONG: Record<
  Exclude<Access, "public">,
  [label: string, headers: HeadersInit, query?: string][]
> = {
  director: [
    ["no token", {}],
    ["another game's director", { "x-director-token": TOKENS.otherDirector }],
    [
      "an expired director session",
      { "x-director-token": TOKENS.expiredDirector },
    ],
    [
      "an admin token as a director token",
      { "x-director-token": TOKENS.admin },
    ],
    [
      "a director token in the admin header",
      { "x-admin-token": TOKENS.director },
    ],
  ],
  player: [
    ["no token", {}],
    ["another pair's token", { "x-player-token": SEATS.ew.token }],
    ["a token that is not any pair's", { "x-player-token": "not-a-token" }],
    ["the game's director token", { "x-director-token": TOKENS.director }],
    [
      "the game's director token as a player token",
      { "x-player-token": TOKENS.director },
    ],
    ["an admin token", { "x-admin-token": TOKENS.admin }],
    [
      "the pair's token in the director header",
      { "x-director-token": SEATS.ns.token },
    ],
  ],
  participant: [
    ["no token", {}],
    ["another game's director", { "x-director-token": TOKENS.otherDirector }],
    [
      "an expired director session",
      { "x-director-token": TOKENS.expiredDirector },
    ],
    ["an admin token", { "x-admin-token": TOKENS.admin }],
    ["a pair's token that names no seat", { "x-player-token": SEATS.ns.token }],
    [
      "a pair's token naming another pair's seat",
      { "x-player-token": SEATS.ew.token },
      "?seat=A1NS",
    ],
    [
      "a pair's token naming a seat nobody holds",
      { "x-player-token": SEATS.ns.token },
      "?seat=A9NS",
    ],
    [
      "a pair's token in the director header",
      { "x-director-token": SEATS.ns.token },
      "?seat=A1NS",
    ],
  ],
  admin: [
    ["no token", {}],
    ["an expired admin session", { "x-admin-token": TOKENS.expiredAdmin }],
    [
      "a director token as an admin token",
      { "x-admin-token": TOKENS.director },
    ],
    [
      "an admin token in the director header",
      { "x-director-token": TOKENS.admin },
    ],
  ],
};

let cleanUp = () => {};

beforeAll(async () => {
  ({ cleanUp } = await setUpAccessDatabases());
});

afterAll(() => cleanUp());

const routes = discoverRoutes();

/** Call the route method `key` ("METHOD /api/...") on its real module. */
async function call(
  key: string,
  headers: HeadersInit,
  query = "",
): Promise<Response> {
  const [method, route] = key.split(" ");
  const entry = routes.find((r) => r.key === key);
  if (!entry) throw new Error(`no route file for ${key}`);
  const { NextRequest } = await import("next/server");
  const mod = (await import(/* @vite-ignore */ entry.file)) as Record<
    string,
    (req: Request, ctx: unknown) => Promise<Response>
  >;
  const url = `http://localhost${route}`
    .replace("[gameId]", GAME)
    .replace("[seat]", "A1NS")
    .replace("[section]", "A")
    .replace("[boardNumber]", "1");
  const req = new NextRequest(`${url}${query}`, {
    method,
    headers: { "content-type": "application/json", ...headers },
    body: method === "GET" ? undefined : "{}",
  });
  return mod[method](req, {
    params: Promise.resolve({
      gameId: GAME,
      seat: "A1NS",
      section: "A",
      boardNumber: "1",
    }),
  });
}

describe("API route access", () => {
  it("gives every route method an access level", () => {
    const onDisk = routes.map((r) => r.key);
    expect(onDisk.filter((key) => !(key in ACCESS))).toEqual([]);
    expect(Object.keys(ACCESS).filter((key) => !onDisk.includes(key))).toEqual(
      [],
    );
  });

  // Control: the seeded sessions really work, so the 401s below come from the
  // wrong credential and not from a broken setup. Both routes only read.
  it.each([
    ["director/validate", "x-director-token", TOKENS.director],
    ["admin-key/validate", "x-admin-token", TOKENS.admin],
  ])("accepts a valid token on %s", async (route, header, token) => {
    const res = await call(
      `GET /api/${route === "director/validate" ? `games/[gameId]/${route}` : `system/${route}`}`,
      { [header]: token },
    );
    expect(res.status).toBe(200);
  });

  // Control for the new read-only GET routes: the right credential is let in
  // (these run their handler, which only reads), so their 401s above are not
  // a route that refuses everyone.
  it.each([
    [
      "a pair's own scorecard",
      "GET /api/games/[gameId]/scorecard/[seat]",
      { "x-player-token": SEATS.ns.token },
      "",
    ],
    [
      "a board's hands, to the director",
      "GET /api/games/[gameId]/boards/[boardNumber]/deal",
      { "x-director-token": TOKENS.director },
      "",
    ],
    [
      "a traveller, to the director",
      "GET /api/games/[gameId]/boards/[boardNumber]/traveller",
      { "x-director-token": TOKENS.director },
      "",
    ],
    [
      "a traveller, to a seated pair",
      "GET /api/games/[gameId]/boards/[boardNumber]/traveller",
      { "x-player-token": SEATS.ns.token },
      "?seat=A1NS",
    ],
    [
      "round results, to the director",
      "GET /api/games/[gameId]/round-results",
      { "x-director-token": TOKENS.director },
      "?boards=1",
    ],
    [
      "round results, to a seated pair",
      "GET /api/games/[gameId]/round-results",
      { "x-player-token": SEATS.ew.token },
      "?seat=A1EW&boards=1",
    ],
  ])("lets through %s", async (_, key, headers, query) => {
    const res = await call(key, headers, query);
    expect(res.status).not.toBe(401);
    expect(res.status).toBeLessThan(500);
  });

  const protectedRoutes = routes.filter(
    (r) => ACCESS[r.key] && ACCESS[r.key] !== "public",
  );

  describe.each(protectedRoutes)("$key", ({ key }) => {
    const access = ACCESS[key] as Exclude<Access, "public">;

    it.each(WRONG[access])(
      `refuses ${access} access with %s`,
      async (_, headers, query) => {
        const res = await call(key, headers, query);
        expect(res.status).toBe(401);
      },
    );
  });
});
