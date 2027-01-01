import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, act, waitFor } from "@testing-library/react";

const mockOn = vi.fn();
const mockOff = vi.fn();
const mockEmit = vi.fn();
const mockEmitWithAck = vi.fn();
const mockEmitEvent = vi.fn();

vi.mock("@/lib/client/socket", () => ({
  getSocket: () => ({ on: mockOn, off: mockOff, emit: mockEmit }),
  emitWithAck: (...args: unknown[]) => mockEmitWithAck(...args),
  emitEvent: (...args: unknown[]) => mockEmitEvent(...args),
}));

vi.mock("@/context/GameContext", () => ({
  useRequiredGame: () => ({ game: { gameId: "g1", gameType: "PAIRS" } }),
}));

import { TimerProvider, useTimerContext } from "./TimerContext";
import { SocketEvents } from "@/socket/socket-events";

const snapshot = {
  version: 1,
  phase: "play" as const,
  board: 1,
  round: 2,
  boardsPerRound: 3,
  totalRounds: 5,
  playDuration: 420,
  moveDuration: 60,
  isRunning: false,
  phaseStartedAt: null,
  remainingMs: 300_000,
  section: "A",
  serverNow: Date.now(),
  breakProblems: [],
};

function Probe() {
  const { timerState, isConnected, now } = useTimerContext();
  return (
    <div>
      <span data-testid="connected">{String(isConnected)}</span>
      <span data-testid="round">{timerState?.round ?? "none"}</span>
      <span data-testid="phase">{timerState?.phase ?? "none"}</span>
      <span data-testid="now">{now()}</span>
    </div>
  );
}

