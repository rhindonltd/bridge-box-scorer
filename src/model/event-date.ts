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
