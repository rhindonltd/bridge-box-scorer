import { useCallback, useState } from "react";

/**
 * Which of a rotating set of views is on screen. Starts on the first view;
 * `advanceView` moves to the next (wrapping round) and `selectView` jumps to
 * one. If the set changes so the current view is no longer in it (a section
 * removed by a re-score, say), the first view shows instead: derived for the
 * render rather than corrected in an effect. `fallback` is shown while the set
 * is empty.
 */
export function useViewRotation<V>(views: V[], fallback: V) {
  const first = views[0] ?? fallback;
  const [selected, setSelected] = useState<V>(first);
  const view = views.includes(selected) ? selected : first;

  const advanceView = useCallback(() => {
    setSelected((current) => {
      // -1 (current no longer valid) advances to views[0].
      const index = views.indexOf(current);
      return views[(index + 1) % views.length];
    });
  }, [views]);
  const selectView = useCallback((next: V) => setSelected(next), []);

  return { view, selectView, advanceView };
}
