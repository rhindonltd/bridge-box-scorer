import { describe, it, expect } from "vitest";
import { followServer } from "./follow-server";
import type { PlayState } from "./play-state-machine";
import type { ResolvedPlayState, WithinRoundPosition } from "./play-position";
import type { ScheduleRound } from "./schedule";

/** A round at table 3, its boards NOT_PLAYED unless `statuses` says otherwise. */
function round(
  roundNumber: number,
  boards: number[],
  statuses: Record<number, string> = {},
  tableNumber: number | null = 3,
): ScheduleRound {
  return {
    roundNumber,
    tableNumber,
    boards,
    boardStatuses: boards.map((b) => ({
      boardNumber: b,
      status: statuses[b] ?? "NOT_PLAYED",
    })),
    players: { N: null, S: null, E: null, W: null },
  } as unknown as ScheduleRound;
}

function resolved(
  rounds: ScheduleRound[],
  position: WithinRoundPosition = { at: "entering", boardNumber: 1 },
  roundIndex = 0,
): ResolvedPlayState {
  return {
    assignmentId: "A1NS",
    side: "NS",
    rounds,
    phase: { kind: "round", roundIndex, position },
  };
}

const waitingOnBoard2: PlayState = {
  state: "waiting",
  roundIndex: 0,
  boardIndex: 1,
  result: "3NTN=",
};

const clashOnBoard2: PlayState = {
  state: "mismatch",
  roundIndex: 0,
  boardIndex: 1,
  nsBoardNumber: 2,
  nsResult: "3NTN=",
  ewBoardNumber: 2,
  ewResult: "4SN=",
};

const clashPosition: WithinRoundPosition = {
  at: "mismatch",
  boardNumber: 2,
  nsBoardNumber: 2,
  nsResult: "3NTN=",
  nsLead: "SA",
  ewBoardNumber: 2,
  ewResult: "4SN=",
};

