import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/client/socket", () => ({ emitWithAck: vi.fn() }));
vi.mock("@/lib/client/director-token", () => ({
  getDirectorToken: vi.fn(() => "dir-tok"),
}));

import { emitWithAck } from "@/lib/client/socket";
import { getDirectorToken } from "@/lib/client/director-token";
import { SocketEvents } from "@/socket/socket-events";
import {
  previewNextSwissRound,
  commitNextSwissRound,
  previewNextSwissTeamsRound,
  commitNextSwissTeamsRound,
  requestSwissDrawStatus,
  type SwissPreviewAck,
} from "./swiss";

const previewAck: SwissPreviewAck = {
  roundNumber: 3,
  tables: 2,
  seating: [
    { tableNumber: 1, ns: 1, ew: 3 },
    { tableNumber: 2, ns: 2, ew: 4 },
  ],
  sitOutPairId: null,
  halfMatch: null,
  named: { tables: [], bye: null, halfMatch: null },
  advisoryInputs: {
    tables: 2,
    playedOpponents: [],
    hadBye: [],
    directionCounts: [],
    stationary: [],
  },
  standings: [{ id: 1, name: "Alice / Bob", total: 30, rank: 1, tied: false }],
  hadUnavoidableRepeat: false,
  hadStationaryConflict: false,
};

describe("previewNextSwissRound", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("emits PREVIEW_NEXT_SWISS_ROUND with the game, section and director token", async () => {
    vi.mocked(emitWithAck).mockResolvedValue(previewAck);

    await expect(previewNextSwissRound("g1", "A")).resolves.toEqual(previewAck);

    expect(emitWithAck).toHaveBeenCalledWith(
      SocketEvents.PREVIEW_NEXT_SWISS_ROUND,
      { gameId: "g1", section: "A", directorToken: "dir-tok" },
    );
  });

  it("passes an empty token when none is stored for the game", async () => {
    vi.mocked(getDirectorToken).mockReturnValueOnce(null);
    vi.mocked(emitWithAck).mockResolvedValue(previewAck);

    await previewNextSwissRound("g1", "B");

    expect(emitWithAck).toHaveBeenCalledWith(
      SocketEvents.PREVIEW_NEXT_SWISS_ROUND,
      { gameId: "g1", section: "B", directorToken: "" },
    );
  });

  it("rejects with the server's message when the preview fails", async () => {
    vi.mocked(emitWithAck).mockRejectedValue(
      new Error("Current round is not fully scored"),
    );

    await expect(previewNextSwissRound("g1", "A")).rejects.toThrow(
      "Current round is not fully scored",
    );
  });
});

describe("commitNextSwissRound", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("emits DRAW_NEXT_SWISS_ROUND with the seating, sit-out and director token", async () => {
    vi.mocked(emitWithAck).mockResolvedValue({ roundNumber: 3 });

    const seating = [
      { tableNumber: 1, ns: 1, ew: 3 },
      { tableNumber: 2, ns: 2, ew: 4 },
    ];

    await expect(
      commitNextSwissRound("g1", "A", seating, null),
    ).resolves.toEqual({ roundNumber: 3 });

    expect(emitWithAck).toHaveBeenCalledWith(
      SocketEvents.DRAW_NEXT_SWISS_ROUND,
      {
        gameId: "g1",
        section: "A",
        directorToken: "dir-tok",
        seating,
        sitOutPairId: null,
        halfMatch: null,
      },
    );
  });

  it("forwards a chosen sit-out pair id", async () => {
    vi.mocked(emitWithAck).mockResolvedValue({ roundNumber: 4 });

    await commitNextSwissRound(
      "g1",
      "A",
      [{ tableNumber: 1, ns: 1, ew: 3 }],
      2,
    );

    expect(emitWithAck).toHaveBeenCalledWith(
      SocketEvents.DRAW_NEXT_SWISS_ROUND,
      expect.objectContaining({ sitOutPairId: 2 }),
    );
  });

  it("rejects with the server's message when the commit fails", async () => {
    vi.mocked(emitWithAck).mockRejectedValue(
      new Error("That seating isn't valid"),
    );

    await expect(commitNextSwissRound("g1", "A", [], null)).rejects.toThrow(
      "That seating isn't valid",
    );
  });
});

