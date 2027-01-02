import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const mockMutateGame = vi.fn();
const mockReplace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mockReplace }),
}));
vi.mock("@/context/GameContext", () => ({
  useRequiredGame: () => ({
    game: { gameId: "g1" },
    mutateGame: mockMutateGame,
  }),
}));

let mockSections: { section: string; label: string }[] = [];
vi.mock("@/hooks/use-sections", () => ({
  useSections: () => ({ sections: mockSections }),
}));
let mockStartCheck: {
  canStart: boolean;
  problems: {
    code: string;
    message: string;
    section?: string;
  }[];
  sitOutSeat: string | null;
  isLoading?: boolean;
  failed?: boolean;
  recheck?: () => void;
} = { canStart: false, problems: [], sitOutSeat: null };
vi.mock("@/app/game/[gameId]/create/use-start-check", () => ({
  useStartCheck: () => mockStartCheck,
}));

const mockStartGame = vi.fn().mockResolvedValue(undefined);
vi.mock("@/lib/client/game", () => ({
  startGame: (...args: unknown[]) => mockStartGame(...args),
}));

vi.mock("@/components/layout/GamePageLayout", () => ({
  GamePageLayout: ({
    headerRight,
    actions,
    backAction,
    hideBack,
    children,
  }: {
    headerRight?: React.ReactNode;
    actions?: React.ReactNode;
    backAction?: () => void;
    hideBack?: boolean;
    children: React.ReactNode;
  }) => (
    <div>
      {headerRight}
      {!hideBack && <button onClick={backAction}>Go back</button>}
      {children}
      <div>{actions}</div>
    </div>
  ),
}));

import { StartGameScreen } from "./StartGameScreen";

