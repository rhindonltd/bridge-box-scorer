/**
 * Every test file gets its own empty data directories.
 *
 * The databases read `DATABASE_URL` and `DATABASE_GAMES_URL`, which default to
 * the appliance's real data directory. A test file that reaches a database
 * without setting them (often through a read it does not expect, such as the
 * data revision scoring takes) would otherwise open that directory, or one an
 * earlier file in the same worker process left behind, so it would pass or
 * fail by file order. Pointing both at a fresh temp directory before each file
 * makes that impossible. Harnesses that set their own directories (the route
 * fixture, `createDbHarness`) still override these.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll } from "vitest";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "bbs-test-"));
process.env.DATABASE_URL = path.join(root, "data");
process.env.DATABASE_GAMES_URL = path.join(root, "games");

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true });
});
