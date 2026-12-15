import { describe, it, expect, vi, beforeEach } from "vitest";
import { localDateOnly } from "@/model/event-date";

const mockRows = vi.fn();
vi.mock("@/db/game-index", () => ({
  getDb: () => ({
    select: () => ({
      from: () => ({
        where: () => ({ orderBy: () => mockRows() }),
      }),
    }),
  }),
}));

const mockStarted = vi.fn();
vi.mock("@/db/games/queries/is-game-started", () => ({
  isGameStarted: (id: string) => mockStarted(id),
}));

import { findAllGames, findNotStartedGames } from "./find-all-games";

function daysFromToday(days: number): Date {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d;
}

const today = localDateOnly(new Date());
const yesterday = localDateOnly(daysFromToday(-1));
const tomorrow = localDateOnly(daysFromToday(1));

describe("find-all-games", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRows.mockResolvedValue([
      { gameId: "running", eventDate: today },
      { gameId: "setup", eventDate: today },
      { gameId: "running2", eventDate: today },
    ]);
    mockStarted.mockImplementation(
      async (id: string) => !id.startsWith("setup"),
    );
  });

  it("findAllGames lists only started games, in order", async () => {
    expect((await findAllGames()).map((g) => g.gameId)).toEqual([
      "running",
      "running2",
    ]);
  });

  it("findAllGames keeps a started game from an earlier day", async () => {
    mockRows.mockResolvedValue([
      { gameId: "past-midnight", eventDate: yesterday },
    ]);
    expect((await findAllGames()).map((g) => g.gameId)).toEqual([
      "past-midnight",
    ]);
  });

  it("findNotStartedGames lists only games still being set up", async () => {
    expect((await findNotStartedGames()).map((g) => g.gameId)).toEqual([
      "setup",
    ]);
  });

  it("findNotStartedGames hides drafts dated before today", async () => {
    mockRows.mockResolvedValue([
      { gameId: "setup-yesterday", eventDate: yesterday },
      { gameId: "setup-today", eventDate: today },
      { gameId: "setup-tomorrow", eventDate: tomorrow },
      { gameId: "setup-old-iso", eventDate: "2020-03-01T10:00:00.000Z" },
    ]);
    expect((await findNotStartedGames()).map((g) => g.gameId)).toEqual([
      "setup-today",
      "setup-tomorrow",
    ]);
  });

  it("findNotStartedGames does not open the database of a hidden draft", async () => {
    mockRows.mockResolvedValue([
      { gameId: "setup-yesterday", eventDate: yesterday },
    ]);
    await findNotStartedGames();
    expect(mockStarted).not.toHaveBeenCalled();
  });
});
