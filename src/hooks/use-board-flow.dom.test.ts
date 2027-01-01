import { describe, it, expect } from "vitest";
import { renderHook, act } from "@testing-library/react";

import { useBoardFlow } from "./use-board-flow";

// A round with several selectable boards, so the flow starts on board selection.
const multiBoard = { roundBoards: [1, 2, 3], playedBoards: [] as number[] };

describe("useBoardFlow", () => {
  it("starts on the board picker with empty contract state", () => {
    const { result } = renderHook(() =>
      useBoardFlow({ leadCardRequired: true, ...multiBoard }),
    );
    expect(result.current.step).toBe("board");
    expect(result.current.level).toBeNull();
    expect(result.current.suit).toBeNull();
  });

  it("records the selected board and advances to the level step", () => {
    const { result } = renderHook(() =>
      useBoardFlow({ leadCardRequired: true, ...multiBoard }),
    );

    expect(result.current.selectedBoard).toBeNull();

    act(() => result.current.onBoardSelected(4));
    expect(result.current.selectedBoard).toBe(4);
    expect(result.current.step).toBe("level");
  });

  it("clears the selected board when stepping back from level to board", () => {
    const { result } = renderHook(() =>
      useBoardFlow({ leadCardRequired: true, ...multiBoard }),
    );

    act(() => result.current.onBoardSelected(2));
    expect(result.current.step).toBe("level");

    act(() => result.current.handleBack());
    expect(result.current.step).toBe("board");
    expect(result.current.selectedBoard).toBeNull();
  });

  it("does nothing when going back from the board-selection step", () => {
    const { result } = renderHook(() =>
      useBoardFlow({ leadCardRequired: true, ...multiBoard }),
    );
    act(() => result.current.handleBack());
    expect(result.current.step).toBe("board");
    expect(result.current.selectedBoard).toBeNull();
  });
  it("auto-selects the only board and starts on the level step", () => {
    const { result } = renderHook(() =>
      useBoardFlow({
        leadCardRequired: true,
        roundBoards: [7],
        playedBoards: [],
      }),
    );

    expect(result.current.selectedBoard).toBe(7);
    expect(result.current.step).toBe("level");
    expect(result.current.boardAutoSelected).toBe(true);
  });

  it("auto-selects when only one board remains unplayed", () => {
    const { result } = renderHook(() =>
      useBoardFlow({
        leadCardRequired: true,
        roundBoards: [1, 2, 3],
        playedBoards: [1, 2],
      }),
    );

    expect(result.current.selectedBoard).toBe(3);
    expect(result.current.step).toBe("level");
    expect(result.current.boardAutoSelected).toBe(true);
  });

  it("does not go back to board selection when the board was auto-selected", () => {
    const { result } = renderHook(() =>
      useBoardFlow({
        leadCardRequired: true,
        roundBoards: [5],
        playedBoards: [],
      }),
    );

    expect(result.current.step).toBe("level");

    act(() => result.current.handleBack());
    // Stays on the level step; there is no board-selection screen to return to.
    expect(result.current.step).toBe("level");
    expect(result.current.selectedBoard).toBe(5);
  });

  it("does not auto-select when several boards are still selectable", () => {
    const { result } = renderHook(() =>
      useBoardFlow({ leadCardRequired: true, ...multiBoard }),
    );

    expect(result.current.selectedBoard).toBeNull();
    expect(result.current.step).toBe("board");
    expect(result.current.boardAutoSelected).toBe(false);
  });

  it("walks the played-contract path including the lead step when required", () => {
    const { result } = renderHook(() =>
      useBoardFlow({ leadCardRequired: true, ...multiBoard }),
    );

    act(() => result.current.onLevelSelected(3));
    expect(result.current.level).toBe(3);
    expect(result.current.step).toBe("suit");

    act(() => result.current.onSuitSelected("NT"));
    expect(result.current.suit).toBe("NT");
    expect(result.current.step).toBe("declarer");

    act(() => result.current.onDeclarerSelected("N", ""));
    expect(result.current.declarer).toBe("N");
    // leadCardRequired -> lead step (4)
    expect(result.current.step).toBe("lead");

    act(() => result.current.onLeadComplete("H", "K"));
    expect(result.current.leadSuit).toBe("H");
    expect(result.current.leadRank).toBe("K");
    expect(result.current.step).toBe("result");

    act(() => result.current.onResultComplete("made", 1));
    expect(result.current.resultMode).toBe("made");
    expect(result.current.resultValue).toBe(1);
    expect(result.current.step).toBe("confirm");
  });

  it("skips the lead step when lead card is not required", () => {
    const { result } = renderHook(() =>
      useBoardFlow({ leadCardRequired: false, ...multiBoard }),
    );

    act(() => result.current.onLevelSelected(4));
    act(() => result.current.onSuitSelected("S"));
    act(() => result.current.onDeclarerSelected("S", "X"));
    // No lead step -> jumps straight to result (5)
    expect(result.current.step).toBe("result");
    expect(result.current.dbl).toBe("X");
  });

  it("routes a special outcome straight to the result summary step", () => {
    const { result } = renderHook(() =>
      useBoardFlow({ leadCardRequired: true, ...multiBoard }),
    );

    act(() => result.current.onLevelSelected(3));
    act(() => result.current.onSpecialOutcome("PO"));

    expect(result.current.specialOutcome).toBe("PO");
    expect(result.current.level).toBeNull();
    expect(result.current.step).toBe("confirm");
  });

  it("handleBack steps backwards through the played path", () => {
    const { result } = renderHook(() =>
      useBoardFlow({ leadCardRequired: true, ...multiBoard }),
    );

    // Advance to Confirm via the played path.
    act(() => result.current.onLevelSelected(3));
    act(() => result.current.onSuitSelected("NT"));
    act(() => result.current.onDeclarerSelected("N", ""));
    act(() => result.current.onLeadComplete("H", "K"));
    act(() => result.current.onResultComplete("made", 0));
    expect(result.current.step).toBe("confirm");

    // From result summary, back goes to result entry (5).
    act(() => result.current.handleBack());
    expect(result.current.step).toBe("result");

    // From result entry with lead required, back goes to lead (4).
    act(() => result.current.handleBack());
    expect(result.current.step).toBe("lead");
  });

  it("handleBack from the summary returns to Level for a special outcome", () => {
    const { result } = renderHook(() =>
      useBoardFlow({ leadCardRequired: true, ...multiBoard }),
    );

    act(() => result.current.onLevelSelected(3));
    act(() => result.current.onSpecialOutcome("PO"));
    expect(result.current.step).toBe("confirm");

    act(() => result.current.handleBack());
    expect(result.current.step).toBe("level");
  });

  it("handleBack from the suit step (2) returns to the level step (1)", () => {
    const { result } = renderHook(() =>
      useBoardFlow({ leadCardRequired: true, ...multiBoard }),
    );

    // onLevelSelected lands on the suit step (2).
    act(() => result.current.onLevelSelected(3));
    expect(result.current.step).toBe("suit");

    act(() => result.current.handleBack());
    expect(result.current.step).toBe("level");
  });

  it("handleBack steps from the declarer step (3) back to the suit step (2)", () => {
    const { result } = renderHook(() =>
      useBoardFlow({ leadCardRequired: true, ...multiBoard }),
    );

    act(() => result.current.onLevelSelected(3));
    act(() => result.current.onSuitSelected("NT"));
    // onSuitSelected lands on the declarer step (3).
    expect(result.current.step).toBe("declarer");

    act(() => result.current.handleBack()); // 3 -> 2
    expect(result.current.step).toBe("suit");
  });

  it("handleBack steps from the lead step (4) back to the declarer step (3)", () => {
    const { result } = renderHook(() =>
      useBoardFlow({ leadCardRequired: true, ...multiBoard }),
    );

    act(() => result.current.onLevelSelected(3));
    act(() => result.current.onSuitSelected("NT"));
    act(() => result.current.onDeclarerSelected("N", ""));
    // leadCardRequired -> lead step (4).
    expect(result.current.step).toBe("lead");

    act(() => result.current.handleBack()); // 4 -> 3
    expect(result.current.step).toBe("declarer");
  });

  it("handleBack from result entry (5) returns to declarer (3) when no lead is required", () => {
    const { result } = renderHook(() =>
      useBoardFlow({ leadCardRequired: false, ...multiBoard }),
    );

    act(() => result.current.onLevelSelected(4));
    act(() => result.current.onSuitSelected("S"));
    act(() => result.current.onDeclarerSelected("S", ""));
    expect(result.current.step).toBe("result");

    // No lead step -> back from result entry goes to declarer (3).
    act(() => result.current.handleBack());
    expect(result.current.step).toBe("declarer");
  });
});

