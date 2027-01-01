import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  act,
  render,
  screen,
  fireEvent,
  waitFor,
} from "@testing-library/react";

const mockEmitWithAck = vi.fn();
const mockParseContract = vi.fn();
const mockBuildCode = vi.fn();

let swrState: { data: unknown; isLoading: boolean };
vi.mock("swr", () => ({
  default: () => ({ data: swrState.data, isLoading: swrState.isLoading }),
}));

vi.mock("@/lib/client/fetcher", () => ({ fetcher: vi.fn() }));
let sectionsData: { section: string }[] = [{ section: "A" }];
vi.mock("@/hooks/use-sections", () => ({
  useSections: () => ({ sections: sectionsData }),
}));
vi.mock("@/swr/swr-keys", () => ({
  swrKeys: { boards: (id: string) => `/api/games/${id}/boards` },
}));

let gameOverrides: Record<string, unknown> = {};
vi.mock("@/context/GameContext", () => ({
  useRequiredGame: () => ({
    game: { gameId: "g1", leadCardRequired: true, ...gameOverrides },
  }),
}));

vi.mock("@/lib/client/socket", () => ({
  emitWithAck: (...args: unknown[]) => mockEmitWithAck(...args),
}));

vi.mock("@/lib/client/director-token", () => ({
  getDirectorToken: () => "tok",
}));

vi.mock("@/model/contract", () => ({
  parseContract: (...args: unknown[]) => mockParseContract(...args),
}));

vi.mock("@/model/build-played-contract-code", () => ({
  buildPlayedContractCode: (...args: unknown[]) => mockBuildCode(...args),
}));

// Child components stubbed so the test focuses on the state machine.
vi.mock("@/app/game/[gameId]/manage/travellers/SelectBoardPage", () => ({
  SelectBoardPage: ({
    boards,
    isLoading,
    onBoardSelected,
  }: {
    boards: number[];
    isLoading: boolean;
    onBoardSelected: (n: number) => void;
  }) => (
    <div>
      <span data-testid="boards">{boards.join(",")}</span>
      <span data-testid="boards-loading">{String(isLoading)}</span>
      <button onClick={() => onBoardSelected(2)}>pick-board</button>
    </div>
  ),
}));

vi.mock("@/context/TravellerContext", () => ({
  TravellerProvider: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="traveller-provider">{children}</div>
  ),
  useTravellerContext: () => ({ instances: [], isLoading: false }),
}));

// Extra fields the stubbed traveller adds to the instance it selects.
let selectedInstanceExtras: Record<string, unknown> = {};
vi.mock("./Traveller", () => ({
  Traveller: ({
    boardNumber,
    hideSection,
    onLineSelected,
    onBack,
  }: {
    boardNumber: number;
    hideSection?: boolean;
    onLineSelected: (i: unknown) => void;
    onBack: () => void;
  }) => (
    <div>
      <span data-testid="traveller-board">{boardNumber}</span>
      <span data-testid="hide-section">{String(hideSection)}</span>
      <button
        onClick={() =>
          onLineSelected({
            boardNumber,
            section: "B",
            roundNumber: 4,
            tableNumber: 5,
            ...selectedInstanceExtras,
          })
        }
      >
        pick-line
      </button>
      <button onClick={onBack}>traveller-back</button>
    </div>
  ),
}));

let wizardOnComplete: (data: unknown) => void;
let wizardProps: Record<string, unknown>;
let wizardOnBack: () => void;
vi.mock("./DirectorContractWizard", () => ({
  DirectorContractWizard: (props: {
    boardNumber: number;
    round: number;
    table: number;
    onComplete: (d: unknown) => void;
    onBack: () => void;
  }) => {
    const { boardNumber, round, table, onComplete, onBack } = props;
    wizardProps = props;
    wizardOnComplete = onComplete;
    wizardOnBack = onBack;
    return (
      <div data-testid="wizard">
        {boardNumber}-{round}-{table}
      </div>
    );
  },
}));

import { CorrectResultPage } from "./CorrectResultPage";

async function goToWizard() {
  fireEvent.click(screen.getByText("pick-board")); // -> viewTraveller
  fireEvent.click(screen.getByText("pick-line")); // -> enterContract
  await screen.findByTestId("wizard");
}

/**
 * The director finishes the (stubbed) wizard with `data`. The page's callback
 * is called directly rather than through a click, so it is run inside `act`:
 * that flushes the state changes it makes and the save that follows, as React
 * does for a real event.
 */
