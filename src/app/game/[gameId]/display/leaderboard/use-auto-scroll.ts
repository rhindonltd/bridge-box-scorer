import { useEffect, useEffectEvent, useRef } from "react";

/**
 * Auto-scroll speed, in CSS pixels per second. This is the single knob for how
 * fast the standings creep down the screen; it does not depend on list length
 * or dwell, so long and short lists scroll at the same readable pace.
 */
const SCROLL_SPEED_PX_PER_SEC = 40;
/** How long to pause at the top and at the bottom of each scroll pass. */
const SCROLL_PAUSE_MS = 3_000;

/**
 * Slowly auto-scrolls the returned element to its bottom and back to the top,
 * looping, but only while its content overflows. Re-evaluates (and resets to
 * the top) whenever `deps` change — e.g. when the view rotates or new results
 * arrive. When the content fits, it stays put.
 */
export function useAutoScroll({
  dwellMs,
  onReadyToAdvance,
  restartKey,
}: {
  /** Minimum time to stay on this view before it may advance. */
  dwellMs: number;
  /**
   * Called once the view is ready to rotate on: the minimum dwell has elapsed
   * AND the scroll has eased back to the top, so nothing is cut off. Omit to
   * disable rotation (a single view just loops in place).
   */
  onReadyToAdvance?: () => void;
  /**
   * Restart the animation from the top when this changes: a different view,
   * row count, column layout or rotation setting.
   */
  restartKey: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  // The latest callback, without restarting the animation each render.
  const advance = useEffectEvent(() => onReadyToAdvance?.());

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    el.scrollTop = 0;

    // A small state machine, stepped by elapsed time each frame. Scrolling runs
    // at a constant speed (px/sec) so the pace is independent of list length;
    // the dwell timer only decides *when we're allowed* to leave — the actual
    // advance waits until we're back at the top.
    type Phase = "pauseTop" | "down" | "pauseBottom" | "up";
    let phase: Phase = "pauseTop";
    let phaseStart = performance.now();
    let last = phaseStart;
    let advanced = false;
    let raf = 0;

    const tryAdvance = () => {
      if (!advanced) {
        advanced = true;
        advance();
      }
    };

    // The dwell is tracked by a timer, independent of the scroll animation, so
    // rotation happens reliably even when the content fits (nothing to animate)
    // and does not depend on animation-frame timing. When the timer fires we
    // advance if we're at the top (or the content fits); otherwise we let the
    // scroll finish its return to the top and advance from there.
    let readyToLeave = false;
    const dwellTimer = setTimeout(() => {
      readyToLeave = true;
      const fits = el.scrollHeight - el.clientHeight <= 0;
      if (fits || el.scrollTop <= 0.5) tryAdvance();
    }, dwellMs);

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);

      const dt = now - last;
      last = now;

      const max = el.scrollHeight - el.clientHeight;
      const stepPx = (SCROLL_SPEED_PX_PER_SEC * dt) / 1000;

      // If the content fits there is nothing to scroll: hold at the top and let
      // the dwell timer advance.
      if (max <= 0) {
        el.scrollTop = 0;
        if (readyToLeave) tryAdvance();
        return;
      }

      switch (phase) {
        case "pauseTop":
          el.scrollTop = 0;
          if (now - phaseStart >= SCROLL_PAUSE_MS) {
            phase = "down";
            phaseStart = now;
          }
          break;
        case "down":
          el.scrollTop = Math.min(max, el.scrollTop + stepPx);
          if (el.scrollTop >= max - 0.5) {
            el.scrollTop = max;
            phase = "pauseBottom";
            phaseStart = now;
          }
          break;
        case "pauseBottom":
          el.scrollTop = max;
          if (now - phaseStart >= SCROLL_PAUSE_MS) {
            phase = "up";
            phaseStart = now;
          }
          break;
        case "up":
          el.scrollTop = Math.max(0, el.scrollTop - stepPx);
          if (el.scrollTop <= 0.5) {
            el.scrollTop = 0;
            // Back at the top: if the dwell is up, hand off to rotate; else
            // start another down-and-back pass.
            if (readyToLeave) {
              tryAdvance();
            } else {
              phase = "pauseTop";
              phaseStart = now;
            }
          }
          break;
      }
    };

    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(dwellTimer);
    };
  }, [restartKey, dwellMs]);
  return ref;
}
