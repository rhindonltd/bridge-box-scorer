import { describe, it, expect, vi, afterEach } from "vitest";
import {
  appUrl,
  bridgewebsApiBase,
  bridgewebsKeyPathOverride,
  captiveRedirectPaths,
  cloudSyncStatusPath,
  dataDir,
  deployedCommit,
  ebuApiBase,
  ebuParseUsebioUrl,
  gamesDir,
  isTestRun,
  logLevelOverride,
  runsInProduction,
  serverHost,
  serverPort,
  wifiConfigPath,
} from "./config";

/** Every variable the config reads, so each test starts from a clean slate. */
const VARIABLES = [
  "DATABASE_URL",
  "DATABASE_GAMES_URL",
  "WIFI_CONFIG_PATH",
  "CLOUD_SYNC_STATUS_PATH",
  "BRIDGEWEBS_KEY_PATH",
  "EBU_API_BASE",
  "EBU_PARSE_USEBIO_URL",
  "BRIDGEWEBS_API_BASE",
  "APP_COMMIT",
  "GIT_COMMIT",
  "SOURCE_COMMIT",
  "VERCEL_GIT_COMMIT_SHA",
  "NEXT_PUBLIC_APP_URL",
  "NODE_ENV",
  "VITEST",
  "LOG_LEVEL",
  "PORT",
  "HOST",
  "CAPTIVE_REDIRECT_PATHS",
];

function unsetAll() {
  for (const name of VARIABLES) vi.stubEnv(name, undefined);
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("config defaults (nothing set)", () => {
  it("falls back to the appliance's own paths and the real endpoints", () => {
    unsetAll();
    expect(dataDir()).toBe("/home/bridgebox/data");
    expect(gamesDir()).toBe("/home/bridgebox/data/games");
    expect(wifiConfigPath()).toBe("/home/bridgebox/wifi.json");
    expect(cloudSyncStatusPath()).toBe(
      "/home/bridgebox/cloud-sync-status.json",
    );
    expect(bridgewebsKeyPathOverride()).toBeNull();
    expect(ebuApiBase()).toBe("https://www.ebu.co.uk/members/api-3.1");
    expect(ebuParseUsebioUrl()).toBe(
      "https://www.ebu.co.uk/members/api/p2p/parse-usebio-1.1.php",
    );
    expect(bridgewebsApiBase()).toBe(
      "https://www.bridgewebs.com/cgi-bin/bwx/api.cgi",
    );
    expect(deployedCommit()).toBeNull();
    expect(appUrl()).toBe("http://localhost:3000");
    expect(runsInProduction()).toBe(false);
    expect(isTestRun()).toBe(false);
    expect(logLevelOverride()).toBeUndefined();
    expect(serverPort()).toBe(3000);
    expect(serverHost()).toBe("0.0.0.0");
    expect(captiveRedirectPaths()).toEqual([]);
  });
});

describe("config overrides", () => {
  it("reads each variable when it is set", () => {
    unsetAll();
    vi.stubEnv("DATABASE_URL", "/data");
    vi.stubEnv("DATABASE_GAMES_URL", "/data/g");
    vi.stubEnv("WIFI_CONFIG_PATH", "/w.json");
    vi.stubEnv("CLOUD_SYNC_STATUS_PATH", "/c.json");
    vi.stubEnv("BRIDGEWEBS_KEY_PATH", "/k.txt");
    vi.stubEnv("EBU_API_BASE", "http://ebu");
    vi.stubEnv("EBU_PARSE_USEBIO_URL", "http://ebu/parse");
    vi.stubEnv("BRIDGEWEBS_API_BASE", "http://bw");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "http://box");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("VITEST", "true");
    vi.stubEnv("LOG_LEVEL", "debug");
    vi.stubEnv("PORT", "4100");
    vi.stubEnv("HOST", "127.0.0.1");

    expect(dataDir()).toBe("/data");
    expect(gamesDir()).toBe("/data/g");
    expect(wifiConfigPath()).toBe("/w.json");
    expect(cloudSyncStatusPath()).toBe("/c.json");
    expect(bridgewebsKeyPathOverride()).toBe("/k.txt");
    expect(ebuApiBase()).toBe("http://ebu");
    expect(ebuParseUsebioUrl()).toBe("http://ebu/parse");
    expect(bridgewebsApiBase()).toBe("http://bw");
    expect(appUrl()).toBe("http://box");
    expect(runsInProduction()).toBe(true);
    expect(isTestRun()).toBe(true);
    expect(logLevelOverride()).toBe("debug");
    expect(serverPort()).toBe(4100);
    expect(serverHost()).toBe("127.0.0.1");
  });

  it("falls back to the default port when PORT is not a number", () => {
    vi.stubEnv("PORT", "not-a-port");
    expect(serverPort()).toBe(3000);
  });

  it("takes the deployed commit from the first variable that is set", () => {
    unsetAll();
    vi.stubEnv("VERCEL_GIT_COMMIT_SHA", "vercel");
    expect(deployedCommit()).toBe("vercel");
    vi.stubEnv("SOURCE_COMMIT", "source");
    expect(deployedCommit()).toBe("source");
    vi.stubEnv("GIT_COMMIT", "git");
    expect(deployedCommit()).toBe("git");
    vi.stubEnv("APP_COMMIT", "app");
    expect(deployedCommit()).toBe("app");
  });

  it("splits the captive redirect list, lower-cases it and drops blanks", () => {
    vi.stubEnv("CAPTIVE_REDIRECT_PATHS", " /Hotspot-Detect.html, ,/ncsi.txt ");
    expect(captiveRedirectPaths()).toEqual([
      "/hotspot-detect.html",
      "/ncsi.txt",
    ]);
  });

  it("reads the environment when called, so a later change is seen", () => {
    vi.stubEnv("DATABASE_URL", "/first");
    expect(dataDir()).toBe("/first");
    vi.stubEnv("DATABASE_URL", "/second");
    expect(dataDir()).toBe("/second");
  });
});
