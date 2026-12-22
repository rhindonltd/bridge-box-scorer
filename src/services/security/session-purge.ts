import { purgeExpiredLoginSessions } from "@/db/system/actions/purge-login-sessions";
import { logger } from "@/lib/log";

/** How often expired sessions are swept out. They are refused when checked regardless. */
const PURGE_INTERVAL_MS = 24 * 60 * 60 * 1000;

/**
 * Deletes expired login sessions now, then once a day. The timer does not keep
 * the process alive, so it never delays a shutdown. A failed sweep is logged and
 * retried at the next interval.
 */
export function startSessionPurge(): void {
  const sweep = async () => {
    try {
      const deleted = await purgeExpiredLoginSessions();
      if (deleted > 0) {
        logger.info({ deleted }, "Purged expired login sessions");
      }
    } catch (err) {
      logger.error({ err }, "Failed to purge expired login sessions");
    }
  };
  void sweep();
  setInterval(() => void sweep(), PURGE_INTERVAL_MS).unref();
}
