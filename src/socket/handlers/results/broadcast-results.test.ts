import { describe, it, expect, vi, beforeEach } from "vitest";
vi.mock("@/socket/broadcast/swiss-draw-status", () => ({
  pushSwissDrawStatus: vi.fn(),
}));
vi.mock("@/services/board-service", () => ({
  getBoardInstances: vi.fn(),
  buildTeamTravellerMatches: vi.fn(),
}));
vi.mock("@/db/games/queries/get-section-movement", () => ({
  getAnySectionMovement: vi.fn(),
}));
import {
  getBoardInstances,
  buildTeamTravellerMatches,
} from "@/services/board-service";
import { getAnySectionMovement } from "@/db/games/queries/get-section-movement";
import {
  broadcastLeaderboardChanged,
  broadcastResultsChanged,
  buildTravellerPayload,
} from "./broadcast-results";
import { pushSwissDrawStatus } from "@/socket/broadcast/swiss-draw-status";
import { SocketEvents } from "@/socket/socket-events";

function makeIo() {
  const emit = vi.fn();
  const to = vi.fn(() => ({ emit }));
  return { to, _emit: emit } as any;
}

const db = {} as never;

describe("broadcastResultsChanged", () => {
  beforeEach(() => vi.clearAllMocks());

  it("tells the game's room its results changed, and nothing more", async () => {
    const io = makeIo();
    await broadcastResultsChanged(io, "g1");

    expect(io.to).toHaveBeenCalledWith("game:g1");
    expect(io._emit.mock.calls).toEqual([
      [SocketEvents.GAME_CHANGED, { gameId: "g1", topics: ["results"] }],
    ]);
  });

  it("tells director devices the Swiss draw status", async () => {
    const io = makeIo();
    await broadcastResultsChanged(io, "g1");
    expect(pushSwissDrawStatus).toHaveBeenCalledWith(io, "g1");
  });
});

describe("broadcastLeaderboardChanged", () => {
  beforeEach(() => vi.clearAllMocks());

  it("tells the game's room its results changed", async () => {
    const io = makeIo();
    await broadcastLeaderboardChanged(io, "g1");

    expect(io.to).toHaveBeenCalledWith("game:g1");
    expect(io._emit.mock.calls).toEqual([
      [SocketEvents.GAME_CHANGED, { gameId: "g1", topics: ["results"] }],
    ]);
    expect(pushSwissDrawStatus).not.toHaveBeenCalled();
  });

  it("does nothing when there is no socket server (a script, a test)", async () => {
    await expect(
      broadcastLeaderboardChanged(null, "g1"),
    ).resolves.toBeUndefined();
  });
});

describe("buildTravellerPayload", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getBoardInstances).mockResolvedValue([{ boardNumber: 3 }] as any);
    vi.mocked(getAnySectionMovement).mockResolvedValue(null);
    vi.mocked(buildTeamTravellerMatches).mockResolvedValue([]);
  });

  it("gives a pairs board its lines and no team framing", async () => {
    expect(await buildTravellerPayload(db, 3)).toEqual({
      instances: [{ boardNumber: 3 }],
      teamMatches: [],
    });
    expect(buildTeamTravellerMatches).not.toHaveBeenCalled();
  });

  it.each([["SWISS_TEAMS"], ["AMERICAN_WHIST_TEAMS"]])(
    "adds the team-match framing for a %s movement",
    async (source) => {
      vi.mocked(getAnySectionMovement).mockResolvedValue({ source } as any);
      vi.mocked(buildTeamTravellerMatches).mockResolvedValue([
        { match: 1 },
      ] as any);

      const payload = await buildTravellerPayload(db, 3);

      expect(buildTeamTravellerMatches).toHaveBeenCalledWith(db, 3);
      expect(payload.teamMatches).toEqual([{ match: 1 }]);
    },
  );

  it("never includes the board's hands", async () => {
    expect(await buildTravellerPayload(db, 3)).not.toHaveProperty("deal");
  });
});
