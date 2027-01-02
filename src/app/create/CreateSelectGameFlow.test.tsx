import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";

const mockPush = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));

const mockIsDirectorFor = vi.fn();
const mockVerify = vi.fn();
vi.mock("@/lib/client/director-token", () => ({
  isDirectorFor: (...args: unknown[]) => mockIsDirectorFor(...args),
  verifyDirectorTokenWithServer: (...args: unknown[]) => mockVerify(...args),
}));

// Capture CreateSelectGamePage's onGameSelected so tests can drive it.
let selectHandler: ((id: string, name?: string) => void) | null = null;
vi.mock("@/app/create/CreateSelectGamePage", () => ({
  default: ({
    onGameSelected,
  }: {
    onGameSelected: (id: string, name?: string) => void;
  }) => {
    selectHandler = onGameSelected;
    return <div>select-game-page</div>;
  },
}));

vi.mock("@/components/lobby/ClaimDirectorCode", () => ({
  ClaimDirectorCode: ({
    gameId,
    gameName,
    onSuccess,
    onCancel,
  }: {
    gameId: string;
    gameName: string;
    onSuccess: () => void;
    onCancel: () => void;
  }) => (
    <div>
      <span>{`claim-${gameId}-${gameName}`}</span>
      <button onClick={onSuccess}>claim-success</button>
      <button onClick={onCancel}>claim-cancel</button>
    </div>
  ),
}));

import { CreateSelectGameFlow } from "./CreateSelectGameFlow";

describe("CreateSelectGameFlow", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    selectHandler = null;
    mockVerify.mockResolvedValue(true);
  });

  it("goes straight to the setup screens when already a director", async () => {
    mockIsDirectorFor.mockReturnValue(true);
    render(<CreateSelectGameFlow />);

    await act(async () => selectHandler!("g1"));
    expect(mockPush).toHaveBeenCalledWith("/game/g1/create");
  });

  it("shows the claim screen with the game name when not a director", async () => {
    mockIsDirectorFor.mockReturnValue(false);
    render(<CreateSelectGameFlow />);

    await act(async () => selectHandler!("g1", "Tuesday Pairs"));
    expect(screen.getByText("claim-g1-Tuesday Pairs")).toBeInTheDocument();
  });

  it("falls back to a default game name when none is provided", async () => {
    mockIsDirectorFor.mockReturnValue(false);
    render(<CreateSelectGameFlow />);

    await act(async () => selectHandler!("g1"));
    expect(screen.getByText("claim-g1-this game")).toBeInTheDocument();
  });

  it("goes to the setup screens after a successful claim", async () => {
    mockIsDirectorFor.mockReturnValue(false);
    render(<CreateSelectGameFlow />);

    await act(async () => selectHandler!("g1", "Tuesday"));
    fireEvent.click(screen.getByText("claim-success"));
    expect(mockPush).toHaveBeenCalledWith("/game/g1/create");
  });

  it("returns to the game list when the claim is cancelled", async () => {
    mockIsDirectorFor.mockReturnValue(false);
    render(<CreateSelectGameFlow />);

    await act(async () => selectHandler!("g1", "Tuesday"));
    expect(screen.getByText("claim-g1-Tuesday")).toBeInTheDocument();

    fireEvent.click(screen.getByText("claim-cancel"));
    expect(screen.getByText("select-game-page")).toBeInTheDocument();
  });

  it("shows the claim screen when the server no longer accepts the stored token", async () => {
    mockIsDirectorFor.mockReturnValue(true);
    mockVerify.mockResolvedValue(false);
    render(<CreateSelectGameFlow />);

    await act(async () => selectHandler!("g1", "Tuesday"));
    expect(mockVerify).toHaveBeenCalledWith("g1");
    expect(mockPush).not.toHaveBeenCalled();
    expect(screen.getByText("claim-g1-Tuesday")).toBeInTheDocument();
  });

  it("does not ask the server when no token is stored", async () => {
    mockIsDirectorFor.mockReturnValue(false);
    render(<CreateSelectGameFlow />);

    await act(async () => selectHandler!("g1"));
    expect(mockVerify).not.toHaveBeenCalled();
  });
});
