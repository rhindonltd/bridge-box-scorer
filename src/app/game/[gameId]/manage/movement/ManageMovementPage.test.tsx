import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { SocketEvents } from "@/socket/socket-events";

const mockOn = vi.fn();
const mockOff = vi.fn();
vi.mock("@/lib/client/socket", () => ({
  getSocket: () => ({ on: mockOn, off: mockOff }),
}));

const mockFetcher = vi.fn();
vi.mock("@/lib/client/fetcher", () => ({
  fetcher: (...args: unknown[]) => mockFetcher(...args),
}));

vi.mock("@/context/GameContext", () => ({
  useRequiredGame: () => ({ game: { gameId: "g1", eventName: "Club Night" } }),
}));

const mockUseSections = vi.fn();
vi.mock("@/hooks/use-sections", () => ({
  useSections: (...args: unknown[]) => mockUseSections(...args),
}));

const mockUseResultsComplete = vi.fn(() => ({ allResultsIn: false }));
vi.mock("@/hooks/use-results-complete", () => ({
  useResultsComplete: () => mockUseResultsComplete(),
}));

// The Swiss draw controls (rendered for a Swiss / Swiss Teams section) call the
// swiss service.
vi.mock("@/lib/client/swiss", () => ({
  previewNextSwissRound: vi.fn(),
  commitNextSwissRound: vi.fn(),
  previewNextSwissTeamsRound: vi.fn(),
  commitNextSwissTeamsRound: vi.fn(),
}));

// Capture the SWR key the page requests so we can assert the section param.
const mockUseSWR = vi.fn();
vi.mock("swr", () => ({
  default: (...args: unknown[]) => mockUseSWR(...args),
}));

// Keep MovementDetailView simple: surface the table numbers it received.
vi.mock("@/components/movement/MovementDetailView", () => ({
  MovementDetailView: ({ tables }: { tables: { tableNumber: number }[] }) => (
    <div data-testid="detail">{tables.map((t) => t.tableNumber).join(",")}</div>
  ),
}));

import { ManageMovementPage } from "./ManageMovementPage";

const oneTable = { type: "PAIRS", tables: [{ tableNumber: 1, rounds: [] }] };

function section(letter: string) {
  return {
    section: letter,
    label: letter,
    tables: 5,
    ordinal: 0,
    selectedMovement: null,
  };
}

