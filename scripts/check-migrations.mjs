// Guardrail: fail if a Drizzle schema has changed without its migration.
//
// Each SQLite database has a schema in src/ and committed migrations in
// drizzle/<name>/ (see src/db/README.md). The migrations are what the appliance
// runs: at build time for the four always-open databases, and when a game's
// database is created or opened for the per-game ones. A schema change with no
// migration type-checks and passes unit tests against a freshly created
// database, but an updated Bridge Box would never get the new column.
//
// This runs `drizzle-kit generate` for every config. With no schema change it
// writes nothing. Otherwise it writes the missing migration into drizzle/, and
// this check fails listing the new files, which are the ones to review and
// commit. Files already changed under drizzle/ before the run are not counted.
//
// Usage: node scripts/check-migrations.mjs   (or: npm run check:migrations)
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CONFIGS = ["game-index", "games", "movements", "players", "system"];

function drizzleStatus() {
  return execFileSync(
    "git",
    ["status", "--porcelain", "--untracked-files=all", "--", "drizzle"],
    { cwd: root, encoding: "utf8" },
  )
    .split("\n")
    .filter(Boolean);
}

const before = new Set(drizzleStatus());
for (const name of CONFIGS) {
  execFileSync(
    "npx",
    ["drizzle-kit", "generate", `--config=drizzle.config.${name}.ts`],
    { cwd: root, stdio: ["ignore", "ignore", "inherit"] },
  );
}
const added = drizzleStatus().filter((line) => !before.has(line));
if (added.length > 0) {
  console.error("✗ A schema changed without its migration. drizzle-kit wrote:");
  for (const line of added) console.error(`    ${line}`);
  console.error(
    "\nReview these files and commit them with the schema change (see src/db/README.md).",
  );
  process.exit(1);
}
console.log(
  `✓ Every schema matches its migrations (${CONFIGS.length} databases).`,
);
