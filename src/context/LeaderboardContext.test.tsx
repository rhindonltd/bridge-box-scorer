import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import { SWRConfig } from "swr";
import type { ReactNode } from "react";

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

vi.mock("@/context/GameContext", () => ({
  useRequiredGame: () => ({ game: { gameId: "g1", gameType: "PAIRS" } }),
}));

import {
  LeaderboardProvider,
  useLeaderboardContext,
} from "./LeaderboardContext";

function Probe() {
  const { leaderboard, sections, isLoading, failed } = useLeaderboardContext();
  return (
    <div>
      <span data-testid="loading">{String(isLoading)}</span>
      <span data-testid="failed">{String(failed)}</span>
      <span data-testid="overall">{JSON.stringify(leaderboard)}</span>
      <span data-testid="sections">
        {sections.map((s) => s.section).join(",")}
      </span>
    </div>
  );
}

const show = () =>
  render(
    <LeaderboardProvider>
      <Probe />
    </LeaderboardProvider>,
    { wrapper },
  );

describe("LeaderboardProvider", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
    socket.reset();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("reads the standings from the leaderboard route", async () => {
    const asked = serve({
      "/api/games/g1/leaderboard": () =>
        ok({ leaderboard: { overall: "first" }, sections: [{ section: "A" }] }),
    });
    show();

    expect(screen.getByTestId("loading").textContent).toBe("true");
    await waitFor(() =>
      expect(screen.getByTestId("overall").textContent).toBe(
        '{"overall":"first"}',
      ),
    );
    expect(screen.getByTestId("sections").textContent).toBe("A");
    expect(screen.getByTestId("loading").textContent).toBe("false");
    expect(asked[0].url).toBe("/api/games/g1/leaderboard");
  });

  it("shows the new standings after the game's results change", async () => {
    let version = "first";
    serve({
      "/api/games/g1/leaderboard": () =>
        ok({ leaderboard: { overall: version }, sections: [] }),
    });
    show();
    await waitFor(() =>
      expect(screen.getByTestId("overall").textContent).toContain("first"),
    );

    version = "second";
    resultsChanged();

    await waitFor(() =>
      expect(screen.getByTestId("overall").textContent).toContain("second"),
    );
  });

  it("has no combined ranking when the server sends none", async () => {
    serve({
      "/api/games/g1/leaderboard": () =>
        ok({
          leaderboard: null,
          sections: [{ section: "A" }, { section: "B" }],
        }),
    });
    show();
    await waitFor(() =>
      expect(screen.getByTestId("sections").textContent).toBe("A,B"),
    );
    expect(screen.getByTestId("overall").textContent).toBe("null");
  });

  it.each([
    [404, "the game is gone"],
    [500, "scoring failed"],
  ])("stops loading and reports a failure on a %i (%s)", async (status) => {
    serve({
      "/api/games/g1/leaderboard": () => [
        status,
        { success: false, error: "x" },
      ],
    });
    show();
    await waitFor(() =>
      expect(screen.getByTestId("failed").textContent).toBe("true"),
    );
    expect(screen.getByTestId("loading").textContent).toBe("false");
    expect(screen.getByTestId("overall").textContent).toBe("null");
  });

  it("useLeaderboardContext throws when used outside a provider", () => {
    function Orphan() {
      useLeaderboardContext();
      return null;
    }
    expect(() => render(<Orphan />)).toThrow(
      /must be used within a LeaderboardProvider/,
    );
  });
});
