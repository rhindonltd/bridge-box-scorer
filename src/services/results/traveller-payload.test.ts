import { describe, it, expect, vi, beforeEach } from "vitest";
vi.mock("@/services/results/traveller-service", () => ({
  getBoardInstances: vi.fn(),
  buildTeamTravellerMatches: vi.fn(),
}));
vi.mock("@/db/game/queries/get-section-movement", () => ({
  getAnySectionMovement: vi.fn(),
}));
import {
  getBoardInstances,
  buildTeamTravellerMatches,
} from "@/services/results/traveller-service";
import { getAnySectionMovement } from "@/db/game/queries/get-section-movement";
import { buildTravellerPayload } from "./traveller-payload";

const db = {} as never;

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
