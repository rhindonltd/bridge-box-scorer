import { describe, expect, it, vi, beforeEach } from "vitest";
import { renderHook } from "@testing-library/react";
import { SocketEvents } from "@/socket/socket-events";
import { useSocketRevalidate } from "./use-socket-revalidate";

const listeners = new Map<string, (payload?: unknown) => void>();
const mockOn = vi.fn((event: string, fn: (payload?: unknown) => void) => {
  listeners.set(event, fn);
});
const mockOff = vi.fn((event: string) => {
  listeners.delete(event);
});
vi.mock("@/lib/client/socket", () => ({
  getSocket: () => ({ on: mockOn, off: mockOff }),
}));

const mockMutate = vi.fn();
vi.mock("swr", () => ({
  mutate: (...args: unknown[]) => mockMutate(...args),
}));

const fire = (event: string, payload?: unknown) =>
  listeners.get(event)!(payload);

describe("useSocketRevalidate", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listeners.clear();
  });

  it("revalidates the key on each listed event and on reconnect", () => {
    renderHook(() => useSocketRevalidate("/api/x", ["a", "b"]));

    fire("a");
    fire("b");
    fire(SocketEvents.CONNECT);

    expect(mockMutate).toHaveBeenCalledTimes(3);
    expect(mockMutate).toHaveBeenCalledWith("/api/x");
  });

  it("revalidates only when a trigger's predicate accepts the payload", () => {
    renderHook(() =>
      useSocketRevalidate("/api/x", [
        { event: "section", when: (p) => p === "A" },
      ]),
    );

    fire("section", "B");
    expect(mockMutate).not.toHaveBeenCalled();
    fire("section", "A");
    expect(mockMutate).toHaveBeenCalledWith("/api/x");
  });

  it("uses the latest key without re-subscribing", () => {
    const { rerender } = renderHook(
      ({ key }) => useSocketRevalidate(key, ["a"]),
      { initialProps: { key: "/api/old" } },
    );

    rerender({ key: "/api/new" });
    fire("a");

    expect(mockOn).toHaveBeenCalledTimes(2); // "a" and CONNECT, once each
    expect(mockMutate).toHaveBeenCalledWith("/api/new");
  });

  it("re-subscribes when the event list changes, and cleans up on unmount", () => {
    const { rerender, unmount } = renderHook(
      ({ events }) => useSocketRevalidate("/api/x", events),
      { initialProps: { events: ["a"] } },
    );

    rerender({ events: ["b"] });
    expect(mockOff).toHaveBeenCalledWith("a", expect.any(Function));
    expect(listeners.has("b")).toBe(true);

    unmount();
    expect(listeners.size).toBe(0);
  });
});
