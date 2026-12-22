import "server-only";

import path from "path";
import { bridgewebsKeyPathOverride, dataDir } from "@/lib/config";

/**
 * Resolves the directory that holds the appliance's data files (the SQLite
 * databases and one-off secret files). Mirrors the resolution used by the
 * system DB and the admin-key file (`dataDir()` in `@/lib/config`) so the key file sits next to `system.db`.
 */
export function bridgewebsKeyDataDir(): string {
  return dataDir();
}

/**
 * Absolute (or env-relative) path to the file holding the AES key used to
 * encrypt the stored BridgeWebs password at rest. Keeping the key in a file
 * separate from the SQLite DB means a copy of the database alone cannot decrypt
 * the password. Overridable via `BRIDGEWEBS_KEY_PATH` for tests / non-default
 * installs; otherwise it lives under the gitignored data directory.
 */
export function bridgewebsKeyFilePath(): string {
  return (
    bridgewebsKeyPathOverride() ??
    path.join(bridgewebsKeyDataDir(), "bridgewebs-key.txt")
  );
}
