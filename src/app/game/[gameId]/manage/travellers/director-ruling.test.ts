import { describe, it, expect } from "vitest";
import { SocketEvents } from "@/socket/socket-events";
import { directorRulingRequest, rulingOptionsFor } from "./director-ruling";

describe("directorRulingRequest", () => {
  it("sends a played contract as its full result code", () => {
    // `result` is the tricks over (+) or under (−) the contract.
    const played = (result: number) =>
      directorRulingRequest({
        type: "contract",
        contract: "3NTN",
        result,
        lead: null,
      });
    expect(played(0)).toEqual({
      event: SocketEvents.OVERRIDE_RESULT_TRAVELLER,
      extra: { result: "3NTN=" },
      errorMessage: "Failed to save override",
    });
    expect(played(-1).extra).toEqual({ result: "3NTN-1" });
  });

  it("sends a passed-out or not-played board as is", () => {
    for (const contract of ["PO", "NP"] as const) {
      expect(
        directorRulingRequest({
          type: "contract",
          contract,
          result: 0,
          lead: null,
        }).extra,
      ).toEqual({ result: contract });
    }
  });

  it("sends an adjusted or weighted score as an override", () => {
    expect(
      directorRulingRequest({ type: "adjusted", nsPercent: 60, ewPercent: 40 })
        .event,
    ).toBe(SocketEvents.OVERRIDE_RESULT_TRAVELLER);
    expect(
      directorRulingRequest({
        type: "weighted",
        components: [{ contract: "3NTN=", weight: 100 }],
      }).event,
    ).toBe(SocketEvents.OVERRIDE_RESULT_TRAVELLER);
  });

  it("gives each other ruling its own event and payload", () => {
    expect(
      directorRulingRequest({ type: "cancel", nsPercent: 40, ewPercent: 60 })
        .event,
    ).toBe(SocketEvents.CANCEL_BOARD_TRAVELLER);
    expect(
      directorRulingRequest({ type: "removeTeams", fault: "NS" as never }),
    ).toMatchObject({
      event: SocketEvents.REMOVE_TEAMS_BOARD_TRAVELLER,
      extra: { fault: "NS" },
    });
    expect(
      directorRulingRequest({ type: "voidMatch", cause: "x" as never }),
    ).toMatchObject({
      event: SocketEvents.VOID_TEAMS_MATCH_TRAVELLER,
      extra: { cause: "x" },
    });
    expect(
      directorRulingRequest({ type: "voidPairs", cause: "y" as never }),
    ).toMatchObject({
      event: SocketEvents.VOID_PAIRS_MATCH_TRAVELLER,
      extra: { cause: "y" },
    });
    expect(
      directorRulingRequest({
        type: "mismatch",
        side: "a" as never,
        direction: "b" as never,
        fault: "c" as never,
      }),
    ).toMatchObject({
      event: SocketEvents.MISMATCH_TRAVELLER,
      extra: { side: "a", direction: "b", fault: "c" },
      errorMessage: "Failed to mark mismatch",
    });
    expect(
      directorRulingRequest({ type: "seatsSwapped", swapped: true }),
    ).toMatchObject({
      event: SocketEvents.SET_SEATS_SWAPPED_TRAVELLER,
      extra: { swapped: true },
    });
  });
});

describe("rulingOptionsFor", () => {
  it("offers the pairs void and mismatch for Swiss Pairs", () => {
    expect(
      rulingOptionsFor({
        gameType: "PAIRS",
        eventFormat: "SWISS",
        scoringType: "MP",
      }),
    ).toEqual({
      allowTeamsRulings: false,
      boardComparison: false,
      allowPairsVoid: true,
      allowMismatch: true,
      teamsMismatch: false,
    });
  });

  it("offers the teams rulings for teams, with board-win wording for BAM/PAB", () => {
    for (const scoringType of ["BAM", "PAB"] as const) {
      expect(
        rulingOptionsFor({
          gameType: "TEAMS",
          eventFormat: "STANDARD",
          scoringType,
        }),
      ).toEqual({
        allowTeamsRulings: true,
        boardComparison: true,
        allowPairsVoid: false,
        allowMismatch: false,
        teamsMismatch: true,
      });
    }
  });

  it("offers the teams rulings and the mismatch, but not the pairs void, for Swiss Teams", () => {
    expect(
      rulingOptionsFor({
        gameType: "TEAMS",
        eventFormat: "SWISS",
        scoringType: "IMP_VP",
      }),
    ).toEqual({
      allowTeamsRulings: true,
      boardComparison: false,
      allowPairsVoid: false,
      allowMismatch: true,
      teamsMismatch: true,
    });
  });
  it("offers none of them for an ordinary pairs game", () => {
    expect(
      Object.values(
        rulingOptionsFor({
          gameType: "PAIRS",
          eventFormat: "STANDARD",
          scoringType: "MP",
        }),
      ).some(Boolean),
    ).toBe(false);
  });
});