async function completeWizard(data: unknown) {
  await act(async () => {
    wizardOnComplete(data);
  });
}

describe("CorrectResultPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    gameOverrides = {};
    sectionsData = [{ section: "A" }];
    selectedInstanceExtras = {};
    swrState = { data: { boards: [1, 2, 3] }, isLoading: false };
    mockEmitWithAck.mockResolvedValue(undefined);
  });

  afterEach(() => vi.clearAllMocks());

  it("shows the board selector with the fetched boards", () => {
    render(<CorrectResultPage onResultCorrected={vi.fn()} />);
    expect(screen.getByTestId("boards").textContent).toBe("1,2,3");
    expect(screen.getByTestId("boards-loading").textContent).toBe("false");
  });

  it("defaults to an empty board list when data is missing", () => {
    swrState = { data: undefined, isLoading: true };
    render(<CorrectResultPage onResultCorrected={vi.fn()} />);
    expect(screen.getByTestId("boards").textContent).toBe("");
    expect(screen.getByTestId("boards-loading").textContent).toBe("true");
  });

  it("navigates selectBoard -> viewTraveller -> back", () => {
    render(<CorrectResultPage onResultCorrected={vi.fn()} />);
    fireEvent.click(screen.getByText("pick-board"));
    expect(screen.getByTestId("traveller-provider")).toBeInTheDocument();
    expect(screen.getByTestId("traveller-board").textContent).toBe("2");

    fireEvent.click(screen.getByText("traveller-back"));
    expect(screen.getByTestId("boards")).toBeInTheDocument();
  });

  it("navigates into the contract wizard and can go back to the traveller", async () => {
    render(<CorrectResultPage onResultCorrected={vi.fn()} />);
    await goToWizard();
    expect(screen.getByTestId("wizard").textContent).toBe("2-4-5");

    act(() => wizardOnBack());
    await waitFor(() =>
      expect(screen.getByTestId("traveller-board")).toBeInTheDocument(),
    );
  });

  it("saves an adjusted (percentage) override", async () => {
    const onResultCorrected = vi.fn();
    render(<CorrectResultPage onResultCorrected={onResultCorrected} />);
    await goToWizard();

    await completeWizard({ type: "adjusted", nsPercent: 60, ewPercent: 40 });

    await waitFor(() => expect(onResultCorrected).toHaveBeenCalled());
    expect(mockEmitWithAck).toHaveBeenCalledWith(
      "traveller:overrideResult",
      expect.objectContaining({
        gameId: "g1",
        section: "B",
        boardNumber: 2,
        roundNumber: 4,
        tableNumber: 5,
        result: "A60/40",
      }),
    );
  });

  it("marks a board played reversed via the set-seats-swapped event", async () => {
    const onResultCorrected = vi.fn();
    render(<CorrectResultPage onResultCorrected={onResultCorrected} />);
    await goToWizard();

    await completeWizard({ type: "seatsSwapped", swapped: true });

    await waitFor(() => expect(onResultCorrected).toHaveBeenCalled());
    expect(mockEmitWithAck).toHaveBeenCalledWith(
      "traveller:setSeatsSwapped",
      expect.objectContaining({
        gameId: "g1",
        directorToken: "tok",
        section: "B",
        boardNumber: 2,
        roundNumber: 4,
        tableNumber: 5,
        swapped: true,
      }),
    );
  });

  it("passes the selected instance's played-reversed state to the wizard", async () => {
    render(<CorrectResultPage onResultCorrected={vi.fn()} />);
    await goToWizard();
    // An instance with no flag is not reversed.
    expect(wizardProps.seatsSwapped).toBe(false);
  });

  it("clears the flag when the selected instance is already played reversed", async () => {
    selectedInstanceExtras = { seatsSwapped: true };
    const onResultCorrected = vi.fn();
    render(<CorrectResultPage onResultCorrected={onResultCorrected} />);
    await goToWizard();
    expect(wizardProps.seatsSwapped).toBe(true);

    await completeWizard({ type: "seatsSwapped", swapped: false });

    await waitFor(() => expect(onResultCorrected).toHaveBeenCalled());
    expect(mockEmitWithAck).toHaveBeenCalledWith(
      "traveller:setSeatsSwapped",
      expect.objectContaining({ swapped: false }),
    );
  });

  it("saves a cancel/foul board via the cancel-board event", async () => {
    const onResultCorrected = vi.fn();
    render(<CorrectResultPage onResultCorrected={onResultCorrected} />);
    await goToWizard();

    await completeWizard({ type: "cancel", nsPercent: 60, ewPercent: 60 });

    await waitFor(() => expect(onResultCorrected).toHaveBeenCalled());
    expect(mockEmitWithAck).toHaveBeenCalledWith(
      "traveller:cancelBoard",
      expect.objectContaining({
        gameId: "g1",
        section: "B",
        boardNumber: 2,
        roundNumber: 4,
        tableNumber: 5,
        result: "A60/60",
      }),
    );
  });

  it("removes a teams board via the remove-teams-board event", async () => {
    const onResultCorrected = vi.fn();
    render(<CorrectResultPage onResultCorrected={onResultCorrected} />);
    await goToWizard();

    await completeWizard({ type: "removeTeams", fault: "EW_FAULT" });

    await waitFor(() => expect(onResultCorrected).toHaveBeenCalled());
    expect(mockEmitWithAck).toHaveBeenCalledWith(
      "traveller:removeTeamsBoard",
      expect.objectContaining({
        gameId: "g1",
        section: "B",
        boardNumber: 2,
        roundNumber: 4,
        tableNumber: 5,
        fault: "EW_FAULT",
      }),
    );
  });

  it("voids a teams match via the void-teams-match event", async () => {
    const onResultCorrected = vi.fn();
    render(<CorrectResultPage onResultCorrected={onResultCorrected} />);
    await goToWizard();

    await completeWizard({ type: "voidMatch", cause: "SEATING_STANDARD" });

    await waitFor(() => expect(onResultCorrected).toHaveBeenCalled());
    expect(mockEmitWithAck).toHaveBeenCalledWith(
      "traveller:voidTeamsMatch",
      expect.objectContaining({
        gameId: "g1",
        section: "B",
        boardNumber: 2,
        roundNumber: 4,
        tableNumber: 5,
        cause: "SEATING_STANDARD",
      }),
    );
  });

  it("voids a swiss-pairs match via the void-pairs-match event", async () => {
    const onResultCorrected = vi.fn();
    render(<CorrectResultPage onResultCorrected={onResultCorrected} />);
    await goToWizard();

    await completeWizard({ type: "voidPairs", cause: "OFFENDER_EW" });

    await waitFor(() => expect(onResultCorrected).toHaveBeenCalled());
    expect(mockEmitWithAck).toHaveBeenCalledWith(
      "traveller:voidPairsMatch",
      expect.objectContaining({
        gameId: "g1",
        section: "B",
        boardNumber: 2,
        roundNumber: 4,
        tableNumber: 5,
        cause: "OFFENDER_EW",
      }),
    );
  });

  it("shows a cancel-specific error message when the cancel fails", async () => {
    mockEmitWithAck.mockRejectedValue("nope");
    render(<CorrectResultPage onResultCorrected={vi.fn()} />);
    await goToWizard();

    await completeWizard({ type: "cancel", nsPercent: 50, ewPercent: 50 });

    await waitFor(() =>
      expect(screen.getByText("Failed to cancel board")).toBeInTheDocument(),
    );
  });

  it("saves a special-outcome override (PO/NP) without parsing a contract", async () => {
    const onResultCorrected = vi.fn();
    render(<CorrectResultPage onResultCorrected={onResultCorrected} />);
    await goToWizard();

    await completeWizard({ type: "contract", contract: "PO", result: 0 });

    await waitFor(() => expect(onResultCorrected).toHaveBeenCalled());
    expect(mockParseContract).not.toHaveBeenCalled();
    expect(mockEmitWithAck).toHaveBeenCalledWith(
      "traveller:overrideResult",
      expect.objectContaining({ result: "PO" }),
    );
  });

  it("parses and builds a played contract override", async () => {
    mockParseContract.mockReturnValue({
      level: 3,
      suit: "NT",
      doubling: "",
      declarer: "N",
    });
    mockBuildCode.mockReturnValue("3NT-N=");
    const onResultCorrected = vi.fn();
    render(<CorrectResultPage onResultCorrected={onResultCorrected} />);
    await goToWizard();

    await completeWizard({ type: "contract", contract: "3NTN", result: 0 });

    await waitFor(() => expect(onResultCorrected).toHaveBeenCalled());
    expect(mockParseContract).toHaveBeenCalledWith("3NTN");
    expect(mockBuildCode).toHaveBeenCalledWith(3, "NT", "", "N", 0);
    expect(mockEmitWithAck).toHaveBeenCalledWith(
      "traveller:overrideResult",
      expect.objectContaining({ result: "3NT-N=" }),
    );
  });

  it("shows a saving spinner and then an error banner if the override fails", async () => {
    mockEmitWithAck.mockRejectedValue(new Error("boom"));
    render(<CorrectResultPage onResultCorrected={vi.fn()} />);
    await goToWizard();

    await completeWizard({ type: "adjusted", nsPercent: 50, ewPercent: 50 });

    // Back on the board selector with the error banner.
    await waitFor(() => expect(screen.getByText("boom")).toBeInTheDocument());
    expect(screen.getByTestId("boards")).toBeInTheDocument();
  });

  it("shows a default error message for a non-Error rejection", async () => {
    mockEmitWithAck.mockRejectedValue("nope");
    render(<CorrectResultPage onResultCorrected={vi.fn()} />);
    await goToWizard();

    await completeWizard({ type: "adjusted", nsPercent: 50, ewPercent: 50 });

    await waitFor(() =>
      expect(screen.getByText("Failed to save override")).toBeInTheDocument(),
    );
  });

  it("saves a weighted-score override", async () => {
    const onResultCorrected = vi.fn();
    render(<CorrectResultPage onResultCorrected={onResultCorrected} />);
    await goToWizard();
    await completeWizard({
      type: "weighted",
      components: [
        { contract: "3NTE+1", weight: 60 },
        { contract: "4SN=", weight: 40 },
      ],
    });
    await waitFor(() => expect(onResultCorrected).toHaveBeenCalled());
    expect(mockEmitWithAck).toHaveBeenCalledWith(
      "traveller:overrideResult",
      expect.objectContaining({ result: "W60*3NTE+1;40*4SN=" }),
    );
  });
  it("saves a §3.5 mismatch ruling", async () => {
    const onResultCorrected = vi.fn();
    render(<CorrectResultPage onResultCorrected={onResultCorrected} />);
    await goToWizard();
    await completeWizard({
      type: "mismatch",
      side: "NS",
      direction: "HIGHER",
      fault: "OWN",
    });
    await waitFor(() => expect(onResultCorrected).toHaveBeenCalled());
    expect(mockEmitWithAck).toHaveBeenCalledWith(
      "traveller:markMismatch",
      expect.objectContaining({
        side: "NS",
        direction: "HIGHER",
        fault: "OWN",
      }),
    );
  });
  it("shows a mismatch-specific error message when the ruling fails", async () => {
    mockEmitWithAck.mockRejectedValue("nope");
    render(<CorrectResultPage onResultCorrected={vi.fn()} />);
    await goToWizard();
    await completeWizard({
      type: "mismatch",
      side: "NS",
      direction: "HIGHER",
      fault: "NOT",
    });
    expect(
      await screen.findByText("Failed to mark mismatch"),
    ).toBeInTheDocument();
  });
  it("derives the wizard's ruling options from the game", async () => {
    gameOverrides = {
      gameType: "TEAMS",
      scoringType: "BAM",
      eventFormat: "SWISS",
    };
    const { unmount } = render(
      <CorrectResultPage onResultCorrected={vi.fn()} />,
    );
    await goToWizard();
    expect(wizardProps).toMatchObject({
      allowTeamsRulings: true,
      boardComparison: true,
      allowPairsVoid: false,
      allowMismatch: true,
      teamsMismatch: true,
    });
    unmount();
    gameOverrides = {
      gameType: "PAIRS",
      scoringType: "PAB",
      eventFormat: "SWISS",
    };
    render(<CorrectResultPage onResultCorrected={vi.fn()} />);
    await goToWizard();
    expect(wizardProps).toMatchObject({
      allowTeamsRulings: false,
      boardComparison: true,
      allowPairsVoid: true,
      teamsMismatch: false,
    });
  });

  it("shows the section column only for combined results across sections", () => {
    sectionsData = [{ section: "A" }, { section: "B" }];
    gameOverrides = { combinedRanking: true };
    render(<CorrectResultPage onResultCorrected={vi.fn()} />);
    fireEvent.click(screen.getByText("pick-board"));
    expect(screen.getByTestId("hide-section")).toHaveTextContent("false");
  });
  it("hides the section column for several sections ranked separately", () => {
    sectionsData = [{ section: "A" }, { section: "B" }];
    gameOverrides = { combinedRanking: false };
    render(<CorrectResultPage onResultCorrected={vi.fn()} />);
    fireEvent.click(screen.getByText("pick-board"));
    expect(screen.getByTestId("hide-section")).toHaveTextContent("true");
  });
});
