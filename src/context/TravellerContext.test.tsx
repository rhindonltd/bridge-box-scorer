import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import { SWRConfig } from "swr";
import type { ReactNode } from "react";
import { setPlayerToken } from "@/lib/client/player-token";
import { setDirectorToken } from "@/lib/client/director-token";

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

import { TravellerProvider, useTravellerContext } from "./TravellerContext";

function Probe() {
  const { instances, deal, isLoading } = useTravellerContext();
  return (
    <div>
      <span data-testid="loading">{String(isLoading)}</span>
      <span data-testid="lines">
        {instances
          .map((i) => (i as { currentResult: string }).currentResult)
          .join(",")}
      </span>
      <span data-testid="deal">{deal ? deal.N.join("") : "none"}</span>
    </div>
  );
}

const show = (boardNumber = 3) =>
  render(
    <TravellerProvider boardNumber={boardNumber}>
      <Probe />
    </TravellerProvider>,
    { wrapper },
  );

const traveller = (...results: string[]) =>
  ok({
    instances: results.map((currentResult) => ({ currentResult })),
    teamMatches: [],
  });

describe("TravellerProvider", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
    localStorage.clear();
    socket.reset();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("reads a pair's traveller and hands with its seat and token", async () => {
    setPlayerToken("g1", { startingPosition: "A1NS", token: "seat-secret" });
    const asked = serve({
      "/api/games/g1/boards/3/traveller?seat=A1NS": () => traveller("3NTN="),
      "/api/games/g1/boards/3/deal?seat=A1NS": () =>
        ok({ deal: { N: ["SA"], E: [], S: [], W: [] } }),
    });
    show();

    await waitFor(() =>
      expect(screen.getByTestId("loading").textContent).toBe("false"),
    );
    expect(screen.getByTestId("lines").textContent).toBe("3NTN=");
    expect(screen.getByTestId("deal").textContent).toBe("SA");
    for (const call of asked) {
      expect(call.headers["x-player-token"]).toBe("seat-secret");
    }
  });

  it("reads as the director, with no seat, when the device holds none", async () => {
    setDirectorToken("g1", "director-secret");
    const asked = serve({
      "/api/games/g1/boards/3/traveller": () => traveller("4SN="),
      "/api/games/g1/boards/3/deal": () => ok({ deal: null }),
    });
    show();

    await waitFor(() =>
      expect(screen.getByTestId("lines").textContent).toBe("4SN="),
    );
    expect(asked[0].headers["x-director-token"]).toBe("director-secret");
  });

  it("shows no hands, and keeps the lines, when the pair may not see them yet", async () => {
    setPlayerToken("g1", { startingPosition: "A1NS", token: "t" });
    serve({
      "/api/games/g1/boards/3/traveller?seat=A1NS": () => traveller("3NTN="),
      "/api/games/g1/boards/3/deal?seat=A1NS": () => [
        403,
        { success: false, error: "no" },
      ],
    });
    show();

    await waitFor(() =>
      expect(screen.getByTestId("loading").textContent).toBe("false"),
    );
    expect(screen.getByTestId("lines").textContent).toBe("3NTN=");
    expect(screen.getByTestId("deal").textContent).toBe("none");
  });

  it("stays loading until the hands have been answered too", async () => {
    let answerDeal!: () => void;
    const dealAnswered = new Promise<void>((r) => (answerDeal = r));
    vi.mocked(fetch).mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/deal")) await dealAnswered;
      const [status, body] = url.includes("/traveller")
        ? traveller("3NTN=")
        : ok({ deal: null });
      return { ok: true, status, json: async () => body } as Response;
    });
    show();

    await waitFor(() =>
      expect(screen.getByTestId("lines").textContent).toBe("3NTN="),
    );
    expect(screen.getByTestId("loading").textContent).toBe("true");

    act(() => answerDeal());
    await waitFor(() =>
      expect(screen.getByTestId("loading").textContent).toBe("false"),
    );
  });

  it("reads the lines and the hands again when the game's results change", async () => {
    let result = "3NTN=";
    let hands: string[] = [];
    serve({
      "/api/games/g1/boards/3/traveller": () => traveller(result),
      "/api/games/g1/boards/3/deal": () =>
        ok({ deal: hands.length ? { N: hands, E: [], S: [], W: [] } : null }),
    });
    show();
    await waitFor(() =>
      expect(screen.getByTestId("lines").textContent).toBe("3NTN="),
    );

    result = "4SN+1";
    hands = ["SK"];
    resultsChanged();

    await waitFor(() =>
      expect(screen.getByTestId("lines").textContent).toBe("4SN+1"),
    );
    await waitFor(() =>
      expect(screen.getByTestId("deal").textContent).toBe("SK"),
    );
  });

  it("reads the new board when the board changes, and shows nothing of the old one", async () => {
    serve({
      "/api/games/g1/boards/3/traveller": () => traveller("3NTN="),
      "/api/games/g1/boards/3/deal": () => ok({ deal: null }),
      "/api/games/g1/boards/4/traveller": () => traveller("2SE="),
      "/api/games/g1/boards/4/deal": () => ok({ deal: null }),
    });
    const { rerender } = show(3);
    await waitFor(() =>
      expect(screen.getByTestId("lines").textContent).toBe("3NTN="),
    );

    rerender(
      <TravellerProvider boardNumber={4}>
        <Probe />
      </TravellerProvider>,
    );
    expect(screen.getByTestId("lines").textContent).not.toBe("3NTN=");

    await waitFor(() =>
      expect(screen.getByTestId("lines").textContent).toBe("2SE="),
    );
  });

  it("stops loading with no lines when the server cannot give them", async () => {
    serve({
      "/api/games/g1/boards/3/traveller": () => [
        500,
        { success: false, error: "x" },
      ],
      "/api/games/g1/boards/3/deal": () => ok({ deal: null }),
    });
    show();
    await waitFor(() =>
      expect(screen.getByTestId("loading").textContent).toBe("false"),
    );
    expect(screen.getByTestId("lines").textContent).toBe("");
  });

  it("useTravellerContext throws when used outside a provider", () => {
    function Orphan() {
      useTravellerContext();
      return null;
    }
    expect(() => render(<Orphan />)).toThrow(
      /must be used within a TravellerProvider/,
    );
  });
});
