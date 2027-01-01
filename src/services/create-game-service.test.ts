import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/db/game-index/actions/create-game", () => ({
  createBridgeGame: vi.fn(),
}));
vi.mock("@/db/game-index/actions/delete-game", () => ({
  deleteBridgeGame: vi.fn(),
}));
vi.mock("@/db/games/actions/create-game-db", () => ({ createGameDb: vi.fn() }));
vi.mock("@/db/games/actions/remove-game-db", () => ({
  removeGameDb: vi.fn(),
}));
vi.mock("@/db/system/actions/create-login-session", () => ({
  createLoginSession: vi.fn(),
}));

import { createBridgeGame } from "@/db/game-index/actions/create-game";
import { deleteBridgeGame } from "@/db/game-index/actions/delete-game";
import { createGameDb } from "@/db/games/actions/create-game-db";
import { removeGameDb } from "@/db/games/actions/remove-game-db";
import { createLoginSession } from "@/db/system/actions/create-login-session";
import { createGame } from "./create-game-service";

// The route tests cover the steps on real databases; these cover an undo
// that itself fails.
describe("createGame undo", () => {
  const log = { error: vi.fn() } as never as import("pino").Logger;
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(createBridgeGame).mockResolvedValue({
      gameId: "g1",
      tables: 2,
    } as never);
    vi.mocked(createLoginSession).mockRejectedValue(new Error("disk full"));
  });

  it("passes the original error on even when the undo fails, logging each step", async () => {
    vi.mocked(removeGameDb).mockImplementation(() => {
      throw new Error("busy");
    });
    vi.mocked(deleteBridgeGame).mockRejectedValue(new Error("locked"));
    await expect(createGame({} as never, log)).rejects.toThrow("disk full");
    expect(createGameDb).toHaveBeenCalledWith("g1", 2);
    expect(removeGameDb).toHaveBeenCalledWith("g1");
    expect(deleteBridgeGame).toHaveBeenCalledWith("g1");
    expect(log.error).toHaveBeenCalledTimes(2);
  });

  it("doesn't remove a database it didn't create", async () => {
    vi.mocked(createGameDb).mockRejectedValue(new Error("exists"));
    await expect(createGame({} as never, log)).rejects.toThrow("exists");
    expect(removeGameDb).not.toHaveBeenCalled();
    expect(deleteBridgeGame).toHaveBeenCalledWith("g1");
  });
});
