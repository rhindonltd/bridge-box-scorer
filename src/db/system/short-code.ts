import { randomInt } from "crypto";

/** Readable characters: no 0/O or 1/I/L, so a code is easy to read aloud. */
export const READABLE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 6;

/**
 * Generate a short, human-readable code for device handoff (director share
 * codes, seat transfers). 6 uppercase alphanumeric characters, excluding
 * ambiguous glyphs (0/O, 1/I/L) so codes are easy to read aloud and type.
 *
 * Each character comes from `crypto.randomInt`, a cryptographically secure
 * source: a code grants director rights or a seat, so it must not be
 * predictable from earlier ones (as `Math.random` codes can be).
 */
export function generateShortCode(): string {
  let code = "";
  for (let i = 0; i < CODE_LENGTH; i++) {
    code += READABLE_CHARS[randomInt(READABLE_CHARS.length)];
  }
  return code;
}

/** How long a handoff code stays valid, in milliseconds. */
export const CODE_TTL_MS = 5 * 60 * 1000;
