/**
 * A game's event date is stored as a date-only string ("YYYY-MM-DD"). Older
 * rows may hold a full ISO timestamp instead; its first ten characters are
 * still the date, so compare dates through {@link eventDay}.
 */

/** The given moment's local calendar date as "YYYY-MM-DD". */
export function localDateOnly(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

/** The "YYYY-MM-DD" day of a stored event date (date-only or full ISO). */
export function eventDay(eventDate: string): string {
  return eventDate.slice(0, 10);
}

/**
 * The year, month and day written at the start of a stored event date
 * (date-only or full ISO), as text. Null when it does not start with
 * "YYYY-MM-DD". Read from the text so the box's time zone cannot shift the day.
 */
export function isoDateParts(
  eventDate: string,
): { year: string; month: string; day: string } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(eventDate);
  if (!match) return null;
  const [, year, month, day] = match;
  return { year, month, day };
}

/** Matches a date-only "YYYY-MM-DD" string. */
export const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Whether a new game may be dated `date`: a real "YYYY-MM-DD" calendar date
 * no earlier than `today`. A game can only be played on its event day, so an
 * earlier date would create a game that can never be played.
 */
export function isSelectableEventDate(date: string, today: string): boolean {
  if (!DATE_ONLY_PATTERN.test(date)) return false;
  // Reject impossible days such as 2026-02-30, which the pattern allows.
  const [year, month, day] = date.split("-").map(Number);
  const parsed = new Date(year, month - 1, day);
  if (
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day
  ) {
    return false;
  }
  return date >= today;
}
