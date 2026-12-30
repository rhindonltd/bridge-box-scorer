import { describe, it, expect, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useContractEntry } from "./use-contract-entry";

describe("useContractEntry playedResult", () => {
  it("builds the contract, the lead and a negative result for undertricks", () => {
    const { result } = renderHook(() =>
      useContractEntry(true, vi.fn(), {
        level: 4,
        suit: "S",
        declarer: "N",
        dbl: "X",
        leadSuit: "H",
        leadRank: "K",
      }),
    );
    expect(result.current.playedResult("down", 2)).toEqual({
      contract: "4SXN",
      result: -2,
      lead: "HK",
    });
  });

  it("gives a positive result and no lead when none was recorded", () => {
    const { result } = renderHook(() =>
      useContractEntry(false, vi.fn(), { level: 3, suit: "NT", declarer: "E" }),
    );
    expect(result.current.playedResult("made", 1)).toEqual({
      contract: "3NTE",
      result: 1,
      lead: null,
    });
  });

  it("throws while the contract is incomplete", () => {
    const { result } = renderHook(() => useContractEntry(false, vi.fn()));
    act(() => result.current.onLevelSelected(2));
    expect(() => result.current.playedResult("made", 0)).toThrow(
      "The contract is not complete yet",
    );
  });
});
