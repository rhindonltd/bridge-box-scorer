/**
 * The year, month and day of a game's date, for the dates the file formats
 * write (`YYYY.MM.DD` in PBN, `DD/MM/YYYY` in USEBIO).
 *
 * The app stores the event date as `YYYY-MM-DD` with no time, so those parts
 * are read straight from the text. Parsing it with `new Date` would read it as
 * midnight UTC, and the box's local day could then be the day before (on a
 * box set to a time zone west of the UK). Anything else `Date` can parse falls
 * back to its local date; text it cannot parse gives null.
 */
export function eventDateParts(
  isoDate: string,
): { year: string; month: string; day: string } | null {
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
  if (dateOnly) {
    const [, year, month, day] = dateOnly;
    return { year, month, day };
  }
  const d = new Date(isoDate);
  if (isNaN(d.getTime())) return null;
  return {
    year: String(d.getFullYear()),
    month: String(d.getMonth() + 1).padStart(2, "0"),
    day: String(d.getDate()).padStart(2, "0"),
  };
}
