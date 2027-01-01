import { beforeEach, describe, expect, it, vi } from "vitest";
const mockLog = vi.hoisted(() => ({
  error: vi.fn(),
  warn: vi.fn(),
  info: vi.fn(),
  debug: vi.fn(),
}));
vi.mock("@/lib/log", () => ({ logger: mockLog, childLogger: () => mockLog }));
// The branches here are the reads' outcomes; the real-stack tests
// (timer-swiss-reconcile.real-stack.int.test.ts) cover it on real draws.
vi.mock("@/db/games", () => ({ getDb: vi.fn(() => ({})) }));
vi.mock("@/db/games/queries/boards", () => ({
  highestRoundInSection: vi.fn(async () => 2),
}));
import { getDb } from "@/db/games";
import { highestRoundInSection } from "@/db/games/queries/boards";
import { BridgeTimerEngine, buildConfiguredTimerState } from "@/modules/timer";
import { clearEngine, getAllEngines } from "./engine-store";
import { reconcileDrawnRound } from "./reconcile-drawn-round";

/** A live Swiss timer waiting for round 2's draw. */
function waitingSwiss() {
  const engine = new BridgeTimerEngine({
    ...buildConfiguredTimerState({
      boardsPerRound: 2,
      totalRounds: 3,
      playDuration: 60,
      moveDuration: 10,
      requiresDrawBetweenRounds: true,
    }),
    phase: "awaitingDraw",
    round: 1,
    drawnRound: 1,
  });
  getAllEngines().set("g1:A", engine);
  return engine;
}

describe("reconcileDrawnRound", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getAllEngines().clear();
  });

  it("starts the move of a round drawn that the timer waits for", async () => {
    const engine = waitingSwiss();
    expect(await reconcileDrawnRound("g1", "A", engine)).toBe("started");
    expect(engine.getState()).toMatchObject({ phase: "move", round: 2 });
  });

  it("leaves the timer alone when the game has no database", async () => {
    vi.mocked(getDb).mockReturnValueOnce(null);
    const engine = waitingSwiss();
    expect(await reconcileDrawnRound("g1", "A", engine)).toBe("unchanged");
    expect(engine.getState().phase).toBe("awaitingDraw");
  });

  it("goes on with what the timer knows when the boards cannot be read", async () => {
    vi.mocked(highestRoundInSection).mockRejectedValueOnce(new Error("io"));
    const engine = waitingSwiss();
    expect(await reconcileDrawnRound("g1", "A", engine)).toBe("unchanged");
    expect(engine.getState().phase).toBe("awaitingDraw");
    expect(mockLog.error).toHaveBeenCalled();
  });

  it("does not touch a timer cleared while the boards were read", async () => {
    const engine = waitingSwiss();
    vi.mocked(highestRoundInSection).mockImplementationOnce(async () => {
      clearEngine("g1", "A");
      return 2;
    });
    expect(await reconcileDrawnRound("g1", "A", engine)).toBe("unchanged");
    expect(engine.getState().phase).toBe("awaitingDraw");
  });

  it("does not read anything for a timer that is not Swiss", async () => {
    const engine = new BridgeTimerEngine({
      ...buildConfiguredTimerState({
        boardsPerRound: 2,
        totalRounds: 3,
        playDuration: 60,
        moveDuration: 10,
      }),
      phase: "play",
    });
    expect(await reconcileDrawnRound("g1", "A", engine)).toBe("unchanged");
    expect(highestRoundInSection).not.toHaveBeenCalled();
  });
});
