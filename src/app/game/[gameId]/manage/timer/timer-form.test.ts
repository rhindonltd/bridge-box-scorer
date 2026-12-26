import { describe, it, expect } from "vitest";
import type { TimerState } from "@/modules/timer";
import {
  formFromTimerState,
  playSecondsForMode,
  splitMinutesSeconds,
} from "./timer-form";

describe("splitMinutesSeconds", () => {
  it("splits seconds into the minutes and seconds fields", () => {
    expect(splitMinutesSeconds(450)).toEqual({ minutes: 7, seconds: 30 });
    expect(splitMinutesSeconds(59)).toEqual({ minutes: 0, seconds: 59 });
  });
});

describe("playSecondsForMode", () => {
  it("splits a per-round total down to a per-board figure", () => {
    expect(playSecondsForMode(1350, "perRound", "perBoard", 3)).toBe(450);
  });

  it("scales a per-board figure up to the per-round total", () => {
    expect(playSecondsForMode(450, "perBoard", "perRound", 3)).toBe(1350);
  });

  it("leaves the time alone for the same mode or an unknown board count", () => {
    expect(playSecondsForMode(450, "perBoard", "perBoard", 3)).toBe(450);
    expect(playSecondsForMode(450, "perRound", "perBoard", 0)).toBe(450);
  });
});

describe("formFromTimerState", () => {
  const state = (over: Partial<TimerState>) =>
    ({
      playDuration: 1350,
      moveDuration: 90,
      boardsPerRound: 3,
      ...over,
    }) as TimerState;

  it("shows a per-board timer's play time per board", () => {
    expect(formFromTimerState(state({ timingMode: "perBoard" }))).toEqual({
      timingMode: "perBoard",
      play: { minutes: 7, seconds: 30 },
      move: { minutes: 1, seconds: 30 },
    });
  });

  it("treats a state saved without a timing mode as per round", () => {
    expect(formFromTimerState(state({})).play).toEqual({
      minutes: 22,
      seconds: 30,
    });
    expect(formFromTimerState(state({})).timingMode).toBe("perRound");
  });

  it("divides by the section's boards/round when its movement decides it", () => {
    expect(
      formFromTimerState(state({ timingMode: "perBoard" }), 5).play,
    ).toEqual({ minutes: 4, seconds: 30 });
  });

  it("keeps the stored total when boards/round is not known", () => {
    expect(
      formFromTimerState(state({ timingMode: "perBoard", boardsPerRound: 0 }))
        .play,
    ).toEqual({ minutes: 22, seconds: 30 });
  });
});
