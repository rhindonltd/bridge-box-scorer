/**
 * Run the Playwright journeys for one or more devices:
 *
 *   node scripts/run-journeys.mjs phone [tablet] [-- <extra playwright args>]
 *
 * For each device it runs two separate Playwright runs: first the journeys that
 * touch box-wide state, one at a time (`journeys-<device>-shared`), then every
 * other journey in parallel (`journeys-<device>`). They are separate runs, not
 * one run with a project dependency, so that a failure in one still lets the
 * other run, and so the shared journeys never overlap the parallel ones (see
 * SHARED_STATE_JOURNEYS in playwright.config.ts).
 *
 * Each run writes its own HTML report and failure artifacts, under
 * `playwright-report/<project>/` and `test-results/<project>/`. Exits non-zero
 * if any run failed.
 */
import { spawnSync } from "node:child_process";

const DEVICES = new Set(["phone", "tablet"]);

const args = process.argv.slice(2);
const split = args.indexOf("--");
const devices = split === -1 ? args : args.slice(0, split);
const extra = split === -1 ? [] : args.slice(split + 1);

if (devices.length === 0 || devices.some((d) => !DEVICES.has(d))) {
  console.error(
    "Usage: node scripts/run-journeys.mjs phone|tablet [...] [-- <playwright args>]",
  );
  process.exit(2);
}

let failed = false;
for (const device of devices) {
  for (const project of [`journeys-${device}-shared`, `journeys-${device}`]) {
    console.log(`\n=== ${project} ===`);
    const run = spawnSync(
      "npx",
      [
        "playwright",
        "test",
        `--project=${project}`,
        `--output=test-results/${project}`,
        ...extra,
      ],
      {
        stdio: "inherit",
        env: {
          ...process.env,
          PLAYWRIGHT_HTML_OUTPUT_DIR: `playwright-report/${project}`,
          PLAYWRIGHT_HTML_OPEN: "never",
        },
      },
    );
    if (run.status !== 0) failed = true;
  }
}
process.exit(failed ? 1 : 0);
