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

import { useRoundResults } from "./use-round-results";

function Probe({ boards }: { boards: number[] }) {
  const byBoard = useRoundResults("g1", boards);
  return (
    <span data-testid="out">
      {byBoard === null
        ? "loading"
        : [...byBoard].map(([n, rows]) => `${n}:${rows.length}`).join(",")}
    </span>
  );
}

describe("useRoundResults", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
    localStorage.clear();
    socket.reset();
    setPlayerToken("g1", { startingPosition: "A2NS", token: "t" });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("is null until the answer arrives, then keyed by board", async () => {
    const asked = serve({
      "/api/games/g1/round-results?boards=5,6&seat=A2NS": () =>
        ok({
          boards: [
            { boardNumber: 5, instances: [{}, {}] },
            { boardNumber: 6, instances: [{}] },
          ],
        }),
    });
    render(<Probe boards={[5, 6]} />, { wrapper });

    expect(screen.getByTestId("out").textContent).toBe("loading");
    await waitFor(() =>
      expect(screen.getByTestId("out").textContent).toBe("5:2,6:1"),
    );
    expect(asked[0].headers["x-player-token"]).toBe("t");
  });

  it("reads the round again when a late result comes in from the other room", async () => {
    let rows = [{}];
    serve({
      "/api/games/g1/round-results?boards=5&seat=A2NS": () =>
        ok({ boards: [{ boardNumber: 5, instances: rows }] }),
    });
    render(<Probe boards={[5]} />, { wrapper });
    await waitFor(() =>
      expect(screen.getByTestId("out").textContent).toBe("5:1"),
    );

    rows = [{}, {}];
    resultsChanged();

    await waitFor(() =>
      expect(screen.getByTestId("out").textContent).toBe("5:2"),
    );
  });

  it("falls back to an empty map when the server cannot answer", async () => {
    serve({
      "/api/games/g1/round-results?boards=5&seat=A2NS": () => [
        500,
        { success: false, error: "x" },
      ],
    });
    render(<Probe boards={[5]} />, { wrapper });
    await waitFor(() => expect(screen.getByTestId("out").textContent).toBe(""));
  });
});
