/** The field that holds a player's EBU (national) number. */
const NATIONAL_ID = "nationalId";

/**
 * A copy of `value` with every `nationalId` field removed, at any depth.
 *
 * A player's EBU number is needed in only two places, both on the server:
 * the check that a player isn't seated twice, and the USEBIO / EBU uploads.
 * It is never shown on a device, so everything the server sends (HTTP
 * responses through `success()`, every Socket.IO message through the private
 * encoder) passes through here. Plain objects and arrays are copied; anything
 * else (a Date, a Buffer) is kept as it is.
 */
export function withoutNationalIds<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map(withoutNationalIds) as T;
  }
  if (value !== null && typeof value === "object") {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return value;
    const copy: Record<string, unknown> = {};
    for (const [key, field] of Object.entries(value)) {
      if (key !== NATIONAL_ID) copy[key] = withoutNationalIds(field);
    }
    return copy as T;
  }
  return value;
}