describe("useBoardFlow draft resume", () => {
  const entry = {
    level: 4 as const,
    suit: "S" as const,
    declarer: "N" as const,
    resultMode: "made" as const,
    resultValue: 0,
  };

  it("resumes on the result step with the draft pre-filled", () => {
    const { result } = renderHook(() =>
      useBoardFlow({
        leadCardRequired: false,
        ...multiBoard,
        draft: { board: 2, entry },
      }),
    );
    expect(result.current.step).toBe("result");
    expect(result.current.selectedBoard).toBe(2);
    expect(result.current.level).toBe(4);
    expect(result.current.suit).toBe("S");
  });

  it("resumes on the level step for a special outcome draft", () => {
    const { result } = renderHook(() =>
      useBoardFlow({
        leadCardRequired: false,
        ...multiBoard,
        draft: { board: 3, entry: { specialOutcome: "PO" } },
      }),
    );
    expect(result.current.step).toBe("level");
    expect(result.current.selectedBoard).toBe(3);
    expect(result.current.specialOutcome).toBe("PO");
  });

  it("ignores a draft whose board has since been played", () => {
    const { result } = renderHook(() =>
      useBoardFlow({
        leadCardRequired: false,
        roundBoards: [1, 2, 3],
        playedBoards: [2],
        draft: { board: 2, entry },
      }),
    );
    expect(result.current.step).toBe("board");
    expect(result.current.selectedBoard).toBeNull();
    expect(result.current.level).toBeNull();
  });

  it("ignores a null draft", () => {
    const { result } = renderHook(() =>
      useBoardFlow({ leadCardRequired: false, ...multiBoard, draft: null }),
    );
    expect(result.current.step).toBe("board");
  });
});
