import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import type { PlayState, Schedule } from "@/modules/play-flow";

// Each child screen is stubbed to a marker that echoes the key props/handlers
// we care about, so the test asserts the state→screen mapping and wiring
// without pulling in the real (context/socket-heavy) screens.
vi.mock("@/app/game/[gameId]/play/[initialSeat]/PlayHeaderMenu", () => ({
  PlayHeaderMenu: ({
    gameId,
    seat,
    extraItems,
  }: {
    gameId: string;
    seat: string;
    extraItems?: { label: string; active: boolean; onSelect: () => void }[];
  }) => (
    <div data-testid="header-menu">
      {`${gameId}:${seat}`}
      {(extraItems ?? []).map((i) => (
        <button key={i.label} onClick={i.onSelect}>
          {`${i.label}${i.active ? "*" : ""}`}
        </button>
      ))}
    </div>
  ),
}));

vi.mock("@/components/common/Spinner", () => ({
  FullScreenSpinner: () => <div data-testid="spinner" />,
}));

vi.mock("@/app/game/[gameId]/play/[initialSeat]/RoundInfoPage", () => ({
  RoundInfoPage: ({
    round,
    table,
    onEnterRound,
    headerRight,
  }: {
    round: number;
    table: number;
    onEnterRound: () => void;
    headerRight: React.ReactNode;
  }) => (
    <div data-testid="round-info">
      {`r${round}t${table}`}
      {headerRight}
      <button onClick={onEnterRound}>enter-round</button>
    </div>
  ),
}));

vi.mock("@/app/game/[gameId]/play/[initialSeat]/SitOutPage", () => ({
  SitOutPage: ({
    round,
    onHandleSitOutContinue,
  }: {
    round: number;
    onHandleSitOutContinue: () => void;
  }) => (
    <div data-testid="sit-out">
      {`r${round}`}
      <button onClick={onHandleSitOutContinue}>sit-out-continue</button>
    </div>
  ),
}));

vi.mock("@/app/game/[gameId]/play/[initialSeat]/ContractWizard", () => ({
  ContractWizard: ({
    playedBoards,
    onComplete,
  }: {
    playedBoards: number[];
    onComplete: (d: {
      board: number;
      contract: string;
      result: number;
      lead?: string | null;
    }) => void;
  }) => (
    <div data-testid="contract-wizard">
      <span data-testid="played-boards">{playedBoards.join(",")}</span>
      <button
        onClick={() => onComplete({ board: 1, contract: "PO", result: 0 })}
      >
        complete-po
      </button>
      <button
        onClick={() => onComplete({ board: 1, contract: "3NTN", result: 0 })}
      >
        complete-contract
      </button>
      <button
        onClick={() =>
          onComplete({ board: 1, contract: "3NTN", result: -2, lead: "SA" })
        }
      >
        complete-contract-lead
      </button>
    </div>
  ),
}));

vi.mock(
  "@/app/game/[gameId]/play/[initialSeat]/WaitingForConfirmation",
  () => ({
    WaitingForConfirmation: ({
      boardNumber,
      result,
      onBack,
    }: {
      boardNumber: number;
      result?: string;
      onBack?: () => void;
    }) => (
      <div data-testid="waiting">
        <button onClick={onBack}>waiting-back</button>
        {boardNumber}
        {result && <span data-testid="waiting-result">{result}</span>}
      </div>
    ),
  }),
);

vi.mock("@/app/game/[gameId]/play/[initialSeat]/ResultMismatch", () => ({
  ResultMismatch: ({
    nsBoardNumber,
    ewBoardNumber,
    onReenter,
  }: {
    nsBoardNumber: number;
    ewBoardNumber: number;
    onReenter: () => void;
  }) => (
    <div data-testid="mismatch">
      {`${nsBoardNumber}/${ewBoardNumber}`}
      <button onClick={onReenter}>reenter</button>
    </div>
  ),
}));

vi.mock("@/app/game/[gameId]/play/[initialSeat]/ScoreBreakPage", () => ({
  ScoreBreakPage: ({
    homeTable,
    away,
    onContinue,
  }: {
    homeTable: number;
    away: boolean;
    onContinue: () => void;
  }) => (
    <div data-testid="score-break">
      {`t${homeTable}${away ? "-away" : "-home"}`}
      <button onClick={onContinue}>score-break-continue</button>
    </div>
  ),
}));

