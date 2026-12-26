import { describe, it, expect } from "vitest";
import { toSubmission } from "./contract-submission";

describe("toSubmission", () => {
  it("sends a passed-out board as it is, with no lead", () => {
    expect(
      toSubmission({ board: 1, contract: "PO", result: 0, lead: "SA" }),
    ).toEqual({ result: "PO", lead: null, entry: { specialOutcome: "PO" } });
  });

  it("sends a not-played board as it is", () => {
    expect(
      toSubmission({ board: 2, contract: "NP", result: 0, lead: null }),
    ).toEqual({ result: "NP", lead: null, entry: { specialOutcome: "NP" } });
  });

  it("builds the result code and the reopen entry for a made contract", () => {
    expect(
      toSubmission({ board: 3, contract: "4SXE", result: 1, lead: "HK" }),
    ).toEqual({
      result: "4SXE+1",
      lead: "HK",
      entry: {
        level: 4,
        suit: "S",
        declarer: "E",
        dbl: "X",
        leadSuit: "H",
        leadRank: "K",
        resultMode: "made",
        resultValue: 1,
      },
    });
  });

  it("records a contract going down, with no lead given", () => {
    expect(
      toSubmission({ board: 4, contract: "3NTN", result: -2, lead: null }),
    ).toEqual({
      result: "3NTN-2",
      lead: null,
      entry: {
        level: 3,
        suit: "NT",
        declarer: "N",
        dbl: "",
        leadSuit: null,
        leadRank: null,
        resultMode: "down",
        resultValue: 2,
      },
    });
  });
});
