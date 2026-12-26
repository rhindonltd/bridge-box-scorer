import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("@/lib/client/director-token", () => ({
  getDirectorToken: vi.fn(() => "director-tok"),
}));

import { getDirectorToken } from "@/lib/client/director-token";

import {
  createSection,
  splitSection,
  renameSection,
  deleteSection,
  updateSectionTables,
  setSectionMovementSpec,
  setSectionTeamsMovementSpec,
  setSectionAmericanWhistTeamsMovement,
  setSectionCirculationTeamsMovement,
  setSectionMitchellMovement,
  setSectionThurnerTeamsMovement,
  setSectionStaggerTeamsMovement,
  setSectionHeadToHeadTeamsMovement,
  setSectionSwissMovement,
  setSectionSwissTeamsMovement,
} from "./sections";

const okResponse = {
  ok: true,
  json: async () => ({ success: true, result: {} }),
};

describe("sections client (HTTP)", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    fetchMock = vi.fn().mockResolvedValue(okResponse);
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function lastCall() {
    const [url, init] = fetchMock.mock.calls[0];
    return { url, init, body: init.body ? JSON.parse(init.body) : undefined };
  }

  it("createSection POSTs to /sections with the header and body", async () => {
    await createSection("g1", "A", 8, "North");
    const { url, init, body } = lastCall();
    expect(url).toBe("/api/games/g1/sections");
    expect(init.method).toBe("POST");
    expect(init.headers["x-director-token"]).toBe("director-tok");
    expect(body).toEqual({ section: "A", label: "North", tables: 8 });
  });

  it("renameSection PATCHes /sections/[section]", async () => {
    await renameSection("g1", "A", "Red Room");
    const { url, init, body } = lastCall();
    expect(url).toBe("/api/games/g1/sections/A");
    expect(init.method).toBe("PATCH");
    expect(body).toEqual({ label: "Red Room" });
  });

  it("deleteSection DELETEs /sections/[section] with no body", async () => {
    await deleteSection("g1", "B");
    const { url, init } = lastCall();
    expect(url).toBe("/api/games/g1/sections/B");
    expect(init.method).toBe("DELETE");
    expect(init.body).toBeUndefined();
  });

  it("updateSectionTables PUTs /sections/[section]/tables", async () => {
    await updateSectionTables("g1", "A", 12);
    const { url, init, body } = lastCall();
    expect(url).toBe("/api/games/g1/sections/A/tables");
    expect(init.method).toBe("PUT");
    expect(body).toEqual({ tables: 12 });
  });

  it("setSectionAmericanWhistTeamsMovement PUTs the American Whist setup", async () => {
    await setSectionAmericanWhistTeamsMovement("g1", "A", {
      teams: 5,
      boardsPerRound: 4,
    });
    const { url, init, body } = lastCall();
    expect(url).toBe("/api/games/g1/sections/A/movement");
    expect(init.method).toBe("PUT");
    expect(body).toEqual({
      americanWhistTeams: { teams: 5, boardsPerRound: 4 },
    });
  });

  it("setSectionHeadToHeadTeamsMovement PUTs the head-to-head setup", async () => {
    await setSectionHeadToHeadTeamsMovement("g1", "A", { boardsPerRound: 12 });
    const { url, body } = lastCall();
    expect(url).toBe("/api/games/g1/sections/A/movement");
    expect(body).toEqual({ headToHeadTeams: { boardsPerRound: 12 } });
  });
  it("setSectionStaggerTeamsMovement PUTs the Stagger setup", async () => {
    await setSectionStaggerTeamsMovement("g1", "A", {
      teams: 6,
      boardsPerRound: 4,
    });
    const { url, body } = lastCall();
    expect(url).toBe("/api/games/g1/sections/A/movement");
    expect(body).toEqual({ staggerTeams: { teams: 6, boardsPerRound: 4 } });
  });
  it("setSectionThurnerTeamsMovement PUTs the Thurner setup", async () => {
    await setSectionThurnerTeamsMovement("g1", "A", {
      teams: 6,
      boardsPerRound: 3,
    });
    const { url, body } = lastCall();
    expect(url).toBe("/api/games/g1/sections/A/movement");
    expect(body).toEqual({ thurnerTeams: { teams: 6, boardsPerRound: 3 } });
  });
  it("setSectionCirculationTeamsMovement PUTs the Circulation setup", async () => {
    await setSectionCirculationTeamsMovement("g1", "A", { boardsPerRound: 8 });
    const { url, init, body } = lastCall();
    expect(url).toBe("/api/games/g1/sections/A/movement");
    expect(init.method).toBe("PUT");
    expect(body).toEqual({ circulationTeams: { boardsPerRound: 8 } });
  });
  it("setSectionTeamsMovementSpec PUTs the teams library id + boardsPerRound", async () => {
    await setSectionTeamsMovementSpec("g1", "A", 7, 4);
    const { url, init, body } = lastCall();
    expect(url).toBe("/api/games/g1/sections/A/movement");
    expect(init.method).toBe("PUT");
    expect(body).toEqual({ teamsSpecId: 7, boardsPerRound: 4 });
  });

  it("setSectionMovementSpec PUTs /sections/[section]/movement with id + boardsPerRound", async () => {
    await setSectionMovementSpec("g1", "A", 42, 2);
    const { url, init, body } = lastCall();
    expect(url).toBe("/api/games/g1/sections/A/movement");
    expect(init.method).toBe("PUT");
    expect(body).toEqual({ id: 42, boardsPerRound: 2 });
  });

  it("setSectionMitchellMovement PUTs /sections/[section]/movement with the mitchell spec", async () => {
    const mitchell = { tables: 8, rounds: 8, boardsPerRound: 2 };
    await setSectionMitchellMovement("g1", "A", mitchell);
    const { body } = lastCall();
    expect(body).toEqual({ mitchell });
  });

  it("setSectionSwissMovement PUTs /sections/[section]/movement with the swiss spec", async () => {
    const swiss = {
      tables: 6,
      rounds: 8,
      boardsPerRound: 3,
      stationaryPairs: [1, 9],
    };
    await setSectionSwissMovement("g1", "A", swiss);
    const { url, init, body } = lastCall();
    expect(url).toBe("/api/games/g1/sections/A/movement");
    expect(init.method).toBe("PUT");
    expect(body).toEqual({ swiss });
  });

  it("setSectionSwissTeamsMovement PUTs /sections/[section]/movement with the swissTeams spec", async () => {
    const swissTeams = { teams: 6, rounds: 7, boardsPerRound: 4 };
    await setSectionSwissTeamsMovement("g1", "A", swissTeams);
    const { url, init, body } = lastCall();
    expect(url).toBe("/api/games/g1/sections/A/movement");
    expect(init.method).toBe("PUT");
    expect(body).toEqual({ swissTeams });
  });

  it("splitSection POSTs to /sections/split with the input", async () => {
    const input = { from: "A", newSection: "B", tablesToNewSection: 3 };
    await splitSection("g1", input);
    const { url, init, body } = lastCall();
    expect(url).toBe("/api/games/g1/sections/split");
    expect(init.method).toBe("POST");
    expect(body).toEqual(input);
  });

  it("throws the server error message on a non-ok response", async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      json: async () => ({ success: false, error: "Section A already exists" }),
    });

    await expect(createSection("g1", "A", 8)).rejects.toThrow(
      "Section A already exists",
    );
  });

  it("falls back to the default message when the error body cannot be parsed", async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      json: async () => {
        throw new Error("not json");
      },
    });

    await expect(deleteSection("g1", "A")).rejects.toThrow("Request failed");
  });

  it("sends an empty token header when no director token is stored", async () => {
    vi.mocked(getDirectorToken).mockReturnValueOnce(null);
    await deleteSection("g1", "A");
    const { init } = lastCall();
    expect(init.headers["x-director-token"]).toBe("");
  });
});
