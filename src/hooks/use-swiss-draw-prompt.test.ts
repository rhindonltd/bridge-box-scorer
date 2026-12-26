import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SocketEvents } from "@/socket/socket-events";

const mocks = vi.hoisted(() => ({
  request: vi.fn(),
  handlers: new Map<string, (payload: unknown) => void>(),
}));
vi.mock("@/lib/client/swiss", () => ({
  requestSwissDrawStatus: mocks.request,
}));
vi.mock("@/hooks/use-socket-event", () => ({
  useSocketEvent: (event: string, handler: (payload: unknown) => void) => {
    mocks.handlers.set(event, handler);
  },
}));

import { useSwissDrawPrompt } from "./use-swiss-draw-prompt";

const ready = { section: "A", round: 2, nextRound: 3, ready: true } as const;
const notReady = { ...ready, ready: false } as const;

function push(payload: unknown) {
  act(() => mocks.handlers.get(SocketEvents.SWISS_DRAW_STATUS)!(payload));
}

describe("useSwissDrawPrompt", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.handlers.clear();
    localStorage.clear();
    mocks.request.mockResolvedValue([notReady]);
  });

  it("asks for the status on mount and prompts for a ready round", async () => {
    mocks.request.mockResolvedValue([ready]);
    const { result } = renderHook(() => useSwissDrawPrompt("g1"));
    await waitFor(() => expect(result.current.prompt).toEqual(ready));
    expect(mocks.request).toHaveBeenCalledWith("g1");
  });

  it("has no prompt while the round still has results to come", async () => {
    const { result } = renderHook(() => useSwissDrawPrompt("g1"));
    await waitFor(() => expect(mocks.request).toHaveBeenCalled());
    expect(result.current.prompt).toBeNull();
  });

  it("follows live pushes for its game, and ignores other games", async () => {
    const { result } = renderHook(() => useSwissDrawPrompt("g1"));
    await waitFor(() => expect(mocks.request).toHaveBeenCalled());
    push({ gameId: "g2", statuses: [ready] });
    expect(result.current.prompt).toBeNull();
    push({ gameId: "g1", statuses: [ready] });
    expect(result.current.prompt).toEqual(ready);
    // A correction reopens the round: the prompt goes away.
    push({ gameId: "g1", statuses: [notReady] });
    expect(result.current.prompt).toBeNull();
  });

  it("asks again on reconnect", async () => {
    renderHook(() => useSwissDrawPrompt("g1"));
    await waitFor(() => expect(mocks.request).toHaveBeenCalledTimes(1));
    act(() => mocks.handlers.get(SocketEvents.CONNECT)!(undefined));
    await waitFor(() => expect(mocks.request).toHaveBeenCalledTimes(2));
  });

  it("does not prompt again for a round already answered, even after a reload", async () => {
    mocks.request.mockResolvedValue([ready]);
    const first = renderHook(() => useSwissDrawPrompt("g1"));
    await waitFor(() => expect(first.result.current.prompt).toEqual(ready));
    act(() => first.result.current.markHandled(2));
    expect(first.result.current.prompt).toBeNull();
    first.unmount();

    const again = renderHook(() => useSwissDrawPrompt("g1"));
    await waitFor(() => expect(mocks.request).toHaveBeenCalledTimes(2));
    expect(again.result.current.prompt).toBeNull();
    // The next round's results all in: asked again.
    push({ gameId: "g1", statuses: [{ ...ready, round: 3, nextRound: 4 }] });
    expect(again.result.current.prompt).toMatchObject({ round: 3 });
  });

  it("stays quiet when the status request fails", async () => {
    mocks.request.mockRejectedValue(new Error("Unauthorized"));
    const { result } = renderHook(() => useSwissDrawPrompt("g1"));
    await waitFor(() => expect(mocks.request).toHaveBeenCalled());
    expect(result.current.prompt).toBeNull();
  });
});