describe("followServer", () => {
  describe("a seat waiting on a board", () => {
    it.each(["CONFIRMED", "OVERRIDDEN", "CANCELLED", "REMOVED_TEAMS"])(
      "moves to the board's results once the read shows it %s",
      (status) => {
        expect(
          followServer(
            waitingOnBoard2,
            resolved([round(1, [1, 2], { 1: "CONFIRMED", 2: status })]),
          ),
        ).toEqual({ state: "boardResults", roundIndex: 0, boardIndex: 1 });
      },
    );

    it.each(["NOT_PLAYED", "PENDING_CONFIRMATION", null])(
      "keeps waiting while the board reads %s",
      (status) => {
        const read = resolved([round(1, [1, 2])]);
        read.rounds[0].boardStatuses[1].status = status;
        expect(followServer(waitingOnBoard2, read)).toBe(waitingOnBoard2);
      },
    );

    it("does not treat an absent board as settled (a schedule change replaces the position instead)", () => {
      expect(
        followServer(
          waitingOnBoard2,
          resolved([round(1, [1, 2], { 2: "ABSENT" })]),
        ),
      ).toBe(waitingOnBoard2);
    });

    it("keeps waiting when only another board is settled", () => {
      expect(
        followServer(
          waitingOnBoard2,
          resolved([round(1, [1, 2], { 1: "CONFIRMED" })]),
        ),
      ).toBe(waitingOnBoard2);
    });

    it("shows the clash when the read finds both entries disagree on its board", () => {
      expect(
        followServer(
          waitingOnBoard2,
          resolved([round(1, [1, 2], { 1: "CONFIRMED" })], clashPosition),
        ),
      ).toEqual({
        state: "mismatch",
        roundIndex: 0,
        boardIndex: 1,
        nsBoardNumber: 2,
        nsResult: "3NTN=",
        nsLead: "SA",
        ewBoardNumber: 2,
        ewResult: "4SN=",
      });
    });

    it("ignores a clash in another round", () => {
      const rounds = [round(1, [1, 2]), round(2, [2, 3])];
      expect(
        followServer(waitingOnBoard2, resolved(rounds, clashPosition, 1)),
      ).toBe(waitingOnBoard2);
    });

    it("shows the clash when the two pairs entered different boards", () => {
      // This pair waits on board 2; the other entered board 1, so the server
      // places the clash on the table's first unsettled board.
      expect(
        followServer(
          waitingOnBoard2,
          resolved([round(1, [1, 2])], {
            ...clashPosition,
            boardNumber: 1,
            nsBoardNumber: 2,
            ewBoardNumber: 1,
          }),
        ),
      ).toMatchObject({
        state: "mismatch",
        boardIndex: 1,
        nsBoardNumber: 2,
        ewBoardNumber: 1,
      });
    });

    it("ignores a read that is not of a round being played", () => {
      const read: ResolvedPlayState = {
        ...resolved([round(1, [1, 2])]),
        phase: { kind: "sitOut", roundIndex: 0 },
      };
      expect(followServer(waitingOnBoard2, read)).toBe(waitingOnBoard2);
    });

    it("ignores an older read that still has it entering the board", () => {
      expect(
        followServer(
          waitingOnBoard2,
          resolved([round(1, [1, 2])], { at: "entering", boardNumber: 2 }),
        ),
      ).toBe(waitingOnBoard2);
    });

    it.each([
      ["its round is missing", resolved([])],
      ["its board is missing", resolved([round(1, [1])])],
      [
        "its table is unknown",
        resolved([round(1, [1, 2], { 2: "CONFIRMED" }, null)]),
      ],
      [
        "the read has no rounds",
        { ...resolved([]), rounds: undefined } as never,
      ],
    ])("changes nothing when %s", (_, read) => {
      expect(followServer(waitingOnBoard2, read)).toBe(waitingOnBoard2);
    });
  });

  describe("a seat looking at a clash", () => {
    it("moves to the board's results once the board is settled", () => {
      expect(
        followServer(
          clashOnBoard2,
          resolved([round(1, [1, 2], { 2: "OVERRIDDEN" })]),
        ),
      ).toEqual({ state: "boardResults", roundIndex: 0, boardIndex: 1 });
    });

    it("stays on the clash while it is unresolved (re-entering is the player's tap)", () => {
      expect(
        followServer(
          clashOnBoard2,
          resolved([round(1, [1, 2])], { ...clashPosition, ewResult: "5CX" }),
        ),
      ).toBe(clashOnBoard2);
      expect(
        followServer(
          clashOnBoard2,
          resolved([round(1, [1, 2])], {
            at: "waitingConfirmation",
            boardNumber: 2,
          }),
        ),
      ).toBe(clashOnBoard2);
    });
  });

  describe("a seat between rounds", () => {
    it("takes the server's position when the next round is drawn", () => {
      const prev: PlayState = { state: "awaitingNextRound", completedRound: 1 };
      const read = resolved(
        [round(1, [1], { 1: "CONFIRMED" }), round(2, [2])],
        { at: "entering", boardNumber: 2 },
        1,
      );
      expect(followServer(prev, read)).toEqual({
        state: "roundInfo",
        roundIndex: 1,
      });
    });
  });

  describe("any other screen", () => {
    it.each<PlayState>([
      { state: "roundInfo", roundIndex: 0 },
      { state: "enterContract", roundIndex: 0, boardIndex: 1 },
      { state: "boardResults", roundIndex: 0, boardIndex: 1 },
      { state: "moveInfo", nextRoundIndex: 1 },
      { state: "enterDeals", roundIndex: 0, nextRoundIndex: 1 },
      { state: "gameComplete" },
    ])("is left alone: $state", (prev) => {
      const read = resolved(
        [round(1, [1, 2], { 1: "CONFIRMED", 2: "CONFIRMED" }), round(2, [3])],
        clashPosition,
      );
      expect(followServer(prev, read)).toBe(prev);
    });
  });
});