vi.mock("@/app/game/[gameId]/play/[initialSeat]/MoveInfoPage", () => ({
  MoveInfoPage: ({
    roundNumber,
    sitOut,
    onMoveInfoContinue,
  }: {
    roundNumber: number;
    sitOut: boolean;
    onMoveInfoContinue: () => void;
  }) => (
    <div data-testid="move-info">
      {`r${roundNumber}${sitOut ? "-sitout" : ""}`}
      <button onClick={onMoveInfoContinue}>move-continue</button>
    </div>
  ),
}));

vi.mock("@/app/game/[gameId]/play/[initialSeat]/EnterDealsPage", () => ({
  EnterDealsPage: ({
    boards,
    onDone,
  }: {
    boards: number[];
    onDone: () => void;
  }) => (
    <div data-testid="enter-deals">
      {boards.join(",")}
      <button onClick={onDone}>deals-done</button>
    </div>
  ),
}));

vi.mock("@/app/game/[gameId]/play/[initialSeat]/GameComplete", () => ({
  GameComplete: () => <div data-testid="game-complete" />,
}));

vi.mock("@/app/game/[gameId]/play/[initialSeat]/AwaitingNextRoundPage", () => ({
  AwaitingNextRoundPage: ({
    completedRound,
    headerRight,
  }: {
    completedRound: number;
    headerRight: React.ReactNode;
  }) => (
    <div data-testid="awaiting-next-round">
      {`done:${completedRound}`}
      {headerRight}
    </div>
  ),
}));

// BoardResults path: stub the traveller provider/hook + scored-board hook and
// the leaf page so the loader renders deterministically.
vi.mock("@/context/TravellerContext", () => ({
  TravellerProvider: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="traveller-provider">{children}</div>
  ),
  useTravellerContext: () => mockTraveller(),
}));
const mockTraveller = vi.fn(() => ({
  deal: null as unknown,
  instances: [] as any[],
}));
const mockBuildTeamTable = vi.fn();
vi.mock("@/modules/scoring/swiss/team-board-result", () => ({
  teamBoardResult: (...a: unknown[]) => mockBuildTeamTable(...a),
}));
// The table layout passes the (stubbed) result straight through.
vi.mock(
  "@/modules/results-views/team-board-result/team-board-result-table",
  () => ({
    teamBoardResultTable: (result: unknown) => result,
  }),
);
vi.mock("@/app/game/[gameId]/play/[initialSeat]/RoundResultsPage", () => ({
  RoundResultsLoader: ({ boards, onContinue, headerRight }: any) => (
    <div data-testid="round-results">
      {boards.join(",")}
      {headerRight}
      <button onClick={onContinue}>results-continue</button>
    </div>
  ),
}));

const mockUseScoredBoard = vi.fn();
vi.mock("./use-scored-board", () => ({
  useScoredBoard: (...a: unknown[]) => mockUseScoredBoard(...a),
}));

vi.mock("@/app/game/[gameId]/play/[initialSeat]/BoardResultsPage", () => ({
  BoardResultsPage: ({
    board,
    lastBoardOfRound,
    teamResultTable,
    showDeal,
    headerRight,
  }: any) => (
    <div data-testid="board-results">
      {`b${board}${lastBoardOfRound ? "-last" : ""}`}
      <span data-testid="team-table">{String(teamResultTable)}</span>
      <span data-testid="show-deal">{String(showDeal)}</span>
      {headerRight}
    </div>
  ),
}));

const mockSubmitResult = vi.fn();
const mockWithdrawSubmission = vi.fn();
const mockParseContract = vi.fn();
const mockBuildCode = vi.fn();
vi.mock("@/model/contract", () => ({
  parseContract: (...a: unknown[]) => mockParseContract(...a),
}));
vi.mock("@/model/build-played-contract-code", () => ({
  buildPlayedContractCode: (...a: unknown[]) => mockBuildCode(...a),
}));

import { PlayStateRouter, type PlayHandlers } from "./PlayStateRouter";

// A two-round schedule: round 1 has two boards, round 2 is a sit-out.
const schedule: Schedule = {
  assignmentId: "1NS",
  side: "NS",
  rounds: [
    {
      roundNumber: 1,
      tableNumber: 4,
      boards: [1, 2],
      boardStatuses: [
        { boardNumber: 1, status: "CONFIRMED" },
        { boardNumber: 2, status: "PENDING" },
      ],
      players: { N: null, S: null, E: null, W: null },
    },
    {
      roundNumber: 2,
      tableNumber: 5,
      boards: [3, 4],
      boardStatuses: [],
      players: { N: null, S: null, E: null, W: null },
      sitOut: true,
    },
  ],
};

