import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import SelectGamePage from "./SelectGamePage";

// Stub the presentational child so we isolate page wiring.
vi.mock("@/components/lobby/SelectGame", () => ({
  SelectGame: ({ headerTitle, games, onGameSelected }: any) => (
    <div data-testid="select-game">
      <span>{headerTitle}</span>
      <span data-testid="game-count">{games.length} games</span>
      <button onClick={() => onGameSelected("picked")}>Select</button>
    </div>
  ),
}));

const lobby = vi.hoisted(() =>
  vi.fn(() => ({
    games: [{ gameId: "g1" }, { gameId: "g2" }],
    isLoading: false,
  })),
);
vi.mock("@/components/lobby/use-lobby-games", () => ({ useLobbyGames: lobby }));
describe("SelectGamePage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("passes the header title and the fetched games through to SelectGame", async () => {
    render(
      <SelectGamePage headerTitle="Header Title" onGameSelected={vi.fn()} />,
    );
    expect(screen.getByText("Header Title")).toBeInTheDocument();
    expect(await screen.findByText("2 games")).toBeInTheDocument();
  });

  it("forwards the selected game id to onGameSelected", () => {
    const fn = vi.fn();
    render(<SelectGamePage headerTitle="Header Title" onGameSelected={fn} />);
    fireEvent.click(screen.getByRole("button", { name: "Select" }));
    expect(fn).toHaveBeenCalledWith("picked");
  });

  it("reads the joinable games, kept current by the lobby hook", () => {
    render(
      <SelectGamePage headerTitle="Header Title" onGameSelected={vi.fn()} />,
    );
    expect(lobby).toHaveBeenCalledWith("/api/games/joinable");
  });
});
