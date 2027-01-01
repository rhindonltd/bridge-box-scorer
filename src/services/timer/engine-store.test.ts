import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/db/games/queries/find-timer-state", () => ({
  findTimerState: vi.fn(),
}));

vi.mock("@/db/games/actions/update-timer-state", () => ({
  updateTimerState: vi.fn(),
}));

import { findTimerState } from "@/db/games/queries/find-timer-state";
import { updateTimerState } from "@/db/games/actions/update-timer-state";
import {
  clearEngine,
  createEngine,
  getEngine,
  getAllEngines,
  isCurrentEngine,
} from "./engine-store";
import { buildConfiguredTimerState } from "@/modules/timer/timer-state";
import type { TimerState } from "@/modules/timer/timer-state";

describe("engine-store", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("createEngine", () => {
    it("creates a new engine with correct initial state", async () => {
      vi.mocked(updateTimerState).mockResolvedValue(undefined);

      const engine = await createEngine("game-1", "A", 3, 5, 420, 60);

      expect(engine).toBeDefined();
      expect(engine.getState()).toMatchObject({
        version: 1,
        phase: "play",
        board: 1,
        round: 1,
        boardsPerRound: 3,
        totalRounds: 5,
        playDuration: 420,
        moveDuration: 60,
        isRunning: false,
      });
    });

    it("persists the timer state to the database", async () => {
      vi.mocked(updateTimerState).mockResolvedValue(undefined);

      await createEngine("game-2", "A", 2, 4, 300, 45);

      expect(updateTimerState).toHaveBeenCalledWith(
        "game-2",
        "A",
        expect.objectContaining({
          version: 1,
          phase: "play",
          boardsPerRound: 2,
          totalRounds: 4,
          playDuration: 300,
          moveDuration: 45,
        }),
      );
    });

    it("caches the engine so getEngine returns it", async () => {
      vi.mocked(updateTimerState).mockResolvedValue(undefined);

      const created = await createEngine("cached-1", "A", 3, 5, 420, 60);
      const fetched = await getEngine("cached-1", "A");

      expect(fetched).toBe(created);
      expect(findTimerState).not.toHaveBeenCalled();
    });
  });

  describe("getEngine", () => {
    it("returns null if no engine exists in cache and DB returns null", async () => {
      vi.mocked(findTimerState).mockResolvedValue(null);

      const engine = await getEngine("nonexistent", "A");

      expect(engine).toBeNull();
    });

    it("creates engine from DB state if not in cache", async () => {
      const dbState: TimerState = {
        version: 1,
        phase: "move",
        board: 1,
        round: 2,
        boardsPerRound: 3,
        totalRounds: 5,
        playDuration: 420,
        moveDuration: 60,
        isRunning: false,
        phaseStartedAt: null,
        remainingMs: 30000,
      };

      vi.mocked(findTimerState).mockResolvedValue(dbState);

      const engine = await getEngine("db-game", "A");

      expect(engine).not.toBeNull();
      expect(engine!.getState()).toMatchObject({
        phase: "move",
        round: 2,
        isRunning: false,
      });
    });
  });

  describe("getAllEngines", () => {
    it("returns the map of all created engines", async () => {
      vi.mocked(updateTimerState).mockResolvedValue(undefined);

      await createEngine("all-engines-1", "A", 3, 5, 420, 60);

      const allEngines = getAllEngines();

      expect(allEngines).toBeInstanceOf(Map);
      expect(allEngines.has("all-engines-1:A")).toBe(true);
    });
  });
  describe("a clear while the store is waiting on the database", () => {
    const saved = {
      ...buildConfiguredTimerState({
        boardsPerRound: 2,
        totalRounds: 3,
        playDuration: 60,
        moveDuration: 10,
      }),
      phase: "play" as const,
    };
    /** A read or write the test releases when it chooses. */
    function deferred<T>() {
      let release!: (v: T) => void;
      const promise = new Promise<T>((r) => (release = r));
      return { promise, release };
    }
    beforeEach(() => getAllEngines().clear());

    it("getEngine does not bring back a timer cleared while it was being read", async () => {
      const read = deferred<TimerState | null>();
      vi.mocked(findTimerState).mockReturnValueOnce(read.promise);
      const loading = getEngine("g-race", "A");
      clearEngine("g-race", "A");
      read.release(saved);
      expect(await loading).toBeNull();
      expect(getAllEngines().has("g-race:A")).toBe(false);
    });

    it("two loads at once share one engine", async () => {
      const first = deferred<TimerState | null>();
      const second = deferred<TimerState | null>();
      vi.mocked(findTimerState)
        .mockReturnValueOnce(first.promise)
        .mockReturnValueOnce(second.promise);
      const a = getEngine("g-two", "A");
      const b = getEngine("g-two", "A");
      first.release(saved);
      second.release(saved);
      const [ea, eb] = await Promise.all([a, b]);
      expect(ea).toBe(eb);
      expect(isCurrentEngine("g-two", "A", ea!)).toBe(true);
    });

    it("createEngine's engine is no longer live when the timer is cleared while it is saved", async () => {
      const write = deferred<void>();
      vi.mocked(updateTimerState).mockReturnValueOnce(write.promise);
      const creating = createEngine("g-create", "A", 2, 3, 60, 10);
      clearEngine("g-create", "A");
      write.release();
      const engine = await creating;
      expect(isCurrentEngine("g-create", "A", engine)).toBe(false);
    });

    it("createEngine leaves no engine behind when its state cannot be saved", async () => {
      vi.mocked(updateTimerState).mockRejectedValueOnce(new Error("disk full"));
      await expect(createEngine("g-fail", "A", 2, 3, 60, 10)).rejects.toThrow(
        "disk full",
      );
      expect(getAllEngines().has("g-fail:A")).toBe(false);
    });

    it("createEngine keeps a newer engine when its own save fails after a replacement", async () => {
      const write = deferred<void>();
      let fail!: (e: Error) => void;
      vi.mocked(updateTimerState).mockReturnValueOnce(
        new Promise<void>((_, reject) => (fail = reject)),
      );
      const creating = createEngine("g-swap", "A", 2, 3, 60, 10);
      vi.mocked(updateTimerState).mockReturnValueOnce(write.promise);
      const replacing = createEngine("g-swap", "A", 2, 3, 90, 10);
      write.release();
      const replacement = await replacing;
      fail(new Error("disk full"));
      await expect(creating).rejects.toThrow("disk full");
      expect(isCurrentEngine("g-swap", "A", replacement)).toBe(true);
    });
  });
});
