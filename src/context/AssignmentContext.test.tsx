import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
// The provider reads two live resources: the seat's play state (for its
// assignment id) and the game's pair list. Each is stubbed here; how they stay
// live is tested in use-live-game-data.test.tsx and use-pairs.dom.test.ts.
let scheduleResult: { data: unknown; isLoading: boolean } = {
  data: undefined,
  isLoading: false,
};
let pairsResult: { data: unknown; isLoading: boolean } = {
  data: undefined,
  isLoading: false,
};
const live = vi.hoisted(() => vi.fn());
const pairs = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/use-live-game-data", () => ({ useLiveGameData: live }));
vi.mock("@/hooks/use-pairs", () => ({ usePairs: pairs }));
vi.mock("@/lib/client/fetcher", () => ({ fetcher: vi.fn() }));
/** Set the play-state read's answer (keyed by seat). */
function setSchedule(data: unknown, isLoading = false) {
  scheduleResult = { data, isLoading };
}
/** Set the pair list's answer (game-wide participants). */
function setPairs(data: unknown, isLoading = false) {
  pairsResult = { data, isLoading };
}
import { AssignmentProvider, useAssignment } from "./AssignmentContext";
import { fetcher } from "@/lib/client/fetcher";
import type { Seat } from "@/model/participants";
function wrapper(children: ReactNode) {
  return (
    <AssignmentProvider gameId="g1" initialSeat={"A1NS" as Seat}>
      {children}
    </AssignmentProvider>
  );
}
function makePlayer(
  id: number,
  firstName: string,
  lastName: string,
  nationalId: string | null = null,
) {
  return { id, firstName, lastName, nationalId };
}

describe("AssignmentContext", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setSchedule(undefined);
    setPairs(undefined);
    live.mockImplementation(() => scheduleResult);
    pairs.mockImplementation(() => pairsResult);
  });

  it("throws when used outside a provider", () => {
    expect(() => renderHook(() => useAssignment())).toThrow(
      /must be used within AssignmentProvider/,
    );
  });

  it("resolves a PAIR assignment from the schedule assignmentId", () => {
    setSchedule({ assignmentId: "A5", side: "NS", rounds: [] });

    const { result } = renderHook(() => useAssignment(), {
      wrapper: ({ children }) => wrapper(children),
    });

    expect(result.current.assignment).toEqual({ type: "PAIR", id: "A5" });
    expect(result.current.isLoading).toBe(false);
  });

  it("resolves a null assignment when no movement has been selected (no data)", () => {
    const { result } = renderHook(() => useAssignment(), {
      wrapper: ({ children }) => wrapper(children),
    });

    expect(result.current.assignment).toBeNull();
  });

  it("reads the seat's play state, again when the game's setup changes, and does not retry a 404", () => {
    renderHook(() => useAssignment(), {
      wrapper: ({ children }) => wrapper(children),
    });
    expect(live).toHaveBeenCalledWith(
      "g1",
      "/api/games/g1/play-state/A1NS",
      fetcher,
      expect.objectContaining({ topics: ["game"] }),
    );
    const { config } = live.mock.calls[0][3] as {
      config: {
        shouldRetryOnError: (e: Error & { status?: number }) => boolean;
      };
    };
    expect(
      config.shouldRetryOnError(
        Object.assign(new Error("not found"), { status: 404 }),
      ),
    ).toBe(false);
    expect(
      config.shouldRetryOnError(
        Object.assign(new Error("server"), { status: 500 }),
      ),
    ).toBe(true);
  });

  it("reads the game's pair list", () => {
    renderHook(() => useAssignment(), {
      wrapper: ({ children }) => wrapper(children),
    });
    expect(pairs).toHaveBeenCalledWith("g1");
  });

  describe("seated pair", () => {
    it("resolves this seat's pair (players + side) from the participant list", () => {
      // The participants cache holds a bare Pair[] (the shape every consumer
      // of swrKeys.pairs shares), so the provider reads it directly.
      setPairs([
        {
          type: "PAIR",
          initialSeat: "A1NS",
          player1: makePlayer(1, "Ann", "Smith", "1001"),
          player2: makePlayer(2, "Ben", "Jones", null),
        },
        {
          type: "PAIR",
          initialSeat: "A1EW",
          player1: makePlayer(3, "Cy", "Doe"),
          player2: makePlayer(4, "Di", "Fox"),
        },
      ]);

      const { result } = renderHook(() => useAssignment(), {
        wrapper: ({ children }) => wrapper(children),
      });

      // Seat "A1NS" -> side NS, and its own two players.
      expect(result.current.pair).toEqual({
        side: "NS",
        players: [
          makePlayer(1, "Ann", "Smith", "1001"),
          makePlayer(2, "Ben", "Jones", null),
        ],
      });
    });

    it("is null while the pair list is loading", () => {
      const { result } = renderHook(() => useAssignment(), {
        wrapper: ({ children }) => wrapper(children),
      });

      expect(result.current.pair).toBeNull();
    });

    it("is null when this seat's own record has an unparseable seat", () => {
      // The seat matches a participant row, but its seat string cannot be
      // parsed for a direction, so the pair resolves to null via the catch.
      setPairs([
        {
          type: "PAIR",
          initialSeat: "!!!",
          player1: makePlayer(1, "Ann", "Smith"),
          player2: makePlayer(2, "Ben", "Jones"),
        },
      ]);

      const { result } = renderHook(() => useAssignment(), {
        wrapper: ({ children }) => (
          <AssignmentProvider gameId="g1" initialSeat={"!!!" as Seat}>
            {children}
          </AssignmentProvider>
        ),
      });

      expect(result.current.pair).toBeNull();
    });

    it("is null when this seat has no participant record", () => {
      setPairs([
        {
          type: "PAIR",
          initialSeat: "A2EW",
          player1: makePlayer(3, "Cy", "Doe"),
          player2: makePlayer(4, "Di", "Fox"),
        },
      ]);

      const { result } = renderHook(() => useAssignment(), {
        wrapper: ({ children }) => wrapper(children),
      });

      expect(result.current.pair).toBeNull();
    });
  });
});
