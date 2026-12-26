import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from "@testing-library/react";

const mockUpdateEventDetails = vi.fn().mockResolvedValue(undefined);
vi.mock("@/lib/client/game", () => ({
  updateEventDetails: (...a: unknown[]) => mockUpdateEventDetails(...a),
}));

const mockMutateGame = vi.fn();
let mockGame: Record<string, unknown>;
// The sections' movements, as the Movement step chose them.
let mockSections: { section: string; selectedMovement: unknown }[] = [];
vi.mock("@/hooks/use-sections", () => ({
  useSections: () => ({ sections: mockSections }),
}));
vi.mock("@/context/GameContext", () => ({
  useRequiredGame: () => ({ game: mockGame, mutateGame: mockMutateGame }),
}));

// The BridgeWebs events for the chosen date are read via SWR. Default to "not
// configured"; individual tests override the returned data.
const mockUseSWR = vi.fn();
vi.mock("swr", () => ({
  default: (key: string | null) => mockUseSWR(key),
}));

import { EditEventDetailsPage } from "./EditEventDetailsPage";

function dateOffset(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function baseGame(overrides: Record<string, unknown> = {}) {
  return {
    gameId: "g1",
    eventName: "Monday Pairs",
    eventDate: dateOffset(0),
    bridgewebsEventId: null,
    director: "Jane",
    gameType: "PAIRS",
    eventFormat: "STANDARD",
    scoringType: "MP",
    tournamentLevel: "NORMAL_CLUB",
    leadCardRequired: true,
    handEntryEnabled: false,
    selectedMovement: null,
    ...overrides,
  };
}

const twoEvents = {
  data: {
    configured: true,
    events: [
      { id: "1", title: "Monday Duplicate" },
      { id: "2", title: "Afternoon Teams" },
    ],
  },
};

describe("EditEventDetailsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGame = baseGame();
    mockSections = [];
    mockUseSWR.mockReturnValue({ data: { configured: false, events: [] } });
    vi.spyOn(window, "confirm").mockReturnValue(true);
  });

  it("prefills from the created game", () => {
    render(<EditEventDetailsPage onDone={vi.fn()} />);
    expect(screen.getByLabelText("Event Date")).toHaveValue(dateOffset(0));
    expect(screen.getByLabelText("Event Name")).toHaveValue("Monday Pairs");
    expect(screen.getByLabelText("Director Name")).toHaveValue("Jane");
    expect(screen.getByLabelText("Event Type")).toHaveValue("PAIRS");
    expect(screen.getByLabelText("Scoring")).toHaveValue("MP");
  });

  it("saves edited details, optimistically updates, and calls onDone", async () => {
    const onDone = vi.fn();
    render(<EditEventDetailsPage onDone={onDone} />);
    fireEvent.change(screen.getByLabelText("Event Name"), {
      target: { value: "Tuesday Pairs" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(mockUpdateEventDetails).toHaveBeenCalledWith(
        "g1",
        expect.objectContaining({ eventName: "Tuesday Pairs" }),
      ),
    );
    expect(mockMutateGame).toHaveBeenCalledWith(
      expect.objectContaining({ eventName: "Tuesday Pairs" }),
      false,
    );
    await waitFor(() => expect(onDone).toHaveBeenCalled());
  });

  describe("validation, the same as when creating a game", () => {
    it("highlights a blank event name and saves nothing", () => {
      render(<EditEventDetailsPage onDone={vi.fn()} />);
      fireEvent.change(screen.getByLabelText("Event Name"), {
        target: { value: "  " },
      });
      // Save stays available; the problem is shown on the field.
      expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
      expect(screen.getByLabelText("Event Name")).not.toHaveAttribute(
        "aria-invalid",
      );

      fireEvent.click(screen.getByRole("button", { name: "Save" }));

      expect(screen.getByLabelText("Event Name")).toHaveAttribute(
        "aria-invalid",
        "true",
      );
      expect(mockUpdateEventDetails).not.toHaveBeenCalled();
    });

    it("requires a director, highlighting it and saving nothing", () => {
      mockGame = baseGame({ director: null });
      render(<EditEventDetailsPage onDone={vi.fn()} />);
      expect(screen.getByLabelText("Director Name")).toHaveValue("");

      fireEvent.click(screen.getByRole("button", { name: "Save" }));

      expect(screen.getByLabelText("Director Name")).toHaveAttribute(
        "aria-invalid",
        "true",
      );
      expect(mockUpdateEventDetails).not.toHaveBeenCalled();
    });

    it("highlights a date before today and saves nothing", () => {
      render(<EditEventDetailsPage onDone={vi.fn()} />);
      fireEvent.change(screen.getByLabelText("Event Date"), {
        target: { value: dateOffset(-1) },
      });

      fireEvent.click(screen.getByRole("button", { name: "Save" }));

      expect(screen.getByLabelText("Event Date")).toHaveAttribute(
        "aria-invalid",
        "true",
      );
      expect(mockUpdateEventDetails).not.toHaveBeenCalled();
    });

    it("does not ask to confirm when the details are incomplete", () => {
      mockGame = baseGame({ selectedMovement: '{"source":"MITCHELL"}' });
      const confirmSpy = vi.spyOn(window, "confirm");
      render(<EditEventDetailsPage onDone={vi.fn()} />);
      fireEvent.change(screen.getByLabelText("Event Type"), {
        target: { value: "TEAMS" },
      });
      fireEvent.change(screen.getByLabelText("Director Name"), {
        target: { value: "" },
      });

      fireEvent.click(screen.getByRole("button", { name: "Save" }));

      expect(confirmSpy).not.toHaveBeenCalled();
      expect(mockUpdateEventDetails).not.toHaveBeenCalled();
    });

    it("asks a game dated before today to be given a new date", () => {
      mockGame = baseGame({ eventDate: dateOffset(-3) });
      render(<EditEventDetailsPage onDone={vi.fn()} />);
      expect(screen.getByLabelText("Event Date")).toHaveValue(dateOffset(-3));

      fireEvent.click(screen.getByRole("button", { name: "Save" }));

      expect(screen.getByLabelText("Event Date")).toHaveAttribute(
        "aria-invalid",
        "true",
      );
      expect(mockUpdateEventDetails).not.toHaveBeenCalled();
    });
  });

  describe("event date", () => {
    it("offers no day before today", () => {
      render(<EditEventDetailsPage onDone={vi.fn()} />);
      expect(screen.getByLabelText("Event Date")).toHaveAttribute(
        "min",
        dateOffset(0),
      );
    });

    it("saves a new date and updates the cached game", async () => {
      render(<EditEventDetailsPage onDone={vi.fn()} />);
      fireEvent.change(screen.getByLabelText("Event Date"), {
        target: { value: dateOffset(7) },
      });
      fireEvent.click(screen.getByRole("button", { name: "Save" }));

      await waitFor(() =>
        expect(mockUpdateEventDetails).toHaveBeenCalledWith(
          "g1",
          expect.objectContaining({ eventDate: dateOffset(7) }),
        ),
      );
      expect(mockMutateGame).toHaveBeenCalledWith(
        expect.objectContaining({ eventDate: dateOffset(7) }),
        false,
      );
    });

    it("reads the day of a game stored with a full timestamp", () => {
      mockGame = baseGame({ eventDate: `${dateOffset(2)}T09:30:00.000Z` });
      render(<EditEventDetailsPage onDone={vi.fn()} />);
      expect(screen.getByLabelText("Event Date")).toHaveValue(dateOffset(2));
    });

    it("fetches the BridgeWebs events for the chosen date", () => {
      render(<EditEventDetailsPage onDone={vi.fn()} />);
      expect(mockUseSWR).toHaveBeenLastCalledWith(
        `/api/games/bridgewebs/events?date=${dateOffset(0)}`,
      );

      fireEvent.change(screen.getByLabelText("Event Date"), {
        target: { value: dateOffset(1) },
      });

      expect(mockUseSWR).toHaveBeenLastCalledWith(
        `/api/games/bridgewebs/events?date=${dateOffset(1)}`,
      );
    });
  });

  describe("BridgeWebs event", () => {
    it("shows the game's current BridgeWebs event in the picker", () => {
      mockGame = baseGame({ bridgewebsEventId: "2" });
      mockUseSWR.mockReturnValue(twoEvents);
      render(<EditEventDetailsPage onDone={vi.fn()} />);

      const picker = screen.getByLabelText("Event Name");
      expect(picker.tagName).toBe("SELECT");
      expect(picker).toHaveValue("2");
    });

    it("keeps the game's BridgeWebs event when it is saved unchanged", async () => {
      mockGame = baseGame({ bridgewebsEventId: "2" });
      mockUseSWR.mockReturnValue(twoEvents);
      render(<EditEventDetailsPage onDone={vi.fn()} />);

      fireEvent.click(screen.getByRole("button", { name: "Save" }));

      await waitFor(() =>
        expect(mockUpdateEventDetails).toHaveBeenCalledWith(
          "g1",
          expect.objectContaining({ bridgewebsEventId: "2" }),
        ),
      );
    });

    it("saves a different BridgeWebs event, copying its title into the name", async () => {
      mockGame = baseGame({ bridgewebsEventId: "2" });
      mockUseSWR.mockReturnValue(twoEvents);
      render(<EditEventDetailsPage onDone={vi.fn()} />);

      fireEvent.change(screen.getByLabelText("Event Name"), {
        target: { value: "1" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Save" }));

      await waitFor(() =>
        expect(mockUpdateEventDetails).toHaveBeenCalledWith(
          "g1",
          expect.objectContaining({
            eventName: "Monday Duplicate",
            bridgewebsEventId: "1",
          }),
        ),
      );
      expect(mockMutateGame).toHaveBeenCalledWith(
        expect.objectContaining({ bridgewebsEventId: "1" }),
        false,
      );
    });

    it("can switch a typed name over to a BridgeWebs event", async () => {
      mockUseSWR.mockReturnValue(twoEvents);
      render(<EditEventDetailsPage onDone={vi.fn()} />);
      expect(screen.getByLabelText("Event Name").tagName).toBe("INPUT");

      fireEvent.click(
        within(
          screen.getByRole("group", { name: "Use BridgeWebs Event" }),
        ).getByRole("button", { name: "Yes" }),
      );
      fireEvent.change(screen.getByLabelText("Event Name"), {
        target: { value: "2" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Save" }));

      await waitFor(() =>
        expect(mockUpdateEventDetails).toHaveBeenCalledWith(
          "g1",
          expect.objectContaining({
            eventName: "Afternoon Teams",
            bridgewebsEventId: "2",
          }),
        ),
      );
    });

    it("drops the BridgeWebs event when switched back to a typed name", async () => {
      mockGame = baseGame({ bridgewebsEventId: "2" });
      mockUseSWR.mockReturnValue(twoEvents);
      render(<EditEventDetailsPage onDone={vi.fn()} />);

      fireEvent.click(
        within(
          screen.getByRole("group", { name: "Use BridgeWebs Event" }),
        ).getByRole("button", { name: "No" }),
      );
      fireEvent.change(screen.getByLabelText("Event Name"), {
        target: { value: "Club Night" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Save" }));

      await waitFor(() =>
        expect(mockUpdateEventDetails).toHaveBeenCalledWith(
          "g1",
          expect.objectContaining({
            eventName: "Club Night",
            bridgewebsEventId: null,
          }),
        ),
      );
    });

    it("drops the BridgeWebs event and its name when the date changes", async () => {
      mockGame = baseGame({
        eventName: "Afternoon Teams",
        bridgewebsEventId: "2",
      });
      mockUseSWR.mockReturnValue(twoEvents);
      render(<EditEventDetailsPage onDone={vi.fn()} />);

      fireEvent.change(screen.getByLabelText("Event Date"), {
        target: { value: dateOffset(1) },
      });

      // Back to no choice, so saving flags the missing event name.
      expect(screen.getByLabelText("Event Name")).toHaveValue("");
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
      expect(mockUpdateEventDetails).not.toHaveBeenCalled();

      // Pick one of the new day's events.
      fireEvent.change(screen.getByLabelText("Event Name"), {
        target: { value: "1" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Save" }));

      await waitFor(() =>
        expect(mockUpdateEventDetails).toHaveBeenCalledWith(
          "g1",
          expect.objectContaining({
            eventDate: dateOffset(1),
            eventName: "Monday Duplicate",
            bridgewebsEventId: "1",
          }),
        ),
      );
    });

    it("keeps a typed name when the date changes", async () => {
      render(<EditEventDetailsPage onDone={vi.fn()} />);

      fireEvent.change(screen.getByLabelText("Event Date"), {
        target: { value: dateOffset(1) },
      });
      fireEvent.click(screen.getByRole("button", { name: "Save" }));

      await waitFor(() =>
        expect(mockUpdateEventDetails).toHaveBeenCalledWith(
          "g1",
          expect.objectContaining({
            eventDate: dateOffset(1),
            eventName: "Monday Pairs",
            bridgewebsEventId: null,
          }),
        ),
      );
    });

    it("keeps the game's BridgeWebs event when the events cannot be loaded", async () => {
      // Offline at the venue: no picker, but editing the name must not drop the
      // event the game is mapped to.
      mockGame = baseGame({ bridgewebsEventId: "2" });
      mockUseSWR.mockReturnValue({ data: undefined });
      render(<EditEventDetailsPage onDone={vi.fn()} />);
      expect(screen.getByLabelText("Event Name").tagName).toBe("INPUT");

      fireEvent.change(screen.getByLabelText("Event Name"), {
        target: { value: "Renamed" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Save" }));

      await waitFor(() =>
        expect(mockUpdateEventDetails).toHaveBeenCalledWith(
          "g1",
          expect.objectContaining({
            eventName: "Renamed",
            bridgewebsEventId: "2",
          }),
        ),
      );
    });

    it("saves no event when the game's event is no longer in the day's list", async () => {
      mockGame = baseGame({ bridgewebsEventId: "gone" });
      mockUseSWR.mockReturnValue(twoEvents);
      render(<EditEventDetailsPage onDone={vi.fn()} />);
      // Shown as no choice, rather than keeping an event the director can't see.
      expect(screen.getByLabelText("Event Name")).toHaveValue("");

      fireEvent.click(screen.getByRole("button", { name: "Save" }));

      await waitFor(() =>
        expect(mockUpdateEventDetails).toHaveBeenCalledWith(
          "g1",
          expect.objectContaining({
            eventName: "Monday Pairs",
            bridgewebsEventId: null,
          }),
        ),
      );
    });
  });

  it("confirms before a structural change that would clear a selected movement", async () => {
    mockGame = baseGame({ selectedMovement: '{"source":"MITCHELL"}' });
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<EditEventDetailsPage onDone={vi.fn()} />);
    // Switch Pairs -> Teams: a structural change with a movement selected.
    fireEvent.change(screen.getByLabelText("Event Type"), {
      target: { value: "TEAMS" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(confirmSpy).toHaveBeenCalled();
    await waitFor(() =>
      expect(mockUpdateEventDetails).toHaveBeenCalledWith(
        "g1",
        expect.objectContaining({ gameType: "TEAMS" }),
      ),
    );
    // The optimistic update clears the now-invalid movement.
    expect(mockMutateGame).toHaveBeenCalledWith(
      expect.objectContaining({ selectedMovement: null }),
      false,
    );
  });

  it("warns on the form that a structural change clears the movement", () => {
    mockGame = baseGame({ selectedMovement: '{"source":"MITCHELL"}' });
    render(<EditEventDetailsPage onDone={vi.fn()} />);
    expect(screen.queryByText(/will clear the movement/)).toBeNull();

    fireEvent.change(screen.getByLabelText("Event Type"), {
      target: { value: "TEAMS" },
    });

    expect(screen.getByText(/will clear the movement/)).toBeInTheDocument();
  });

  it("confirms before a structural change when a section has a movement", () => {
    // The Movement step chooses a movement per section, not on the game.
    mockSections = [
      { section: "A", selectedMovement: null },
      { section: "B", selectedMovement: { source: "MITCHELL" } },
    ];
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<EditEventDetailsPage onDone={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Event Type"), {
      target: { value: "TEAMS" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(confirmSpy).toHaveBeenCalled();
    expect(mockUpdateEventDetails).not.toHaveBeenCalled();
  });

  it("aborts the save when the clear-movement confirm is declined", () => {
    mockGame = baseGame({ selectedMovement: '{"source":"MITCHELL"}' });
    vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<EditEventDetailsPage onDone={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Event Type"), {
      target: { value: "TEAMS" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(mockUpdateEventDetails).not.toHaveBeenCalled();
  });

  it("does not confirm when a structural change has no movement to clear", async () => {
    // selectedMovement is null (default) -> no confirm needed.
    const confirmSpy = vi.spyOn(window, "confirm");
    render(<EditEventDetailsPage onDone={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Event Type"), {
      target: { value: "TEAMS" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(confirmSpy).not.toHaveBeenCalled();
    await waitFor(() => expect(mockUpdateEventDetails).toHaveBeenCalled());
  });

  it("shows fixed IMP scoring for Swiss Teams", () => {
    mockGame = baseGame({
      gameType: "TEAMS",
      eventFormat: "SWISS",
      scoringType: "IMP_VP",
    });
    render(<EditEventDetailsPage onDone={vi.fn()} />);
    expect(screen.getByText("IMP (Victory Points)")).toBeInTheDocument();
    expect(screen.queryByLabelText("Scoring")).not.toBeInTheDocument();
  });

  it("ignores a second submit while a save is in flight", async () => {
    let resolve!: () => void;
    mockUpdateEventDetails.mockReturnValueOnce(
      new Promise<void>((r) => (resolve = r)),
    );
    render(<EditEventDetailsPage onDone={vi.fn()} />);
    const form = document.getElementById("edit-event-details-form")!;
    fireEvent.submit(form);
    await screen.findByRole("button", { name: "Saving..." });
    fireEvent.submit(form);
    expect(mockUpdateEventDetails).toHaveBeenCalledTimes(1);
    resolve();
    await waitFor(() => expect(mockMutateGame).toHaveBeenCalled());
  });

  it("shows an error and re-enables Save when saving fails", async () => {
    mockUpdateEventDetails.mockRejectedValueOnce(new Error("nope"));
    const onDone = vi.fn();
    render(<EditEventDetailsPage onDone={onDone} />);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not save the event details",
    );
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
    expect(onDone).not.toHaveBeenCalled();
  });
});