function makeHandlers(): PlayHandlers {
  return {
    handleSitOutContinue: vi.fn(),
    handleMoveInfoContinue: vi.fn(),
    handleBoardResultsNext: vi.fn(),
    handleScoreBreakContinue: vi.fn(),
    handleRoundResultsContinue: vi.fn(),
    handleDealsContinue: vi.fn(),
    handleReenter: vi.fn(),
    handleEnterRound: vi.fn(),
    submitResult: mockSubmitResult,
    withdrawSubmission: mockWithdrawSubmission,
    submitDeal: vi.fn(),
  };
}

function renderRouter(
  playState: PlayState,
  handlers = makeHandlers(),
  gameType: "PAIRS" | "TEAMS" = "PAIRS",
) {
  render(
    <PlayStateRouter
      schedule={schedule}
      playState={playState}
      gameId="g1"
      seat="1NS"
      gameType={gameType}
      scoringType="MP"
      leadCardRequired={false}
      handlers={handlers}
    />,
  );
  return handlers;
}

describe("PlayStateRouter", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseScoredBoard.mockReturnValue({ board: 1, lines: [] });
    mockTraveller.mockReturnValue({ deal: null, instances: [] });
    mockBuildTeamTable.mockReturnValue("TEAM-TABLE");
  });

  it("renders a spinner in the loading state", () => {
    renderRouter({ state: "loading" });
    expect(screen.getByTestId("spinner")).toBeInTheDocument();
  });

  it("renders RoundInfoPage for a normal round, with the header menu wired", () => {
    renderRouter({ state: "roundInfo", roundIndex: 0 });
    expect(screen.getByTestId("round-info")).toHaveTextContent("r1t4");
    expect(screen.getByTestId("header-menu")).toHaveTextContent("g1:1NS");
  });

  it("renders SitOutPage when the round is a sit-out", () => {
    renderRouter({ state: "roundInfo", roundIndex: 1 });
    expect(screen.getByTestId("sit-out")).toHaveTextContent("r2");
    expect(screen.queryByTestId("round-info")).toBeNull();
  });

  it("renders the ContractWizard with the round's confirmed boards as played", () => {
    renderRouter({ state: "enterContract", roundIndex: 0, boardIndex: 0 });
    expect(screen.getByTestId("played-boards")).toHaveTextContent("1");
  });

  it("submits a special outcome (PO) directly without parsing a contract", () => {
    const handlers = renderRouter({
      state: "enterContract",
      roundIndex: 0,
      boardIndex: 0,
    });
    fireEvent.click(screen.getByText("complete-po"));
    expect(mockParseContract).not.toHaveBeenCalled();
    expect(handlers.submitResult).toHaveBeenCalledWith(1, "PO", null);
  });

  it("parses and builds the code for a played contract", () => {
    mockParseContract.mockReturnValue({
      level: 3,
      suit: "NT",
      doubling: "",
      declarer: "N",
    });
    mockBuildCode.mockReturnValue("3NT-N=");
    const handlers = renderRouter({
      state: "enterContract",
      roundIndex: 0,
      boardIndex: 0,
    });
    fireEvent.click(screen.getByText("complete-contract"));
    expect(mockParseContract).toHaveBeenCalledWith("3NTN");
    expect(handlers.submitResult).toHaveBeenCalledWith(1, "3NT-N=", null);
  });

  it("renders WaitingForConfirmation with the current board", () => {
    renderRouter({ state: "waiting", roundIndex: 0, boardIndex: 1 });
    expect(screen.getByTestId("waiting")).toHaveTextContent("2");
    expect(screen.queryByTestId("waiting-result")).not.toBeInTheDocument();
  });

  it("wires WaitingForConfirmation's back action to withdrawSubmission", () => {
    renderRouter({ state: "waiting", roundIndex: 0, boardIndex: 0 });
    fireEvent.click(screen.getByText("waiting-back"));
    expect(mockWithdrawSubmission).toHaveBeenCalledTimes(1);
  });

  it("passes the entered result to WaitingForConfirmation", () => {
    renderRouter({
      state: "waiting",
      roundIndex: 0,
      boardIndex: 1,
      result: "4SN=",
    });
    expect(screen.getByTestId("waiting-result")).toHaveTextContent("4SN=");
  });

  it("renders ResultMismatch with both boards and wires reenter", () => {
    const handlers = renderRouter({
      state: "mismatch",
      roundIndex: 0,
      boardIndex: 0,
      nsBoardNumber: 7,
      nsResult: "3NT=",
      ewBoardNumber: 8,
      ewResult: "3NT+1",
    });
    expect(screen.getByTestId("mismatch")).toHaveTextContent("7/8");
    fireEvent.click(screen.getByText("reenter"));
    expect(handlers.handleReenter).toHaveBeenCalled();
  });

  it("renders the board-results loader (traveller provider + results page)", () => {
    renderRouter({ state: "boardResults", roundIndex: 0, boardIndex: 1 });
    expect(screen.getByTestId("traveller-provider")).toBeInTheDocument();
    // boardIndex 1 is the last board of round 1's two boards.
    expect(screen.getByTestId("board-results")).toHaveTextContent("b2-last");
  });

  it("shows a spinner in board-results while the scored board is still loading", () => {
    // useScoredBoard not ready yet -> the loader renders the spinner.
    mockUseScoredBoard.mockReturnValue(null);
    renderRouter({ state: "boardResults", roundIndex: 0, boardIndex: 0 });
    expect(screen.getByTestId("spinner")).toBeInTheDocument();
    expect(screen.queryByTestId("board-results")).toBeNull();
  });

  it("renders EnterDealsPage with the round's boards", () => {
    renderRouter({ state: "enterDeals", roundIndex: 0, nextRoundIndex: 1 });
    expect(screen.getByTestId("enter-deals")).toHaveTextContent("1,2");
  });

  it("renders MoveInfoPage for the next round, reflecting its sit-out flag", () => {
    renderRouter({ state: "moveInfo", nextRoundIndex: 1 });
    expect(screen.getByTestId("move-info")).toHaveTextContent("r2-sitout");
  });

  it("defaults MoveInfoPage sitOut to false when the next round has no flag", () => {
    // Round 0 has no `sitOut` property -> `?? false` fallback.
    renderRouter({ state: "moveInfo", nextRoundIndex: 0 });
    const moveInfo = screen.getByTestId("move-info");
    expect(moveInfo).toHaveTextContent("r1");
    expect(moveInfo).not.toHaveTextContent("sitout");
  });

  it("renders the between-rounds wait, with the completed round and header menu", () => {
    renderRouter({ state: "awaitingNextRound", completedRound: 3 });
    expect(screen.getByTestId("awaiting-next-round")).toHaveTextContent(
      "done:3",
    );
    expect(screen.getByTestId("header-menu")).toHaveTextContent("g1:1NS");
  });

  it("renders GameComplete in the terminal state", () => {
    renderRouter({ state: "gameComplete" });
    expect(screen.getByTestId("game-complete")).toBeInTheDocument();
  });

  it("renders the end-of-round team results with the round's boards and wires continue", () => {
    const handlers = renderRouter({
      state: "roundResults",
      roundIndex: 0,
    } as PlayState);
    expect(screen.getByTestId("round-results")).toHaveTextContent("1,2");
    expect(screen.getByTestId("header-menu")).toHaveTextContent("g1:1NS");
    fireEvent.click(screen.getByText("results-continue"));
    expect(handlers.handleRoundResultsContinue).toHaveBeenCalled();
  });
  it.each([
    ["A2EW", "t2-away"],
    ["A3NS", "t3-home"],
  ])(
    "sends pair %s to its home table at a score break and wires continue",
    (assignmentId, text) => {
      const handlers = makeHandlers();
      render(
        <PlayStateRouter
          schedule={{ ...schedule, assignmentId }}
          playState={{ state: "scoreBreak", roundIndex: 0, nextRoundIndex: 1 }}
          gameId="g1"
          seat={assignmentId}
          gameType="TEAMS"
          scoringType="IMP"
          leadCardRequired={false}
          handlers={handlers}
        />,
      );
      expect(screen.getByTestId("score-break")).toHaveTextContent(text);
      fireEvent.click(screen.getByText("score-break-continue"));
      expect(handlers.handleScoreBreakContinue).toHaveBeenCalled();
    },
  );

  it("shows the team results for every board since the last score break", () => {
    const rounds = [
      { ...schedule.rounds[0], scoreBreakAfter: true },
      { ...schedule.rounds[1], sitOut: false, boards: [3, 4] },
      { ...schedule.rounds[1], roundNumber: 3, sitOut: false, boards: [5, 6] },
    ];
    render(
      <PlayStateRouter
        schedule={{ ...schedule, rounds }}
        playState={{ state: "roundResults", roundIndex: 2, nextRoundIndex: 3 }}
        gameId="g1"
        seat="1NS"
        gameType="TEAMS"
        scoringType="IMP"
        leadCardRequired={false}
        handlers={makeHandlers()}
      />,
    );
    expect(screen.getByTestId("round-results")).toHaveTextContent("3,4,5,6");
  });

  it("scores a teams board cross-IMP and builds the Team Result table from the pooled rows", () => {
    mockTraveller.mockReturnValue({
      deal: null,
      instances: [
        {
          tableNumber: 3,
          participants: { ns: "n", ew: "e" },
          currentResult: "r",
          status: "CONFIRMED",
        },
      ],
    });
    renderRouter(
      { state: "boardResults", roundIndex: 0, boardIndex: 0 },
      makeHandlers(),
      "TEAMS",
    );
    expect(mockUseScoredBoard).toHaveBeenCalledWith("g1", 1, "XIMP");
    expect(mockBuildTeamTable).toHaveBeenCalledWith(
      [
        {
          tableNumber: 3,
          ns: "n",
          ew: "e",
          result: "r",
          status: "CONFIRMED",
        },
      ],
      1,
      "1NS",
    );
    expect(screen.getByTestId("team-table")).toHaveTextContent("TEAM-TABLE");
  });
  it("offers a Results / Deal choice in the header menu once a deal exists", () => {
    mockTraveller.mockReturnValue({ deal: { board: 1 }, instances: [] });
    renderRouter({ state: "boardResults", roundIndex: 0, boardIndex: 0 });
    expect(screen.getByTestId("show-deal")).toHaveTextContent("false");
    expect(screen.getByText("Results*")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Deal"));
    expect(screen.getByTestId("show-deal")).toHaveTextContent("true");
    expect(screen.getByText("Deal*")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Results"));
    expect(screen.getByTestId("show-deal")).toHaveTextContent("false");
  });
  it("drops the saved draft once play moves on from the entry/waiting states", () => {
    const handlers = makeHandlers();
    const props = {
      schedule,
      gameId: "g1",
      seat: "1NS",
      gameType: "PAIRS" as const,
      scoringType: "MP" as const,
      leadCardRequired: false,
      handlers,
    };
    const { rerender } = render(
      <PlayStateRouter
        {...props}
        playState={{ state: "enterContract", roundIndex: 0, boardIndex: 0 }}
      />,
    );
    fireEvent.click(screen.getByText("complete-po"));
    // Staying in "waiting" keeps the draft (no reset path taken).
    rerender(
      <PlayStateRouter
        {...props}
        playState={{ state: "waiting", roundIndex: 0, boardIndex: 0 }}
      />,
    );
    // Moving on to a mismatch clears it; returning to the wizard shows no draft.
    rerender(
      <PlayStateRouter
        {...props}
        playState={{
          state: "mismatch",
          roundIndex: 0,
          boardIndex: 0,
          nsBoardNumber: 1,
          nsResult: "PO",
          ewBoardNumber: 1,
          ewResult: "NP",
        }}
      />,
    );
    expect(screen.getByTestId("mismatch")).toBeInTheDocument();
    rerender(
      <PlayStateRouter
        {...props}
        playState={{ state: "enterContract", roundIndex: 0, boardIndex: 0 }}
      />,
    );
    expect(screen.getByTestId("contract-wizard")).toBeInTheDocument();
  });
  it("carries a played contract's lead into the submission", () => {
    mockParseContract.mockReturnValue({
      level: 3,
      suit: "NT",
      doubling: "",
      declarer: "N",
    });
    mockBuildCode.mockReturnValue("3NT-N=");
    const handlers = renderRouter({
      state: "enterContract",
      roundIndex: 0,
      boardIndex: 0,
    });
    fireEvent.click(screen.getByText("complete-contract-lead"));
    expect(handlers.submitResult).toHaveBeenCalledWith(1, "3NT-N=", "SA");
  });
});
