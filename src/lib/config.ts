/**
 * Server-side configuration: every environment variable the app reads, with its
 * default, in one place.
 *
 * Each value is a function that reads `process.env` when called, not a constant
 * fixed at import. Tests (and the dev server's hot reload) change the
 * environment between cases, and a frozen value would not follow.
 *
 * Defaults are the Bridge Box's own paths and the real third-party endpoints, so
 * an appliance runs with none of these set. In development, set `DATABASE_URL`
 * and `DATABASE_GAMES_URL` (see `.env`) to keep data inside the project.
 *
 * Two variables are deliberately NOT read here:
 * - `NEXT_PUBLIC_APP_URL` in `lib/client/socket.ts` and `NEXT_PUBLIC_BRIDGE_LOCALE` in
 *   `i18n/locale.ts` reach browser code. Next.js only substitutes a
 *   `NEXT_PUBLIC_*` variable written literally as `process.env.NEXT_PUBLIC_X`, so
 *   they cannot go through a function.
 * - `lib/net/client-address.ts` takes its environment as a parameter so its
 *   tests can pass one in.
 */

/** Where the Bridge Box keeps its data. */
const APPLIANCE_DATA_DIR = "/home/bridgebox/data";

/** Directory holding the system, game-index, players and movements databases. */
export function dataDir(): string {
  return process.env.DATABASE_URL ?? APPLIANCE_DATA_DIR;
}

/** Directory holding one SQLite file per game. */
export function gamesDir(): string {
  return process.env.DATABASE_GAMES_URL ?? `${APPLIANCE_DATA_DIR}/games`;
}

/** The file the box's WiFi watcher reads to connect to a network. */
export function wifiConfigPath(): string {
  return process.env.WIFI_CONFIG_PATH ?? "/home/bridgebox/wifi.json";
}

/** The file the box's cloud-sync job writes its last-run status to. */
export function cloudSyncStatusPath(): string {
  return (
    process.env.CLOUD_SYNC_STATUS_PATH ??
    "/home/bridgebox/cloud-sync-status.json"
  );
}

/** The BridgeWebs key file, or null to keep it beside the system database. */
export function bridgewebsKeyPathOverride(): string | null {
  return process.env.BRIDGEWEBS_KEY_PATH ?? null;
}

/** Base URL of the EBU members API. */
export function ebuApiBase(): string {
  return process.env.EBU_API_BASE ?? "https://www.ebu.co.uk/members/api-3.1";
}

/** URL of the EBU USEBIO parser, which sits outside the versioned API. */
export function ebuParseUsebioUrl(): string {
  return (
    process.env.EBU_PARSE_USEBIO_URL ??
    "https://www.ebu.co.uk/members/api/p2p/parse-usebio-1.1.php"
  );
}

/** URL of the BridgeWebs upload API. */
export function bridgewebsApiBase(): string {
  return (
    process.env.BRIDGEWEBS_API_BASE ??
    "https://www.bridgewebs.com/cgi-bin/bwx/api.cgi"
  );
}

/**
 * The deployed git commit, if provisioning exposed one. Checked in order: the
 * app's own variable first, then common CI and build conventions.
 */
export function deployedCommit(): string | null {
  return (
    process.env.APP_COMMIT ??
    process.env.GIT_COMMIT ??
    process.env.SOURCE_COMMIT ??
    process.env.VERCEL_GIT_COMMIT_SHA ??
    null
  );
}

/**
 * The URL the app is served from, used to allow Socket.IO's cross-origin
 * handshake. Browser code reads `NEXT_PUBLIC_APP_URL` itself (see above).
 */
export function appUrl(): string {
  return process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
}

/** Whether the server runs in production mode (the built app, not `npm run dev`). */
export function runsInProduction(): boolean {
  return process.env.NODE_ENV === "production";
}

/** Whether the code runs under Vitest. */
export function isTestRun(): boolean {
  return !!process.env.VITEST;
}

/** The pino log level override, if any. */
export function logLevelOverride(): string | undefined {
  return process.env.LOG_LEVEL;
}

/** The port the HTTP and WebSocket server listens on. */
export function serverPort(): number {
  return Number(process.env.PORT) || 3000;
}

/**
 * The address the server binds to. All interfaces by default, so the app is
 * reachable over the box's own WiFi network and not only from localhost.
 */
export function serverHost(): string {
  return process.env.HOST ?? "0.0.0.0";
}

/**
 * TEST ONLY. Whether devices may name themselves with a request header instead
 * of being told apart by network address (the end-to-end run connects every
 * simulated device from one machine). A real Bridge Box never sets
 * `BRIDGEBOX_TRUST_TEST_DEVICE_HEADER`.
 */
export function trustsTestDeviceHeader(): boolean {
  return process.env.BRIDGEBOX_TRUST_TEST_DEVICE_HEADER === "1";
}
/**
 * Captive-portal probe paths that get a redirect instead of the silent
 * success answer (see `proxy.ts`), lower-cased. Set `CAPTIVE_REDIRECT_PATHS`
 * to a comma-separated list.
 */
export function captiveRedirectPaths(): string[] {
  return (process.env.CAPTIVE_REDIRECT_PATHS ?? "")
    .split(",")
    .map((path) => path.trim().toLowerCase())
    .filter(Boolean);
}