describe("StartGameScreen", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStartCheck = { canStart: false, problems: [], sitOutSeat: null };
    mockSections = [];
  });

  it("shows a back arrow only when given a back action", () => {
    const onBack = vi.fn();
    const { rerender } = render(<StartGameScreen />);
    expect(screen.queryByRole("button", { name: "Go back" })).toBeNull();

    rerender(<StartGameScreen onBack={onBack} />);
    fireEvent.click(screen.getByRole("button", { name: "Go back" }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it("says it is checking, not that there are problems, while the check runs", () => {
    mockStartCheck = { ...mockStartCheck, isLoading: true };
    render(<StartGameScreen />);
    expect(screen.getByText("Checking the game…")).toBeInTheDocument();
    expect(screen.queryByText(/Resolve the following/)).not.toBeInTheDocument();
  });

  it("says when the check failed, and tries again on request", () => {
    const recheck = vi.fn();
    mockStartCheck = { ...mockStartCheck, failed: true, recheck };
    render(<StartGameScreen />);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "whether the game can be started",
    );
    expect(screen.queryByText(/Resolve the following/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(recheck).toHaveBeenCalled();
  });

  it("lists issues and shows NO Start Game button when the game cannot start", () => {
    mockStartCheck = {
      canStart: false,
      problems: [
        { code: "NO_PAIRS_SEATED", message: "No pairs are seated yet." },
      ],
      sitOutSeat: null,
    };

    render(<StartGameScreen />);

    expect(screen.getByText("No pairs are seated yet.")).toBeInTheDocument();
    // In the error state only the issue list shows — no (disabled) button.
    expect(
      screen.queryByRole("button", { name: "Start Game" }),
    ).not.toBeInTheDocument();
  });

  it("groups issues under section headings for a multi-section game", () => {
    mockStartCheck = {
      canStart: false,
      problems: [
        {
          code: "NO_PAIRS_SEATED",
          message: "No pairs are seated yet.",
          section: "A",
        },
        {
          code: "MULTIPLE_EMPTY_POSITIONS",
          message: "More than one pair is missing.",
          section: "B",
        },
      ],
      sitOutSeat: null,
    };

    render(<StartGameScreen />);

    expect(screen.getByText("A")).toBeInTheDocument();
    expect(screen.getByText("B")).toBeInTheDocument();
    expect(screen.getByText("No pairs are seated yet.")).toBeInTheDocument();
    expect(
      screen.getByText("More than one pair is missing."),
    ).toBeInTheDocument();
  });

  it("headed by each section's name when the sections have been renamed", () => {
    mockSections = [
      { section: "A", label: "Red" },
      { section: "B", label: "Blue" },
    ];
    mockStartCheck = {
      canStart: false,
      problems: [
        { code: "NO_PAIRS_SEATED", message: "No pairs.", section: "A" },
        { code: "MULTIPLE_EMPTY_POSITIONS", message: "Missing.", section: "B" },
      ],
      sitOutSeat: null,
    };
    render(<StartGameScreen />);
    expect(screen.getByText("Red")).toBeInTheDocument();
    expect(screen.getByText("Blue")).toBeInTheDocument();
    expect(screen.queryByText(/Section [AB]/)).toBeNull();
  });
  it("does not show a section heading for a single-section game", () => {
    mockStartCheck = {
      canStart: false,
      problems: [
        {
          code: "NO_PAIRS_SEATED",
          message: "No pairs are seated yet.",
          section: "A",
        },
      ],
      sitOutSeat: null,
    };

    render(<StartGameScreen />);

    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.getByText("No pairs are seated yet.")).toBeInTheDocument();
  });

  it("shows the ready state as one clickable Start Game card", () => {
    mockStartCheck = { canStart: true, problems: [], sitOutSeat: null };

    render(<StartGameScreen />);

    // The whole card is the control, named by everything it shows; it is
    // enabled.
    const card = screen.getByRole("button", { name: /Tap to Start Game/ });
    expect(card).toHaveAccessibleName(/^Everything’s ready/);
    expect(card).toHaveTextContent("Tap to Start Game");
    expect(card).toBeEnabled();
  });

  it("shows the sit-out note when one pair short but startable", () => {
    mockStartCheck = { canStart: true, problems: [], sitOutSeat: "A3EW" };

    render(<StartGameScreen />);

    expect(screen.getByText(/A3EW will sit out/)).toBeInTheDocument();
  });

  it("starts the game when the button is clicked", async () => {
    mockStartCheck = { canStart: true, problems: [], sitOutSeat: null };

    render(<StartGameScreen />);
    fireEvent.click(screen.getByRole("button", { name: /Tap to Start Game/ }));

    await waitFor(() => expect(mockStartGame).toHaveBeenCalledWith("g1"));
    await waitFor(() => expect(mockMutateGame).toHaveBeenCalled());
    // Setup is finished: back to the main menu.
    expect(mockReplace).toHaveBeenCalledWith("/");
  });

  it("alerts when starting the game fails", async () => {
    mockStartCheck = { canStart: true, problems: [], sitOutSeat: null };
    mockStartGame.mockRejectedValueOnce(new Error("nope"));
    const alertSpy = vi.spyOn(window, "alert").mockImplementation(() => {});

    render(<StartGameScreen />);
    fireEvent.click(screen.getByRole("button", { name: /Tap to Start Game/ }));

    await waitFor(() => expect(alertSpy).toHaveBeenCalledWith("nope"));
  });

  it("falls back to a generic message when the failure is not an Error", async () => {
    mockStartCheck = { canStart: true, problems: [], sitOutSeat: null };
    // A non-Error rejection value exercises the cond-expr's false arm.
    mockStartGame.mockRejectedValueOnce("boom");
    const alertSpy = vi.spyOn(window, "alert").mockImplementation(() => {});

    render(<StartGameScreen />);
    fireEvent.click(screen.getByRole("button", { name: /Tap to Start Game/ }));

    await waitFor(() =>
      expect(alertSpy).toHaveBeenCalledWith("Failed to start game"),
    );
  });

  it("groups multiple problems within the same section together", () => {
    mockStartCheck = {
      canStart: false,
      problems: [
        { code: "A1", message: "First issue.", section: "A" },
        { code: "A2", message: "Second issue.", section: "A" },
      ],
      sitOutSeat: null,
    };

    render(<StartGameScreen />);

    // Both messages appear under a single section bucket (the `if (!bucket)`
    // false arm reuses the existing group).
    expect(screen.getByText("First issue.")).toBeInTheDocument();
    expect(screen.getByText("Second issue.")).toBeInTheDocument();
  });
});
