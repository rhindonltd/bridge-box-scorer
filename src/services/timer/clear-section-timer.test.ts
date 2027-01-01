import { describe, it, expect, vi, beforeEach } from "vitest";
const order = vi.hoisted(() => [] as string[]);
vi.mock("@/services/timer/scheduler", () => ({
  cancelGameSchedule: vi.fn(() => order.push("cancel")),
}));
vi.mock("@/services/timer/engine-store", () => ({
  clearEngine: vi.fn(() => order.push("engine")),
}));
vi.mock("@/db/games/actions/clear-timer-state", () => ({
  clearTimerState: vi.fn(async () => {
    order.push("saved state");
  }),
}));
import { cancelGameSchedule } from "@/services/timer/scheduler";
import { clearEngine } from "@/services/timer/engine-store";
import { clearTimerState } from "@/db/games/actions/clear-timer-state";
import { clearSectionTimer } from "./clear-section-timer";
describe("clearSectionTimer", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    order.length = 0;
  });
  it("cancels the pending phase change first, then drops the engine and the saved state", async () => {
    await clearSectionTimer("g1", "B");
    expect(cancelGameSchedule).toHaveBeenCalledWith("g1", "B");
    expect(clearEngine).toHaveBeenCalledWith("g1", "B");
    expect(clearTimerState).toHaveBeenCalledWith("g1", "B");
    expect(order).toEqual(["cancel", "engine", "saved state"]);
  });
});
