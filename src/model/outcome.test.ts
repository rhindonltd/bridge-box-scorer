import { describe, it, expect } from "vitest";
import { decodeOutcome } from "./outcome";

describe("decodeOutcome", () => {
  it("reads a played contract", () => {
    expect(decodeOutcome("4SXE-2")).toEqual({
      kind: "played",
      code: "4SXE-2",
      contract: {
        level: 4,
        suit: "S",
        doubling: "X",
        declarer: "E",
        result: "-2",
      },
    });
  });

  it.each([
    ["PO", { kind: "passedOut" }],
    ["NP", { kind: "notPlayed" }],
    ["A60/40", { kind: "adjusted", ns: 60, ew: 40 }],
    ["AVE+", { kind: "adjusted", ns: 60, ew: 40 }],
    ["AVE", { kind: "adjusted", ns: 50, ew: 50 }],
    ["TRM:NS_FAULT", { kind: "teamsRemoved", fault: "NS_FAULT" }],
    ["VOID:SEATING_STANDARD", { kind: "teamsVoid", cause: "SEATING_STANDARD" }],
    ["VOIDP:OFFENDER_NS", { kind: "pairsVoid", cause: "OFFENDER_NS" }],
  ])("reads %s", (outcome, decoded) => {
    expect(decodeOutcome(outcome)).toEqual(decoded);
  });

  it("reads a weighted score with its components", () => {
    expect(decodeOutcome("W80*3NTN=;20*3NTN+1")).toEqual({
      kind: "weighted",
      components: [
        { weight: 80, contract: "3NTN=" },
        { weight: 20, contract: "3NTN+1" },
      ],
    });
  });

  it.each([
    "",
    "3NT",
    "A60",
    "W50*3NTN=",
    "TRM:WHOEVER",
    "VOID:",
    "MM:NS:HIGHER:OWN",
  ])("does not recognise %j", (outcome) => {
    expect(decodeOutcome(outcome)).toEqual({ kind: "unknown" });
  });
});
