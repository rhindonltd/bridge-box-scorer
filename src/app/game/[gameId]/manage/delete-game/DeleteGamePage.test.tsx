import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const mockClearDirectorToken = vi.fn();
const mockGetDirectorToken = vi.fn();

vi.mock("@/context/GameContext", () => ({
  useRequiredGame: () => ({
    game: { gameId: "g1", eventName: "Tuesday Pairs" },
  }),
}));

vi.mock("@/lib/client/director-token", () => ({
  clearDirectorToken: (...args: unknown[]) => mockClearDirectorToken(...args),
  getDirectorToken: (...args: unknown[]) => mockGetDirectorToken(...args),
}));

vi.mock("@/components/layout/GamePageLayout", () => ({
  GamePageLayout: ({
    headerTitle,
    actions,
    children,
    backAction,
    hideHeaderMenu,
  }: {
    headerTitle: string;
    actions?: React.ReactNode;
    children: React.ReactNode;
    backAction?: () => void;
    hideHeaderMenu?: boolean;
  }) => (
    <div data-testid="layout" data-hide-header-menu={String(hideHeaderMenu)}>
      {backAction && (
        <button aria-label="Go back" onClick={backAction} type="button" />
      )}
      <h1>{headerTitle}</h1>
      {children}
      <div>{actions}</div>
    </div>
  ),
}));

import { DeleteGamePage } from "./DeleteGamePage";

describe("DeleteGamePage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetDirectorToken.mockReturnValue("tok-123");
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders the confirmation prompt with the event name", () => {
    render(<DeleteGamePage onGameDeleted={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByText("Tuesday Pairs")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Yes, Delete Game" }),
    ).toBeInTheDocument();
  });

  it("calls onCancel when Cancel is clicked", () => {
    const onCancel = vi.fn();
    render(<DeleteGamePage onGameDeleted={vi.fn()} onCancel={onCancel} />);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalled();
  });

  it("wires the header back arrow to onCancel", () => {
    const onCancel = vi.fn();
    render(<DeleteGamePage onGameDeleted={vi.fn()} onCancel={onCancel} />);
    fireEvent.click(screen.getByLabelText("Go back"));
    expect(onCancel).toHaveBeenCalled();
  });

  it("deletes the game on success and clears the token", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ success: true, result: {} }),
    });
    vi.stubGlobal("fetch", fetchMock);
    const onGameDeleted = vi.fn();

    render(<DeleteGamePage onGameDeleted={onGameDeleted} onCancel={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "Yes, Delete Game" }));

    // Button shows in-progress state.
    expect(
      await screen.findByRole("button", { name: "Deleting..." }),
    ).toBeInTheDocument();

    await waitFor(() => expect(onGameDeleted).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/games/g1/delete",
      expect.objectContaining({
        method: "DELETE",
        headers: { "x-director-token": "tok-123" },
      }),
    );
    // The DELETE carries no request body — the token travels in the header.
    expect(fetchMock.mock.calls[0][1].body).toBeUndefined();
    expect(mockClearDirectorToken).toHaveBeenCalledWith("g1");
  });

  it("sends an empty token header when no director token is stored", async () => {
    mockGetDirectorToken.mockReturnValue(null);
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ success: true, result: {} }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<DeleteGamePage onGameDeleted={vi.fn()} onCancel={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Yes, Delete Game" }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/games/g1/delete",
        expect.objectContaining({ headers: { "x-director-token": "" } }),
      ),
    );
  });

  it("shows the server error message when the request fails", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({ error: "Game is locked" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<DeleteGamePage onGameDeleted={vi.fn()} onCancel={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Yes, Delete Game" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Game is locked",
    );
    // Button re-enabled to its default label.
    expect(
      screen.getByRole("button", { name: "Yes, Delete Game" }),
    ).toBeInTheDocument();
  });

  it("falls back to a default error message when none is provided", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({}),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<DeleteGamePage onGameDeleted={vi.fn()} onCancel={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Yes, Delete Game" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Failed to delete game",
    );
  });

  it("shows a network error when the request throws", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("offline"));
    vi.stubGlobal("fetch", fetchMock);

    render(<DeleteGamePage onGameDeleted={vi.fn()} onCancel={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Yes, Delete Game" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Network error. Please try again.",
    );
  });
  it("keeps the header menu unless opened from game setup", () => {
    const { unmount } = render(
      <DeleteGamePage onGameDeleted={vi.fn()} onCancel={vi.fn()} />,
    );
    expect(screen.getByTestId("layout")).toHaveAttribute(
      "data-hide-header-menu",
      "false",
    );
    unmount();
    render(
      <DeleteGamePage onGameDeleted={vi.fn()} onCancel={vi.fn()} fromSetup />,
    );
    expect(screen.getByTestId("layout")).toHaveAttribute(
      "data-hide-header-menu",
      "true",
    );
  });
});