describe("previewNextSwissTeamsRound", () => {
  beforeEach(() => vi.clearAllMocks());

  it("emits the teams preview event with the director token", async () => {
    vi.mocked(emitWithAck).mockResolvedValue({ roundNumber: 2 });
    await expect(previewNextSwissTeamsRound("g1", "A")).resolves.toEqual({
      roundNumber: 2,
    });
    expect(emitWithAck).toHaveBeenCalledWith(
      SocketEvents.PREVIEW_NEXT_SWISS_TEAMS_ROUND,
      { gameId: "g1", section: "A", directorToken: "dir-tok" },
    );
  });

  it("passes an empty token when none is stored", async () => {
    vi.mocked(getDirectorToken).mockReturnValueOnce(null);
    vi.mocked(emitWithAck).mockResolvedValue({});
    await previewNextSwissTeamsRound("g1", "A");
    expect(emitWithAck).toHaveBeenCalledWith(
      SocketEvents.PREVIEW_NEXT_SWISS_TEAMS_ROUND,
      { gameId: "g1", section: "A", directorToken: "" },
    );
  });
});

describe("commitNextSwissTeamsRound", () => {
  beforeEach(() => vi.clearAllMocks());

  it("emits the teams draw event with matches, bye and triple", async () => {
    vi.mocked(emitWithAck).mockResolvedValue({ roundNumber: 2 });
    const matches = [{ a: 1, b: 2 }] as any;
    await expect(
      commitNextSwissTeamsRound("g1", "A", matches, 3, null),
    ).resolves.toEqual({ roundNumber: 2 });
    expect(emitWithAck).toHaveBeenCalledWith(
      SocketEvents.DRAW_NEXT_SWISS_TEAMS_ROUND,
      {
        gameId: "g1",
        section: "A",
        directorToken: "dir-tok",
        matches,
        byeTeamId: 3,
        triple: null,
      },
    );
  });

  it("passes an empty token when none is stored", async () => {
    vi.mocked(getDirectorToken).mockReturnValueOnce(null);
    vi.mocked(emitWithAck).mockResolvedValue({ roundNumber: 1 });
    await commitNextSwissTeamsRound("g1", "A", [], null, null);
    expect(emitWithAck).toHaveBeenCalledWith(
      SocketEvents.DRAW_NEXT_SWISS_TEAMS_ROUND,
      expect.objectContaining({ directorToken: "" }),
    );
  });
});

describe("commitNextSwissRound halfMatch", () => {
  it("forwards an explicit half-match seating", async () => {
    vi.mocked(emitWithAck).mockResolvedValue({ roundNumber: 5 });
    const halfMatch = { tableNumber: 3 } as any;
    await commitNextSwissRound("g1", "A", [], null, halfMatch);
    expect(emitWithAck).toHaveBeenCalledWith(
      SocketEvents.DRAW_NEXT_SWISS_ROUND,
      expect.objectContaining({ halfMatch }),
    );
  });
});

describe("commitNextSwissRound without a stored token", () => {
  it("passes an empty token", async () => {
    vi.mocked(getDirectorToken).mockReturnValueOnce(null);
    vi.mocked(emitWithAck).mockResolvedValue({ roundNumber: 1 });
    await commitNextSwissRound("g1", "A", [], null);
    expect(emitWithAck).toHaveBeenCalledWith(
      SocketEvents.DRAW_NEXT_SWISS_ROUND,
      expect.objectContaining({ directorToken: "" }),
    );
  });
});

describe("requestSwissDrawStatus", () => {
  it("asks with this device's director token and returns the statuses", async () => {
    const statuses = [{ section: "A", round: 1, nextRound: 2, ready: true }];
    vi.mocked(emitWithAck).mockResolvedValue({ statuses });
    await expect(requestSwissDrawStatus("g1")).resolves.toEqual(statuses);
    expect(emitWithAck).toHaveBeenCalledWith(
      SocketEvents.REQUEST_SWISS_DRAW_STATUS,
      { gameId: "g1", directorToken: "dir-tok" },
    );
  });

  it("sends an empty token when the device holds none", async () => {
    vi.mocked(getDirectorToken).mockReturnValueOnce(null);
    vi.mocked(emitWithAck).mockResolvedValue({ statuses: [] });
    await requestSwissDrawStatus("g1");
    expect(emitWithAck).toHaveBeenCalledWith(
      SocketEvents.REQUEST_SWISS_DRAW_STATUS,
      { gameId: "g1", directorToken: "" },
    );
  });
});
