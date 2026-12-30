import { useEffect, useState } from "react";

/** The screen must be at least this wide (px) to use two columns. */
const TWO_COLUMN_MIN_WIDTH = 1024;

/**
 * True when the viewport is at least {@link TWO_COLUMN_MIN_WIDTH} wide AND the
 * caller wants two columns (enough rows). Tracks viewport resizes so rotating
 * to a shorter/longer section re-evaluates.
 */
export function useTwoColumns(enoughRows: boolean): boolean {
  const [wideEnough, setWideEnough] = useState(false);

  useEffect(() => {
    const mql = window.matchMedia(`(min-width: ${TWO_COLUMN_MIN_WIDTH}px)`);
    const update = () => setWideEnough(mql.matches);
    update();
    mql.addEventListener("change", update);
    return () => mql.removeEventListener("change", update);
  }, []);

  return wideEnough && enoughRows;
}
