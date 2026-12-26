import { describe, expect, it, vi, beforeEach } from "vitest";
import { renderHook } from "@testing-library/react";
import { useSocketEvent } from "./use-socket-event";

const mockOn = vi.fn();
const mockOff = vi.fn();

vi.mock("@/lib/client/socket", () => ({
  getSocket: () => ({
    on: mockOn,
    off: mockOff,
  }),
}));

describe("useSocketEvent", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("subscribes to the socket event on mount", () => {
    renderHook(() => useSocketEvent("test-event", vi.fn()));

    expect(mockOn).toHaveBeenCalledWith("test-event", expect.any(Function));
  });

  it("unsubscribes the same listener on unmount", () => {
    const { unmount } = renderHook(() => useSocketEvent("test-event", vi.fn()));
    const listener = mockOn.mock.calls[0][1];

    unmount();

    expect(mockOff).toHaveBeenCalledWith("test-event", listener);
  });

  it("invokes the handler when the event fires", () => {
    const handler = vi.fn();

    renderHook(() => useSocketEvent("data-event", handler));
    mockOn.mock.calls[0][1]({ foo: "bar" });

    expect(handler).toHaveBeenCalledWith({ foo: "bar" });
  });

  it("calls the latest handler without re-subscribing", () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = renderHook(
      ({ handler }) => useSocketEvent("evt", handler),
      { initialProps: { handler: first } },
    );

    rerender({ handler: second });
    mockOn.mock.calls[0][1]("payload");

    expect(mockOn).toHaveBeenCalledTimes(1);
    expect(mockOff).not.toHaveBeenCalled();
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledWith("payload");
  });

  it("moves the subscription when the event name changes", () => {
    const { rerender } = renderHook(
      ({ event }) => useSocketEvent(event, vi.fn()),
      { initialProps: { event: "a" } },
    );

    rerender({ event: "b" });

    expect(mockOff).toHaveBeenCalledWith("a", expect.any(Function));
    expect(mockOn).toHaveBeenLastCalledWith("b", expect.any(Function));
  });
});