describe("TimerProvider", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockEmitWithAck.mockResolvedValue(null);
  });

  it("requests the section's timer snapshot on mount", async () => {
    render(
      <TimerProvider section="A">
        <Probe />
      </TimerProvider>,
    );

    await waitFor(() =>
      expect(mockEmitWithAck).toHaveBeenCalledWith(
        SocketEvents.REQUEST_STATE_TIMER,
        { gameId: "g1", section: "A" },
      ),
    );
  });

  it("subscribes to timer:sync and reconnect", () => {
    render(
      <TimerProvider section="A">
        <Probe />
      </TimerProvider>,
    );

    expect(mockOn).toHaveBeenCalledWith(
      SocketEvents.TIMER_SYNC,
      expect.any(Function),
    );
    expect(mockOn).toHaveBeenCalledWith(
      SocketEvents.CONNECT,
      expect.any(Function),
    );
  });

  it("seeds state from the request ack", async () => {
    mockEmitWithAck.mockResolvedValue(snapshot);

    render(
      <TimerProvider section="A">
        <Probe />
      </TimerProvider>,
    );

    await waitFor(() =>
      expect(screen.getByTestId("round").textContent).toBe("2"),
    );
    expect(screen.getByTestId("connected").textContent).toBe("true");
  });

  it("applies live timer:sync events for its own section", async () => {
    render(
      <TimerProvider section="A">
        <Probe />
      </TimerProvider>,
    );
    // The mount's request (no timer yet) is answered before the push, as the
    // server's single connection delivers them.
    await act(async () => {
      await mockEmitWithAck.mock.results[0]?.value;
    });

    const syncCall = mockOn.mock.calls.find(
      (c) => c[0] === SocketEvents.TIMER_SYNC,
    );
    const handler = syncCall![1];

    // Omit breakProblems so the `problems ?? []` fallback branch is taken.
    const noProblems = { ...snapshot, breakProblems: undefined };
    act(() => {
      handler({ ...noProblems, phase: "move", round: 3 });
    });

    await waitFor(() =>
      expect(screen.getByTestId("phase").textContent).toBe("move"),
    );
    expect(screen.getByTestId("round").textContent).toBe("3");
  });

  it("ignores timer:sync events for a different section", async () => {
    mockEmitWithAck.mockResolvedValue(snapshot);

    render(
      <TimerProvider section="A">
        <Probe />
      </TimerProvider>,
    );

    await waitFor(() =>
      expect(screen.getByTestId("round").textContent).toBe("2"),
    );

    const handler = mockOn.mock.calls.find(
      (c) => c[0] === SocketEvents.TIMER_SYNC,
    )![1];

    // A sync for section B must not change section A's state.
    act(() => {
      handler({ ...snapshot, section: "B", round: 9, phase: "move" });
    });

    // Still showing A's values.
    expect(screen.getByTestId("round").textContent).toBe("2");
    expect(screen.getByTestId("phase").textContent).toBe("play");
  });

  it("leaves the section timer room on unmount", () => {
    const { unmount } = render(
      <TimerProvider section="A">
        <Probe />
      </TimerProvider>,
    );

    unmount();

    expect(mockEmitEvent).toHaveBeenCalledWith(SocketEvents.LEAVE_TIMER, {
      gameId: "g1",
      section: "A",
    });
  });

  it("drops its timer when a reconnect's snapshot says there is none (cleared while offline)", async () => {
    mockEmitWithAck.mockResolvedValueOnce(snapshot);
    render(
      <TimerProvider section="A">
        <Probe />
      </TimerProvider>,
    );
    await waitFor(() =>
      expect(screen.getByTestId("round").textContent).toBe("2"),
    );
    mockEmitWithAck.mockResolvedValueOnce(null);
    const reconnect = mockOn.mock.calls.find(
      (c) => c[0] === SocketEvents.CONNECT,
    )![1];
    act(() => reconnect());
    await waitFor(() =>
      expect(screen.getByTestId("round").textContent).toBe("none"),
    );
    expect(screen.getByTestId("connected").textContent).toBe("false");
  });
  it("keeps its timer when a reconnect's snapshot request is refused", async () => {
    mockEmitWithAck.mockResolvedValueOnce(snapshot);
    render(
      <TimerProvider section="A">
        <Probe />
      </TimerProvider>,
    );
    await waitFor(() =>
      expect(screen.getByTestId("round").textContent).toBe("2"),
    );
    mockEmitWithAck.mockRejectedValueOnce(new Error("Internal error"));
    const reconnect = mockOn.mock.calls.find(
      (c) => c[0] === SocketEvents.CONNECT,
    )![1];
    await act(async () => reconnect());
    await waitFor(() => expect(mockEmitWithAck).toHaveBeenCalledTimes(2));
    expect(screen.getByTestId("round").textContent).toBe("2");
  });
  it("re-requests the snapshot on reconnect", async () => {
    render(
      <TimerProvider section="A">
        <Probe />
      </TimerProvider>,
    );

    await waitFor(() => expect(mockEmitWithAck).toHaveBeenCalledTimes(1));

    const reconnectCall = mockOn.mock.calls.find(
      (c) => c[0] === SocketEvents.CONNECT,
    );
    const reconnect = reconnectCall![1];

    act(() => {
      reconnect();
    });

    await waitFor(() => expect(mockEmitWithAck).toHaveBeenCalledTimes(2));
  });

  it("exposes a server-clock-corrected now() that seeds its offset from serverNow", async () => {
    const fixed = 1_000_000;
    vi.spyOn(Date, "now").mockReturnValue(fixed);
    // serverNow ahead of the client clock by 5s => now() should be +5s.
    mockEmitWithAck.mockResolvedValue({
      ...snapshot,
      serverNow: fixed + 5_000,
    });

    render(
      <TimerProvider section="A">
        <Probe />
      </TimerProvider>,
    );

    await waitFor(() =>
      expect(screen.getByTestId("now").textContent).toBe(String(fixed + 5_000)),
    );
    vi.restoreAllMocks();
  });

  it("ignores a snapshot that resolves after unmount", async () => {
    let resolve!: (value: unknown) => void;
    mockEmitWithAck.mockReturnValue(
      new Promise((res) => {
        resolve = res;
      }),
    );

    const { unmount } = render(
      <TimerProvider section="A">
        <Probe />
      </TimerProvider>,
    );

    // Unmount first (sets cancelled = true), then let the request resolve.
    unmount();
    await act(async () => {
      resolve(snapshot);
      await Promise.resolve();
    });
    // apply() short-circuits on cancelled, so no state update / act warning.
  });

  it("clears its state on a timer:cleared event for its own section", async () => {
    mockEmitWithAck.mockResolvedValue(snapshot);

    render(
      <TimerProvider section="A">
        <Probe />
      </TimerProvider>,
    );

    // Seed state first.
    await waitFor(() =>
      expect(screen.getByTestId("round").textContent).toBe("2"),
    );
    expect(screen.getByTestId("connected").textContent).toBe("true");

    const clearedHandler = mockOn.mock.calls.find(
      (c) => c[0] === SocketEvents.TIMER_CLEARED,
    )![1];

    act(() => {
      clearedHandler({ section: "A" });
    });

    await waitFor(() =>
      expect(screen.getByTestId("round").textContent).toBe("none"),
    );
    expect(screen.getByTestId("connected").textContent).toBe("false");
    expect(screen.getByTestId("phase").textContent).toBe("none");
  });

  it("ignores a timer:cleared event for a different section", async () => {
    mockEmitWithAck.mockResolvedValue(snapshot);

    render(
      <TimerProvider section="A">
        <Probe />
      </TimerProvider>,
    );

    await waitFor(() =>
      expect(screen.getByTestId("round").textContent).toBe("2"),
    );

    const clearedHandler = mockOn.mock.calls.find(
      (c) => c[0] === SocketEvents.TIMER_CLEARED,
    )![1];

    act(() => {
      clearedHandler({ section: "B" });
    });

    // Section A's state is untouched.
    expect(screen.getByTestId("round").textContent).toBe("2");
    expect(screen.getByTestId("connected").textContent).toBe("true");
  });

  it("useTimerContext throws when used outside a provider", () => {
    function Orphan() {
      useTimerContext();
      return null;
    }
    expect(() => render(<Orphan />)).toThrow(
      /must be used within a TimerProvider/,
    );
  });
});
