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
import { GAME, TOKENS, setUpAccessDatabases } from "@/db/test/access-fixture";

type Access = "public" | "director" | "admin";

const ACCESS: Record<string, Access> = {
  // Claiming a share code is how a co-director gets access, so it is open.
  "POST /api/director-codes/claim": "public",
  "PATCH /api/games/[gameId]/absences": "director",
  "GET /api/games/[gameId]/boards": "public",
  "POST /api/games/[gameId]/bridgewebs/upload": "director",
  "DELETE /api/games/[gameId]/delete": "director",
  "GET /api/games/[gameId]/director/validate": "director",
  "POST /api/games/[gameId]/director/logout": "director",
  "POST /api/games/[gameId]/ebu/upload": "director",
  "GET /api/games/[gameId]/expected-late-seats": "director",
  "GET /api/games/[gameId]/finalise-check": "director",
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
const WRONG: Record<Exclude<Access, "public">, [string, HeadersInit][]> = {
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
async function call(key: string, headers: HeadersInit): Promise<Response> {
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
    .replace("[section]", "A");
  const req = new NextRequest(url, {
    method,
    headers: { "content-type": "application/json", ...headers },
    body: method === "GET" ? undefined : "{}",
  });
  return mod[method](req, {
    params: Promise.resolve({ gameId: GAME, seat: "A1NS", section: "A" }),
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

  const protectedRoutes = routes.filter(
    (r) => ACCESS[r.key] && ACCESS[r.key] !== "public",
  );

  describe.each(protectedRoutes)("$key", ({ key }) => {
    const access = ACCESS[key] as Exclude<Access, "public">;

    it.each(WRONG[access])(
      `refuses ${access} access with %s`,
      async (_, headers) => {
        const res = await call(key, headers);
        expect(res.status).toBe(401);
      },
    );
  });
});
