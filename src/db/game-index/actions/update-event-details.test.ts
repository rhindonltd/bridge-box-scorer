import { describe, it, expect, vi, beforeEach } from "vitest";

const setSpy = vi.fn();
const whereSpy = vi.fn();

vi.mock("@/db/game-index", () => ({
  getDb: () => ({
    update: () => ({
      set: (values: unknown) => {
        setSpy(values);
        return { where: whereSpy };
      },
    }),
  }),
}));

vi.mock("@/db/game-index/queries/find-game-by-id", () => ({
  findGameById: vi.fn(),
}));

import { updateEventDetails } from "./update-event-details";
import { findGameById } from "@/db/game-index/queries/find-game-by-id";

const baseGame = {
  gameId: "g1",
  eventName: "Monday Pairs",
  director: "Jane",
  gameType: "PAIRS",
  eventFormat: "STANDARD",
  scoringType: "MP",
  leadCardRequired: true,
  handEntryEnabled: false,
  selectedMovement: '{"source":"MITCHELL"}',
  eventDate: "2026-12-14",
  bridgewebsEventId: "evt-42",
} as never;

describe("updateEventDetails", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(findGameById).mockResolvedValue(baseGame);
  });

  it("applies only the provided fields and leaves the movement when nothing structural changes", async () => {
    await updateEventDetails("g1", {
      eventName: "Tuesday Pairs",
      leadCardRequired: false,
    });

    const payload = setSpy.mock.calls[0][0];
    expect(payload).toEqual({
      eventName: "Tuesday Pairs",
      leadCardRequired: false,
    });
    // No structural change -> selectedMovement is NOT cleared.
    expect(payload).not.toHaveProperty("selectedMovement");
  });

  it("clears the selected movement when the game type changes", async () => {
    await expect(
      updateEventDetails("g1", { gameType: "TEAMS" }),
    ).resolves.toEqual({ structuralChange: true, dateChanged: false });

    const payload = setSpy.mock.calls[0][0];
    expect(payload).toMatchObject({
      gameType: "TEAMS",
      selectedMovement: null,
    });
  });

  it("clears the selected movement when the format changes (Swiss)", async () => {
    await updateEventDetails("g1", { eventFormat: "SWISS" });
    expect(setSpy.mock.calls[0][0]).toMatchObject({
      eventFormat: "SWISS",
      selectedMovement: null,
    });
  });

  it("clears the selected movement when the scoring type changes", async () => {
    await updateEventDetails("g1", { scoringType: "XIMP" });
    expect(setSpy.mock.calls[0][0]).toMatchObject({
      scoringType: "XIMP",
      selectedMovement: null,
    });
  });

  it("does not clear the movement when a structural field is set to its current value", async () => {
    await expect(
      updateEventDetails("g1", {
        gameType: "PAIRS",
        scoringType: "MP",
        eventName: "Renamed",
      }),
    ).resolves.toEqual({ structuralChange: false, dateChanged: false });
    const payload = setSpy.mock.calls[0][0];
    expect(payload).not.toHaveProperty("selectedMovement");
    expect(payload).toMatchObject({ eventName: "Renamed" });
  });

  describe("event date and BridgeWebs event", () => {
    it("moves the date and drops the old day's BridgeWebs event", async () => {
      await expect(
        updateEventDetails("g1", { eventDate: "2026-12-15" }),
      ).resolves.toEqual({ structuralChange: false, dateChanged: true });

      expect(setSpy.mock.calls[0][0]).toEqual({
        eventDate: "2026-12-15",
        bridgewebsEventId: null,
      });
    });

    it("keeps the BridgeWebs event named in the same update", async () => {
      await updateEventDetails("g1", {
        eventDate: "2026-12-15",
        bridgewebsEventId: "evt-99",
      });

      expect(setSpy.mock.calls[0][0]).toEqual({
        eventDate: "2026-12-15",
        bridgewebsEventId: "evt-99",
      });
    });

    it("leaves the BridgeWebs event alone when the date is unchanged", async () => {
      await expect(
        updateEventDetails("g1", { eventDate: "2026-12-14" }),
      ).resolves.toEqual({ structuralChange: false, dateChanged: false });

      expect(setSpy.mock.calls[0][0]).toEqual({ eventDate: "2026-12-14" });
    });

    it("compares against the day of a stored full ISO timestamp", async () => {
      vi.mocked(findGameById).mockResolvedValue({
        ...(baseGame as object),
        eventDate: "2026-12-14T09:30:00.000Z",
      } as never);

      await expect(
        updateEventDetails("g1", { eventDate: "2026-12-14" }),
      ).resolves.toMatchObject({ dateChanged: false });
      expect(setSpy.mock.calls[0][0]).not.toHaveProperty("bridgewebsEventId");
    });

    it("sets or clears the BridgeWebs event without touching the date", async () => {
      await updateEventDetails("g1", { bridgewebsEventId: "evt-7" });
      await updateEventDetails("g1", { bridgewebsEventId: null });

      expect(setSpy.mock.calls[0][0]).toEqual({ bridgewebsEventId: "evt-7" });
      expect(setSpy.mock.calls[1][0]).toEqual({ bridgewebsEventId: null });
    });
  });
});
