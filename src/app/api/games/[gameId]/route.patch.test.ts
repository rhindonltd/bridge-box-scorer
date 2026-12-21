// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/db/games", () => ({ getDb: vi.fn() }));
vi.mock("@/services/security/director-token", () => ({
  validateDirectorToken: vi.fn(),
}));
vi.mock("@/db/game-index/queries/is-game-finalised", () => ({
  isGameFinalised: vi.fn().mockResolvedValue(false),
}));
vi.mock("@/db/game-index/actions/update-event-details", () => ({
  updateEventDetails: vi.fn(),
}));
vi.mock("@/db/game-index/actions/update-combined-ranking", () => ({
  updateCombinedRanking: vi.fn(),
}));
vi.mock("@/services/clear-section-movements", () => ({
  clearSectionMovements: vi.fn().mockResolvedValue([]),
}));
vi.mock("@/socket/broadcast/section-broadcast", () => ({
  broadcastSectionMovementChanged: vi.fn(),
}));
vi.mock("@/socket/broadcast/game-broadcast", () => ({
  broadcastGameUpdated: vi.fn(),
}));
vi.mock("@/socket/broadcast/joinable-broadcast", () => ({
  broadcastJoinableGames: vi.fn(),
}));
vi.mock("@/socket/handlers/results/broadcast-results", () => ({
  broadcastLeaderboardChanged: vi.fn(),
}));
vi.mock("@/socket/websocket", () => ({ getIO: vi.fn() }));
vi.mock("@/lib/log", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
  childLogger: () => ({
    error: vi.fn(),
    warn: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
  }),
}));

import { getDb } from "@/db/games";
import { validateDirectorToken } from "@/services/security/director-token";
import { updateEventDetails } from "@/db/game-index/actions/update-event-details";
import { broadcastGameUpdated } from "@/socket/broadcast/game-broadcast";
import { broadcastJoinableGames } from "@/socket/broadcast/joinable-broadcast";
import { PATCH } from "./route";

function patch(body: unknown) {
  const req = new Request("http://localhost/api/games/g1", {
    method: "PATCH",
    headers: { "Content-Type": "application/json", "x-director-token": "tok" },
    body: JSON.stringify(body),
  });
  return PATCH(
    req as never,
    { params: Promise.resolve({ gameId: "g1" }) } as never,
  );
}

describe("PATCH /api/games/[gameId] event details", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getDb).mockResolvedValue({} as never);
    vi.mocked(validateDirectorToken).mockReturnValue(true);
    vi.mocked(updateEventDetails).mockResolvedValue({
      structuralChange: false,
      dateChanged: false,
    });
  });

  it("passes the event date and BridgeWebs event to the update", async () => {
    const res = await patch({
      eventDate: "2026-12-15",
      bridgewebsEventId: "evt-7",
    });

    expect(res.status).toBe(200);
    expect(updateEventDetails).toHaveBeenCalledWith(
      "g1",
      expect.objectContaining({
        eventDate: "2026-12-15",
        bridgewebsEventId: "evt-7",
      }),
    );
  });

  it("accepts a null BridgeWebs event to clear it", async () => {
    const res = await patch({ bridgewebsEventId: null });

    expect(res.status).toBe(200);
    expect(updateEventDetails).toHaveBeenCalledWith(
      "g1",
      expect.objectContaining({ bridgewebsEventId: null }),
    );
  });

  it("refreshes the Join list when the date changed", async () => {
    vi.mocked(updateEventDetails).mockResolvedValue({
      structuralChange: false,
      dateChanged: true,
    });

    await patch({ eventDate: "2026-12-15" });

    expect(broadcastJoinableGames).toHaveBeenCalledTimes(1);
    expect(broadcastGameUpdated).toHaveBeenCalledWith("g1");
  });

  it("leaves the Join list alone when the date did not change", async () => {
    await patch({ eventDate: "2026-12-14", eventName: "Monday" });

    expect(broadcastJoinableGames).not.toHaveBeenCalled();
  });

  it("rejects an event date that is not date-only", async () => {
    const res = await patch({ eventDate: "2026-12-15T10:00:00.000Z" });

    expect(res.status).toBe(400);
    expect(updateEventDetails).not.toHaveBeenCalled();
  });
});
