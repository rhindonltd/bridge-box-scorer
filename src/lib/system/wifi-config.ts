import "server-only";

import fs from "fs";
import { wifiConfigPath } from "@/lib/config";
import { writeFileAtomic } from "@/lib/system/atomic-write";

/**
 * Path to the committed WiFi config the app writes to hand a chosen network to
 * provisioning. Provisioning reads THIS exact path during its online window and
 * connects the box to it, so it must match the provisioning contract:
 * `/home/bridgebox/wifi.json`. Overridable via env for tests / non-default
 * installs.
 */
export const WIFI_CONFIG_PATH = wifiConfigPath();

/** Shape of the committed WiFi config consumed by provisioning. */
export type WifiConfig = {
  ssid: string;
  password: string;
};

/**
 * Atomically write the WiFi config to {@link WIFI_CONFIG_PATH}.
 *
 * A systemd watcher on the box reacts to changes to this file and connects to
 * the new network. An in-place `writeFileSync` would let that watcher fire
 * mid-write and read a truncated/invalid file (the helper's `jq` empty check
 * then rejects it and skips the connect). To make the update all-or-nothing we
 * write a sibling temp file, fsync it, then `rename()` it over the target:
 * `rename(2)` is atomic on the same filesystem, so a reader ever only sees the
 * old file or the fully-written new one — never a partial write. See
 * {@link writeFileAtomic}.
 */
export function writeWifiConfig(config: WifiConfig): void {
  writeFileAtomic(WIFI_CONFIG_PATH, JSON.stringify(config, null, 2));
}

/** Read the saved WiFi SSID from the on-disk config, if present. */
export function readSavedSSID(): string | null {
  if (!fs.existsSync(/*turbopackIgnore: true*/ WIFI_CONFIG_PATH)) return null;
  try {
    const savedConfig = JSON.parse(
      fs.readFileSync(/*turbopackIgnore: true*/ WIFI_CONFIG_PATH, "utf-8"),
    );
    return savedConfig?.ssid ?? null;
  } catch {
    return null;
  }
}
