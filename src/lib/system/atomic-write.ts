import "server-only";
import fs from "fs";
import path from "path";

/**
 * Replace `target` with `contents` all at once, so a reader only ever sees the
 * old file or the complete new one, never a partial write. Used for the files
 * something else watches or depends on: the WiFi config the box's watcher
 * reads, and the BridgeWebs encryption key.
 *
 * It writes a sibling temp file, flushes it to disk (so a power cut cannot
 * publish unwritten bytes), then `rename()`s it over the target. A rename is
 * atomic only within one filesystem, so the temp file MUST be in the target's
 * own directory, not `/tmp`. The unique suffix stops two concurrent writes
 * using the same temp file. If the rename fails the temp file is removed and
 * the error passed on.
 */
export function writeFileAtomic(
  target: string,
  contents: string,
  mode = 0o600,
): void {
  const tmpPath = path.join(
    path.dirname(target),
    `.${path.basename(target)}.${process.pid}.${Date.now()}.tmp`,
  );
  const fd = fs.openSync(tmpPath, "w", mode);
  try {
    fs.writeFileSync(fd, contents);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  try {
    fs.renameSync(tmpPath, target);
  } catch (err) {
    try {
      fs.unlinkSync(tmpPath);
    } catch {
      // Best effort: the rename error below is the one worth reporting.
    }
    throw err;
  }
}
