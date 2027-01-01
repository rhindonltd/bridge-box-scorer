import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import { SWRConfig } from "swr";
import type { ReactNode } from "react";
import { setPlayerToken } from "@/lib/client/player-token";

const socket = vi.hoisted(() => {
  const listeners = new Map<string, Set<(payload?: unknown) => void>>();
  return {
    connected: true,
    on(event: string, fn: (payload?: unknown) => void) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(fn);
    },
    off(event: string, fn: (payload?: unknown) => void) {
      listeners.get(event)?.delete(fn);
    },
    fire(event: string, payload?: unknown) {
      for (const fn of [...(listeners.get(event) ?? [])]) fn(payload);
    },
    reset() {
      listeners.clear();
    },
  };
});
vi.mock("@/lib/client/socket", () => ({
  getSocket: () => socket,
  emitWithAck: async () => undefined,
}));

/** Answer `fetch` by URL; record what was asked and with which headers. */
function serve(routes: Record<string, () => [number, unknown]>) {
  const asked: { url: string; headers: Record<string, string> }[] = [];
  vi.mocked(fetch).mockImplementation(async (input, init) => {
    const url = String(input);
    asked.push({
      url,
      headers: (init?.headers ?? {}) as Record<string, string>,
    });
    const route = routes[url];
    const [status, body] = route
      ? route()
      : [404, { success: false, error: "no route" }];
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => body,
    } as Response;
  });
  return asked;
}

const ok = (result: unknown): [number, unknown] => [
  200,
  { success: true, result },
];

const wrapper = ({ children }: { children: ReactNode }) => (
  <SWRConfig
    value={{
      provider: () => new Map(),
      dedupingInterval: 0,
      revalidateOnFocus: false,
      shouldRetryOnError: false,
    }}
  >
    {children}
  </SWRConfig>
);

const resultsChanged = (gameId = "g1") =>
  act(() => socket.fire("game:changed", { gameId, topics: ["results"] }));

import { useScorecard } from "./use-scorecard";

function Probe() {
  const { card, loading } = useScorecard("g1", "A1NS");
  return (
    <div>
      <span data-testid="loading">{String(loading)}</span>
      <span data-testid="card">{card ? card.boards.length : "none"}</span>
    </div>
  );
}

describe("useScorecard", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
    localStorage.clear();
    socket.reset();
    setPlayerToken("g1", { startingPosition: "A1NS", token: "seat-secret" });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("reads the seat's scorecard with the seat's own token", async () => {
    const asked = serve({
      "/api/games/g1/scorecard/A1NS": () => ok({ boards: [{}, {}] }),
    });
    render(<Probe />, { wrapper });

    expect(screen.getByTestId("loading").textContent).toBe("true");
    await waitFor(() =>
      expect(screen.getByTestId("card").textContent).toBe("2"),
    );
    expect(screen.getByTestId("loading").textContent).toBe("false");
    expect(asked[0].headers["x-player-token"]).toBe("seat-secret");
  });

  it("reads it again when the game's results change", async () => {
    let boards = [{}];
    serve({ "/api/games/g1/scorecard/A1NS": () => ok({ boards }) });
    render(<Probe />, { wrapper });
    await waitFor(() =>
      expect(screen.getByTestId("card").textContent).toBe("1"),
    );

    boards = [{}, {}, {}];
    resultsChanged();

    await waitFor(() =>
      expect(screen.getByTestId("card").textContent).toBe("3"),
    );
  });

  it.each([
    [404, "a teams game or no schedule"],
    [401, "the seat is not this device's"],
  ])("stops loading with no scorecard on a %i (%s)", async (status) => {
    serve({
      "/api/games/g1/scorecard/A1NS": () => [
        status,
        { success: false, error: "x" },
      ],
    });
    render(<Probe />, { wrapper });
    await waitFor(() =>
      expect(screen.getByTestId("loading").textContent).toBe("false"),
    );
    expect(screen.getByTestId("card").textContent).toBe("none");
  });
});