describe("ManageMovementPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseSWR.mockReturnValue({
      data: oneTable,
      isLoading: false,
      mutate: vi.fn(),
    });
    mockFetcher.mockResolvedValue({ movement: oneTable });
  });

  it("shows no section selector for a single-section game", () => {
    mockUseSections.mockReturnValue({ sections: [section("A")] });

    render(<ManageMovementPage backFallbackHref="/back" />);

    expect(screen.queryByText("A")).not.toBeInTheDocument();
    // Fetches section A's movement even though no selector is shown.
    expect(mockUseSWR).toHaveBeenCalledWith(
      "/api/games/g1/movement?section=A",
      expect.any(Function),
    );
    expect(screen.getByTestId("detail")).toBeInTheDocument();
  });

  it("shows a section pill per section for a multi-section game", () => {
    mockUseSections.mockReturnValue({
      sections: [section("A"), section("B")],
    });

    render(<ManageMovementPage backFallbackHref="/back" />);

    expect(screen.getByText("A")).toBeInTheDocument();
    expect(screen.getByText("B")).toBeInTheDocument();
    // Defaults to the first section (A).
    expect(mockUseSWR).toHaveBeenCalledWith(
      "/api/games/g1/movement?section=A",
      expect.any(Function),
    );
  });

  it("switches the fetched section when another pill is selected", () => {
    mockUseSections.mockReturnValue({
      sections: [section("A"), section("B")],
    });

    render(<ManageMovementPage backFallbackHref="/back" />);

    fireEvent.click(screen.getByText("B"));

    // Latest render requests section B.
    const lastKey = mockUseSWR.mock.calls.at(-1)?.[0];
    expect(lastKey).toBe("/api/games/g1/movement?section=B");
  });

  it("does not fetch until a section is known", () => {
    mockUseSections.mockReturnValue({ sections: [] });

    render(<ManageMovementPage backFallbackHref="/back" />);

    expect(mockUseSWR).toHaveBeenCalledWith(null, expect.any(Function));
  });

  it("renders a loading spinner while movement data loads", () => {
    mockUseSections.mockReturnValue({ sections: [section("A")] });
    mockUseSWR.mockReturnValue({
      data: undefined,
      isLoading: true,
      mutate: vi.fn(),
    });

    const { container } = render(
      <ManageMovementPage backFallbackHref="/back" />,
    );
    expect(container.querySelector(".animate-spin")).toBeTruthy();
  });

  it("renders an empty state when no movement is set up", () => {
    mockUseSections.mockReturnValue({ sections: [section("A")] });
    mockUseSWR.mockReturnValue({
      data: { type: "PAIRS", tables: [] },
      isLoading: false,
      mutate: vi.fn(),
    });

    render(<ManageMovementPage backFallbackHref="/back" />);
    expect(screen.getByText("No movement set up yet.")).toBeInTheDocument();
  });

  it("unwraps the movement payload in the SWR fetcher", async () => {
    mockUseSections.mockReturnValue({ sections: [section("A")] });
    render(<ManageMovementPage backFallbackHref="/back" />);

    // The second arg passed to useSWR is the movementFetcher; invoke it with a
    // stubbed low-level fetcher response to exercise its unwrap logic.
    const passedFetcher = mockUseSWR.mock.calls.at(-1)?.[1] as (
      url: string,
    ) => Promise<unknown>;

    // fetcher is mocked to resolve { movement }.
    const result = await passedFetcher("/api/games/g1/movement?section=A");
    expect(result).toEqual(oneTable);
    expect(mockFetcher).toHaveBeenCalledWith(
      "/api/games/g1/movement?section=A",
    );
  });

  it("shows the Swiss draw control for a Swiss section", () => {
    mockUseSections.mockReturnValue({
      sections: [
        {
          section: "A",
          label: "A",
          tables: 5,
          ordinal: 0,
          selectedMovement: { source: "SWISS", swiss: { tables: 5 } },
        },
      ],
    });

    render(<ManageMovementPage backFallbackHref="/back" />);

    // The Swiss "Draw Next Round" control is rendered above the detail view.
    expect(screen.getByTestId("draw-next-round")).toBeInTheDocument();
  });

  it("shows no Swiss draw control for a non-Swiss section", () => {
    mockUseSections.mockReturnValue({
      sections: [
        {
          section: "A",
          label: "A",
          tables: 5,
          ordinal: 0,
          selectedMovement: { source: "MITCHELL" },
        },
      ],
    });

    render(<ManageMovementPage backFallbackHref="/back" />);
    expect(screen.queryByTestId("draw-next-round")).not.toBeInTheDocument();
  });

  it("shows the draw control for a Swiss Teams section", () => {
    mockUseSections.mockReturnValue({
      sections: [
        {
          section: "A",
          label: "A",
          tables: 4,
          ordinal: 0,
          selectedMovement: {
            source: "SWISS_TEAMS",
            swissTeams: { teams: 4, rounds: 5, boardsPerRound: 6 },
          },
        },
      ],
    });

    render(<ManageMovementPage backFallbackHref="/back" />);

    // The Swiss Teams "Draw Next Round" control is rendered above the detail
    // view (shares the draw-next-round testid with the pairs control).
    expect(screen.getByTestId("draw-next-round")).toBeInTheDocument();
    expect(screen.getByText("Swiss Teams")).toBeInTheDocument();
  });

  it("re-fetches on the board-result-updated socket event", () => {
    mockUseSections.mockReturnValue({ sections: [section("A")] });
    const mutate = vi.fn();
    mockUseSWR.mockReturnValue({
      data: oneTable,
      isLoading: false,
      mutate,
    });

    render(<ManageMovementPage backFallbackHref="/back" />);

    // The effect registered a BOARD_RESULT_UPDATED handler; invoke it.
    const call = mockOn.mock.calls.find(
      (c) => c[0] === SocketEvents.BOARD_RESULT_UPDATED,
    );
    expect(call).toBeTruthy();
    call![1]();
    expect(mutate).toHaveBeenCalled();
  });
});
