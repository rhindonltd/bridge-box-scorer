import { describe, it, expect } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useRoundPlan } from "./use-round-plan";

describe("useRoundPlan", () => {
  it("starts from the initial plan, one entry per round", () => {
    const { result } = renderHook(() => useRoundPlan(["BYE", "HALF"], "BYE"));
    expect(result.current.rounds).toBe(2);
    expect(result.current.plan).toEqual(["BYE", "HALF"]);
  });

  it("pads new rounds with the fill value and keeps the earlier choices", () => {
    const { result } = renderHook(() => useRoundPlan(["HALF"], "BYE"));
    act(() => result.current.setRounds(3));
    expect(result.current.plan).toEqual(["HALF", "BYE", "BYE"]);
  });

  it("drops removed rounds", () => {
    const { result } = renderHook(() =>
      useRoundPlan(["HALF", "BYE", "HALF"], "BYE"),
    );
    act(() => result.current.setRounds(1));
    expect(result.current.plan).toEqual(["HALF"]);
  });

  it("changes one round's choice", () => {
    const { result } = renderHook(() => useRoundPlan(["BYE", "BYE"], "BYE"));
    act(() => result.current.setRound(1, "HALF"));
    expect(result.current.plan).toEqual(["BYE", "HALF"]);
  });
});
