import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, act, waitFor } from "@testing-library/react";

const mockOn = vi.fn();
const mockOff = vi.fn();
const mockEmitWithAck = vi.fn();
const mockEmitEvent = vi.fn();

vi.mock("@/lib/client/socket", () => ({
  getSocket: () => ({ on: mockOn, off: mockOff }),
  emitWithAck: (...args: unknown[]) => mockEmitWithAck(...args),
  emitEvent: (...args: unknown[]) => mockEmitEvent(...args),
}));

vi.mock("@/context/GameContext", () => ({
  useRequiredGame: () => ({ game: { gameId: "g1", gameType: "PAIRS" } }),
}));

const mockDeal = vi.hoisted(() => ({
  deal: null as unknown,
  loading: false,
  revalidate: vi.fn(),
}));
vi.mock("@/hooks/use-board-deal", () => ({
  useBoardDeal: () => ({
    deal: mockDeal.deal,
    loading: mockDeal.loading,
    withheld: false,
    revalidate: mockDeal.revalidate,
  }),
}));

import { TravellerProvider, useTravellerContext } from "./TravellerContext";
import { SocketEvents } from "@/socket/socket-events";

function Probe() {
  const { instances, deal, isLoading } = useTravellerContext();
  return (
    <div>
      <span data-testid="loading">{String(isLoading)}</span>
      <span data-testid="count">{instances.length}</span>
      <span data-testid="deal">{deal ? "hands" : "none"}</span>
    </div>
  );
}

describe("TravellerProvider", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDeal.deal = null;
    mockDeal.loading = false;
    mockEmitWithAck.mockResolvedValue(null);
  });

  it("requests the board's traveller on mount with the board number", async () => {
    render(
      <TravellerProvider boardNumber={3}>
        <Probe />
      </TravellerProvider>,
    );

    await waitFor(() =>
      expect(mockEmitWithAck).toHaveBeenCalledWith(
        SocketEvents.REQUEST_STATE_TRAVELLER,
        { gameId: "g1", boardNumber: 3 },
      ),
    );
  });

  it("seeds instances from the ack", async () => {
    mockEmitWithAck.mockResolvedValue({
      instances: [{ boardNumber: 3 }, { boardNumber: 3 }],
    });

    render(
      <TravellerProvider boardNumber={3}>
        <Probe />
      </TravellerProvider>,
    );

    await waitFor(() =>
      expect(screen.getByTestId("count").textContent).toBe("2"),
    );
  });

  it("applies pushed traveller:sync snapshots", async () => {
    render(
      <TravellerProvider boardNumber={3}>
        <Probe />
      </TravellerProvider>,
    );

    const syncCall = mockOn.mock.calls.find(
      (c) => c[0] === SocketEvents.TRAVELLER_SYNC,
    );
    act(() => syncCall![1]({ instances: [{ boardNumber: 3 }] }));

    await waitFor(() =>
      expect(screen.getByTestId("count").textContent).toBe("1"),
    );
  });

  it("takes the hands from their own request, not from the snapshot", async () => {
    mockDeal.deal = { N: [], E: [], S: [], W: [] };
    // A snapshot carries no hands; even one that (wrongly) did is ignored.
    mockEmitWithAck.mockResolvedValue({
      instances: [{ boardNumber: 3 }],
      deal: { N: ["SA"], E: [], S: [], W: [] },
    });
    render(
      <TravellerProvider boardNumber={3}>
        <Probe />
      </TravellerProvider>,
    );
    await waitFor(() =>
      expect(screen.getByTestId("loading").textContent).toBe("false"),
    );
    expect(screen.getByTestId("deal").textContent).toBe("hands");
  });

  it("shows no hands while the snapshot for the board has not arrived", () => {
    mockDeal.deal = { N: [], E: [], S: [], W: [] };
    mockEmitWithAck.mockReturnValue(new Promise(() => {}));
    render(
      <TravellerProvider boardNumber={3}>
        <Probe />
      </TravellerProvider>,
    );
    expect(screen.getByTestId("deal").textContent).toBe("none");
  });

  it("stays loading until the hands have been answered, even once the snapshot is in", async () => {
    mockDeal.loading = true;
    mockEmitWithAck.mockResolvedValue({ instances: [{ boardNumber: 3 }] });
    const { rerender } = render(
      <TravellerProvider boardNumber={3}>
        <Probe />
      </TravellerProvider>,
    );
    await waitFor(() =>
      expect(screen.getByTestId("count").textContent).toBe("1"),
    );
    expect(screen.getByTestId("loading").textContent).toBe("true");

    mockDeal.loading = false;
    rerender(
      <TravellerProvider boardNumber={3}>
        <Probe />
      </TravellerProvider>,
    );
    expect(screen.getByTestId("loading").textContent).toBe("false");
  });

  it("asks for the hands again whenever a snapshot arrives", async () => {
    mockEmitWithAck.mockResolvedValue({ instances: [{ boardNumber: 3 }] });
    render(
      <TravellerProvider boardNumber={3}>
        <Probe />
      </TravellerProvider>,
    );
    await waitFor(() => expect(mockDeal.revalidate).toHaveBeenCalledTimes(1));

    const syncCall = mockOn.mock.calls.find(
      (c) => c[0] === SocketEvents.TRAVELLER_SYNC,
    );
    act(() => syncCall![1]({ instances: [{ boardNumber: 3 }] }));

    await waitFor(() => expect(mockDeal.revalidate).toHaveBeenCalledTimes(2));
  });

  it("leaves the old board room and requests the new one on board switch", async () => {
    const { rerender } = render(
      <TravellerProvider boardNumber={3}>
        <Probe />
      </TravellerProvider>,
    );

    await waitFor(() =>
      expect(mockEmitWithAck).toHaveBeenCalledWith(
        SocketEvents.REQUEST_STATE_TRAVELLER,
        { gameId: "g1", boardNumber: 3 },
      ),
    );

    rerender(
      <TravellerProvider boardNumber={4}>
        <Probe />
      </TravellerProvider>,
    );

    // Left board 3, requested board 4.
    expect(mockEmitEvent).toHaveBeenCalledWith(SocketEvents.LEAVE_TRAVELLER, {
      gameId: "g1",
      boardNumber: 3,
    });
    await waitFor(() =>
      expect(mockEmitWithAck).toHaveBeenCalledWith(
        SocketEvents.REQUEST_STATE_TRAVELLER,
        { gameId: "g1", boardNumber: 4 },
      ),
    );
  });

  it("emits leave on unmount", () => {
    const { unmount } = render(
      <TravellerProvider boardNumber={3}>
        <Probe />
      </TravellerProvider>,
    );

    unmount();

    expect(mockEmitEvent).toHaveBeenCalledWith(SocketEvents.LEAVE_TRAVELLER, {
      gameId: "g1",
      boardNumber: 3,
    });
  });

  it("re-requests the snapshot on reconnect", async () => {
    render(
      <TravellerProvider boardNumber={3}>
        <Probe />
      </TravellerProvider>,
    );

    await waitFor(() => expect(mockEmitWithAck).toHaveBeenCalledTimes(1));

    const reconnectCall = mockOn.mock.calls.find(
      (c) => c[0] === SocketEvents.CONNECT,
    );
    act(() => reconnectCall![1]());

    await waitFor(() => expect(mockEmitWithAck).toHaveBeenCalledTimes(2));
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
