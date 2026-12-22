import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from "@testing-library/react";

// ---- mocks ----

const mockCreateGame = vi.fn();
vi.mock("@/lib/client/game", () => ({
  createGame: (...args: unknown[]) => mockCreateGame(...args),
}));

const mockReplace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mockReplace }),
}));

// The header's back arrow: record where it falls back to.
const mockOnBack = vi.fn();
const mockBackFallback = vi.fn();
vi.mock("@/hooks/use-back-navigation", () => ({
  useBackNavigation: (fallback: string) => {
    mockBackFallback(fallback);
    return { onBack: mockOnBack };
  },
}));

// The BridgeWebs event picker reads its data via SWR. Default to "not
// configured" so the base tests see the page exactly as before; individual
// tests override the returned data.
const mockUseSWR = vi.fn();
vi.mock("swr", () => ({
  default: (key: string) => mockUseSWR(key),
}));

import { CreateGamePage } from "./CreateGamePage";

function todayDateOnly(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

// Every field is on one page. Creating needs both an event name and a
// director, so most tests fill whichever is still blank first (the BridgeWebs
// picker tests supply the event name themselves).
function fillDetails() {
  const eventName = screen.getByLabelText("Event Name") as HTMLInputElement;
  if (eventName.value.trim() === "") {
    fireEvent.change(eventName, { target: { value: "Test Event" } });
  }
  const director = screen.getByLabelText("Director Name") as HTMLInputElement;
  if (director.value.trim() === "") {
    fireEvent.change(director, { target: { value: "Test Director" } });
  }
}

describe("CreateGamePage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCreateGame.mockResolvedValue({ gameId: "new-game" });
    // Default: BridgeWebs not configured -> no picker.
    mockUseSWR.mockReturnValue({
      data: { configured: false, events: [] },
    });
  });

  it("shows every field on one page, with Create Game and no Next", () => {
    render(<CreateGamePage />);

    expect(screen.getByLabelText("Event Date")).toBeInTheDocument();
    expect(screen.getByLabelText("Event Name")).toBeInTheDocument();
    expect(screen.getByLabelText("Director Name")).toBeInTheDocument();
    expect(screen.getByLabelText("Event Type")).toBeInTheDocument();
    expect(screen.getByLabelText("Scoring")).toBeInTheDocument();
    expect(
      screen.getByRole("group", { name: "Record Opening Lead" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("group", { name: "Allow Hand Entry" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Create Game" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Next" })).toBeNull();
  });

  it("highlights the empty field(s) and creates nothing when details are missing", () => {
    render(<CreateGamePage />);

    const eventName = screen.getByLabelText("Event Name");
    const director = screen.getByLabelText("Director Name");

    // Nothing highlighted until the director tries to create the game.
    expect(eventName).not.toHaveAttribute("aria-invalid");
    expect(director).not.toHaveAttribute("aria-invalid");

    fireEvent.click(screen.getByRole("button", { name: "Create Game" }));
    expect(eventName).toHaveAttribute("aria-invalid", "true");
    expect(director).toHaveAttribute("aria-invalid", "true");
    expect(mockCreateGame).not.toHaveBeenCalled();

    // Filling the event name clears its flag; the director is still flagged.
    fireEvent.change(eventName, { target: { value: "Tuesday Pairs" } });
    expect(eventName).not.toHaveAttribute("aria-invalid");
    expect(director).toHaveAttribute("aria-invalid", "true");
  });

  it("does not highlight fields before Create Game is tapped", () => {
    render(<CreateGamePage />);

    expect(
      screen.queryByText("Enter an event name and director to continue."),
    ).not.toBeInTheDocument();
    expect(screen.getByLabelText("Event Name")).not.toHaveAttribute(
      "aria-invalid",
    );
    expect(screen.getByLabelText("Director Name")).not.toHaveAttribute(
      "aria-invalid",
    );
  });

  it("does not create when the fields hold only whitespace", () => {
    render(<CreateGamePage />);

    fireEvent.change(screen.getByLabelText("Event Name"), {
      target: { value: "   " },
    });
    fireEvent.change(screen.getByLabelText("Director Name"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create Game" }));

    expect(mockCreateGame).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Event Name")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
  });

  it("does not create on Enter while the details are incomplete", () => {
    render(<CreateGamePage />);

    fireEvent.change(screen.getByLabelText("Event Name"), {
      target: { value: "Tuesday Pairs" },
    });
    // Director still blank: submitting the form (e.g. Enter) must not create.
    fireEvent.submit(screen.getByLabelText("Event Name").closest("form")!);

    expect(mockCreateGame).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Director Name")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
  });

  it("carries the entered event and director name into the create payload", async () => {
    render(<CreateGamePage />);

    fireEvent.change(screen.getByLabelText("Event Name"), {
      target: { value: "Tuesday Pairs" },
    });
    fireEvent.change(screen.getByLabelText("Director Name"), {
      target: { value: "Jane" },
    });
    fillDetails();
    fireEvent.click(screen.getByRole("button", { name: "Create Game" }));

    await waitFor(() => expect(mockCreateGame).toHaveBeenCalledTimes(1));
    expect(mockCreateGame).toHaveBeenCalledWith(
      expect.objectContaining({ eventName: "Tuesday Pairs", director: "Jane" }),
    );
  });

  it("does not render a tables field", () => {
    render(<CreateGamePage />);
    fillDetails();
    expect(screen.queryByText("Initial Tables")).not.toBeInTheDocument();
  });

  describe("Event Date", () => {
    function laterDate(days: number): string {
      const d = new Date();
      d.setDate(d.getDate() + days);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    }

    function setDate(value: string) {
      fireEvent.change(screen.getByLabelText("Event Date"), {
        target: { value },
      });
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

    it("defaults to today and offers no earlier day", () => {
      render(<CreateGamePage />);
      const date = screen.getByLabelText("Event Date");
      expect(date).toHaveValue(todayDateOnly());
      expect(date).toHaveAttribute("min", todayDateOnly());
    });

    it("submits a later date the director picks", async () => {
      render(<CreateGamePage />);
      setDate(laterDate(7));
      fillDetails();
      fireEvent.click(screen.getByRole("button", { name: "Create Game" }));

      await waitFor(() => expect(mockCreateGame).toHaveBeenCalledTimes(1));
      expect(mockCreateGame).toHaveBeenCalledWith(
        expect.objectContaining({ eventDate: laterDate(7) }),
      );
    });

    it("fetches the BridgeWebs events for the chosen date", () => {
      render(<CreateGamePage />);
      expect(mockUseSWR).toHaveBeenLastCalledWith(
        `/api/games/bridgewebs/events?date=${todayDateOnly()}`,
      );

      setDate(laterDate(1));

      expect(mockUseSWR).toHaveBeenLastCalledWith(
        `/api/games/bridgewebs/events?date=${laterDate(1)}`,
      );
    });

    it("drops a chosen BridgeWebs event and its name when the date changes", async () => {
      mockUseSWR.mockReturnValue(twoEvents);
      render(<CreateGamePage />);
      fireEvent.click(
        within(
          screen.getByRole("group", { name: "Use BridgeWebs Event" }),
        ).getByRole("button", { name: "Yes" }),
      );
      fireEvent.change(screen.getByLabelText("Event Name"), {
        target: { value: "2" },
      });

      setDate(laterDate(1));

      // Still the dropdown (the new day has events too), back to no choice.
      expect(screen.getByLabelText("Event Name")).toHaveValue("");

      // Creating now flags the missing event name instead of reusing the old
      // day's event.
      fireEvent.click(screen.getByRole("button", { name: "Create Game" }));
      expect(mockCreateGame).not.toHaveBeenCalled();

      fireEvent.change(screen.getByLabelText("Event Name"), {
        target: { value: "1" },
      });
      fillDetails();
      fireEvent.click(screen.getByRole("button", { name: "Create Game" }));

      await waitFor(() => expect(mockCreateGame).toHaveBeenCalledTimes(1));
      expect(mockCreateGame).toHaveBeenCalledWith(
        expect.objectContaining({
          eventDate: laterDate(1),
          eventName: "Monday Duplicate",
          bridgewebsEventId: "1",
        }),
      );
    });

    it("keeps a typed event name when the date changes", () => {
      render(<CreateGamePage />);
      fireEvent.change(screen.getByLabelText("Event Name"), {
        target: { value: "Club Night" },
      });

      setDate(laterDate(1));

      expect(screen.getByLabelText("Event Name")).toHaveValue("Club Night");
    });

    it("highlights a cleared date, fetches nothing for it and creates nothing", () => {
      render(<CreateGamePage />);
      fillDetails();

      setDate("");

      expect(mockUseSWR).toHaveBeenLastCalledWith(null);
      fireEvent.click(screen.getByRole("button", { name: "Create Game" }));
      expect(screen.getByLabelText("Event Date")).toHaveAttribute(
        "aria-invalid",
        "true",
      );
      expect(mockCreateGame).not.toHaveBeenCalled();
    });

    it("does not create a game dated before today", () => {
      render(<CreateGamePage />);
      fillDetails();

      setDate(laterDate(-1));
      fireEvent.click(screen.getByRole("button", { name: "Create Game" }));

      expect(screen.getByLabelText("Event Date")).toHaveAttribute(
        "aria-invalid",
        "true",
      );
      expect(mockCreateGame).not.toHaveBeenCalled();
    });
  });

  it("submits with tables defaulted to 5 and today's date", async () => {
    render(<CreateGamePage />);
    fillDetails();

    fireEvent.click(screen.getByRole("button", { name: "Create Game" }));

    await waitFor(() => expect(mockCreateGame).toHaveBeenCalledTimes(1));
    expect(mockCreateGame).toHaveBeenCalledWith(
      expect.objectContaining({
        tables: 5,
        eventDate: todayDateOnly(),
      }),
    );
  });

  it("navigates to the game create page after creating", async () => {
    render(<CreateGamePage />);
    fillDetails();
    fireEvent.click(screen.getByRole("button", { name: "Create Game" }));

    await waitFor(() =>
      expect(mockReplace).toHaveBeenCalledWith("/game/new-game/create"),
    );
  });

  it("toggles the lead-card requirement and submits it", async () => {
    render(<CreateGamePage />);
    fillDetails();

    const leadGroup = screen.getByRole("group", {
      name: "Record Opening Lead",
    });
    fireEvent.click(within(leadGroup).getByRole("button", { name: "No" }));
    fireEvent.click(screen.getByRole("button", { name: "Create Game" }));

    await waitFor(() => expect(mockCreateGame).toHaveBeenCalledTimes(1));
    expect(mockCreateGame).toHaveBeenCalledWith(
      expect.objectContaining({ leadCardRequired: false }),
    );
  });

  it("defaults hand entry off and submits it off", async () => {
    render(<CreateGamePage />);
    fillDetails();

    fireEvent.click(screen.getByRole("button", { name: "Create Game" }));

    await waitFor(() => expect(mockCreateGame).toHaveBeenCalledTimes(1));
    expect(mockCreateGame).toHaveBeenCalledWith(
      expect.objectContaining({ handEntryEnabled: false }),
    );
  });

  it("toggles hand entry on and submits it", async () => {
    render(<CreateGamePage />);
    fillDetails();

    const handEntryGroup = screen.getByRole("group", {
      name: "Allow Hand Entry",
    });
    fireEvent.click(
      within(handEntryGroup).getByRole("button", { name: "Yes" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Create Game" }));

    await waitFor(() => expect(mockCreateGame).toHaveBeenCalledTimes(1));
    expect(mockCreateGame).toHaveBeenCalledWith(
      expect.objectContaining({ handEntryEnabled: true }),
    );
  });

  it("shows only a free-text Event Name and no BridgeWebs switch when not configured", () => {
    render(<CreateGamePage />);
    const eventName = screen.getByLabelText("Event Name") as HTMLInputElement;
    expect(eventName.tagName).toBe("INPUT");
    expect(screen.queryByText("Use BridgeWebs Event")).not.toBeInTheDocument();
  });

  it("shows no BridgeWebs switch when configured but there are no events", () => {
    mockUseSWR.mockReturnValue({ data: { configured: true, events: [] } });
    render(<CreateGamePage />);
    const eventName = screen.getByLabelText("Event Name") as HTMLInputElement;
    expect(eventName.tagName).toBe("INPUT");
    expect(screen.queryByText("Use BridgeWebs Event")).not.toBeInTheDocument();
  });

  it("offers a BridgeWebs switch and swaps Event Name to a dropdown, prefilling and persisting the event id", async () => {
    mockUseSWR.mockReturnValue({
      data: {
        configured: true,
        events: [
          { id: "1", title: "Monday Duplicate" },
          { id: "2", title: "Afternoon Teams" },
        ],
      },
    });

    render(<CreateGamePage />);

    // Starts as a free-text field; the switch defaults to "No".
    expect(screen.getByText("Use BridgeWebs Event")).toBeInTheDocument();
    expect((screen.getByLabelText("Event Name") as HTMLElement).tagName).toBe(
      "INPUT",
    );

    // Turn the switch on -> Event Name becomes a dropdown of events.
    const bridgewebsSwitch = screen.getByRole("group", {
      name: "Use BridgeWebs Event",
    });
    fireEvent.click(
      within(bridgewebsSwitch).getByRole("button", { name: "Yes" }),
    );

    const picker = screen.getByLabelText("Event Name");
    expect(picker.tagName).toBe("SELECT");

    fireEvent.change(picker, { target: { value: "2" } });

    fillDetails();
    fireEvent.click(screen.getByRole("button", { name: "Create Game" }));

    await waitFor(() => expect(mockCreateGame).toHaveBeenCalledTimes(1));
    expect(mockCreateGame).toHaveBeenCalledWith(
      expect.objectContaining({
        eventName: "Afternoon Teams",
        bridgewebsEventId: "2",
      }),
    );
  });

  it("drops the BridgeWebs event id when the switch is turned back off", async () => {
    mockUseSWR.mockReturnValue({
      data: {
        configured: true,
        events: [{ id: "2", title: "Afternoon Teams" }],
      },
    });

    render(<CreateGamePage />);

    const bridgewebsSwitch = screen.getByRole("group", {
      name: "Use BridgeWebs Event",
    });
    fireEvent.click(
      within(bridgewebsSwitch).getByRole("button", { name: "Yes" }),
    );
    fireEvent.change(screen.getByLabelText("Event Name"), {
      target: { value: "2" },
    });
    // Back to free text: keeps the prefilled name but drops the event id.
    fireEvent.click(
      within(bridgewebsSwitch).getByRole("button", { name: "No" }),
    );

    expect((screen.getByLabelText("Event Name") as HTMLElement).tagName).toBe(
      "INPUT",
    );
    expect(screen.getByLabelText("Event Name")).toHaveValue("Afternoon Teams");

    fillDetails();
    fireEvent.click(screen.getByRole("button", { name: "Create Game" }));

    await waitFor(() => expect(mockCreateGame).toHaveBeenCalledTimes(1));
    expect(mockCreateGame).toHaveBeenCalledWith(
      expect.objectContaining({
        eventName: "Afternoon Teams",
        bridgewebsEventId: null,
      }),
    );
  });

  it("submits a null bridgewebsEventId when no event is chosen", async () => {
    render(<CreateGamePage />);
    fillDetails();
    fireEvent.click(screen.getByRole("button", { name: "Create Game" }));

    await waitFor(() => expect(mockCreateGame).toHaveBeenCalledTimes(1));
    expect(mockCreateGame).toHaveBeenCalledWith(
      expect.objectContaining({ bridgewebsEventId: null }),
    );
  });

  it("treats an undefined BridgeWebs response as not configured", () => {
    // SWR has no data yet: the `?? false` / `?? 0` fallbacks must keep the
    // picker unavailable rather than throwing.
    mockUseSWR.mockReturnValue({ data: undefined });
    render(<CreateGamePage />);

    expect((screen.getByLabelText("Event Name") as HTMLElement).tagName).toBe(
      "INPUT",
    );
    expect(screen.queryByText("Use BridgeWebs Event")).not.toBeInTheDocument();
  });

  it("leaves the event name untouched when the 'None' option is picked", async () => {
    mockUseSWR.mockReturnValue({
      data: {
        configured: true,
        events: [{ id: "2", title: "Afternoon Teams" }],
      },
    });

    render(<CreateGamePage />);

    const bridgewebsSwitch = screen.getByRole("group", {
      name: "Use BridgeWebs Event",
    });
    fireEvent.click(
      within(bridgewebsSwitch).getByRole("button", { name: "Yes" }),
    );

    const picker = screen.getByLabelText("Event Name");
    // Prefill a name, then pick "None" (value ""): the id clears but the name
    // stays put (the `if (selected)` guard's false arm).
    fireEvent.change(picker, { target: { value: "2" } });
    fireEvent.change(picker, { target: { value: "" } });

    fillDetails();
    fireEvent.click(screen.getByRole("button", { name: "Create Game" }));

    await waitFor(() => expect(mockCreateGame).toHaveBeenCalledTimes(1));
    // Picker is shown but no event is selected, so the id resolves to null via
    // the `bridgewebsEventId || null` fallback.
    expect(mockCreateGame).toHaveBeenCalledWith(
      expect.objectContaining({
        eventName: "Afternoon Teams",
        bridgewebsEventId: null,
      }),
    );
  });

  it("reveals a Scoring selector for a Pairs game, defaulting to MP", async () => {
    render(<CreateGamePage />);
    fillDetails();

    const scoring = screen.getByLabelText("Scoring") as HTMLSelectElement;
    expect(scoring.tagName).toBe("SELECT");
    expect(scoring.value).toBe("MP");

    fireEvent.click(screen.getByRole("button", { name: "Create Game" }));

    await waitFor(() => expect(mockCreateGame).toHaveBeenCalledTimes(1));
    const payload = mockCreateGame.mock.calls[0][0];
    expect(payload.gameType).toBe("PAIRS");
    expect(payload.eventFormat).toBe("STANDARD");
    expect(payload.scoringType).toBe("MP");
  });

  it("submits a Swiss Pairs game as PAIRS + SWISS, keeping pairs scoring", async () => {
    render(<CreateGamePage />);
    fillDetails();

    fireEvent.change(screen.getByLabelText("Event Type"), {
      target: { value: "SWISS_PAIRS" },
    });

    // Swiss Pairs offers the same scoring choices as Pairs.
    const scoring = screen.getByLabelText("Scoring") as HTMLSelectElement;
    expect(scoring.value).toBe("MP");

    fireEvent.click(screen.getByRole("button", { name: "Create Game" }));

    await waitFor(() => expect(mockCreateGame).toHaveBeenCalledTimes(1));
    expect(mockCreateGame).toHaveBeenCalledWith(
      expect.objectContaining({
        gameType: "PAIRS",
        eventFormat: "SWISS",
        scoringType: "MP",
      }),
    );
  });

  it("submits a Swiss Teams game as TEAMS + SWISS with IMP_VP scoring (fixed)", async () => {
    render(<CreateGamePage />);
    fillDetails();

    fireEvent.change(screen.getByLabelText("Event Type"), {
      target: { value: "SWISS_TEAMS" },
    });

    // Swiss Teams has no scoring dropdown — it is always IMP (VP).
    expect(screen.queryByLabelText("Scoring")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Create Game" }));

    await waitFor(() => expect(mockCreateGame).toHaveBeenCalledTimes(1));
    expect(mockCreateGame).toHaveBeenCalledWith(
      expect.objectContaining({
        gameType: "TEAMS",
        eventFormat: "SWISS",
        scoringType: "IMP_VP",
      }),
    );
  });

  it("submits XIMP when a Pairs game selects Cross-IMPs", async () => {
    render(<CreateGamePage />);
    fillDetails();

    fireEvent.change(screen.getByLabelText("Scoring"), {
      target: { value: "XIMP" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Create Game" }));

    await waitFor(() => expect(mockCreateGame).toHaveBeenCalledTimes(1));
    expect(mockCreateGame).toHaveBeenCalledWith(
      expect.objectContaining({ gameType: "PAIRS", scoringType: "XIMP" }),
    );
  });

  it("reveals a Scoring selector for a Teams game, defaulting to IMP", async () => {
    render(<CreateGamePage />);
    fillDetails();

    fireEvent.change(screen.getByLabelText("Event Type"), {
      target: { value: "TEAMS" },
    });

    const scoring = screen.getByLabelText("Scoring") as HTMLSelectElement;
    expect(scoring.tagName).toBe("SELECT");
    expect(scoring.value).toBe("IMP");

    fireEvent.click(screen.getByRole("button", { name: "Create Game" }));

    await waitFor(() => expect(mockCreateGame).toHaveBeenCalledTimes(1));
    expect(mockCreateGame).toHaveBeenCalledWith(
      expect.objectContaining({ gameType: "TEAMS", scoringType: "IMP" }),
    );
  });

  it("offers Point-a-Board (not Board-a-Match) for a Teams game in the default en-GB locale", async () => {
    render(<CreateGamePage />);
    fillDetails();

    fireEvent.change(screen.getByLabelText("Event Type"), {
      target: { value: "TEAMS" },
    });

    // en-GB: the board-comparison method is "Point-a-Board" (PAB); the US name
    // "Board-a-Match" is not offered.
    expect(
      screen.getByRole("option", { name: "Point-a-Board" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("option", { name: "Board-a-Match" }),
    ).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Scoring"), {
      target: { value: "PAB" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create Game" }));

    await waitFor(() => expect(mockCreateGame).toHaveBeenCalledTimes(1));
    expect(mockCreateGame).toHaveBeenCalledWith(
      expect.objectContaining({ gameType: "TEAMS", scoringType: "PAB" }),
    );
  });

  it("offers Board-a-Match (not Point-a-Board) for a Teams game in the en-US locale", async () => {
    vi.stubEnv("NEXT_PUBLIC_BRIDGE_LOCALE", "en-US");

    render(<CreateGamePage />);
    fillDetails();

    fireEvent.change(screen.getByLabelText("Event Type"), {
      target: { value: "TEAMS" },
    });

    // en-US: the board-comparison method is "Board-a-Match" (BAM); the UK name
    // "Point-a-Board" is not offered.
    expect(
      screen.getByRole("option", { name: "Board-a-Match" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("option", { name: "Point-a-Board" }),
    ).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Scoring"), {
      target: { value: "BAM" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create Game" }));

    await waitFor(() => expect(mockCreateGame).toHaveBeenCalledTimes(1));
    expect(mockCreateGame).toHaveBeenCalledWith(
      expect.objectContaining({ gameType: "TEAMS", scoringType: "BAM" }),
    );

    vi.unstubAllEnvs();
  });

  it("is titled Game Details and its back arrow returns to the games not yet started", () => {
    render(<CreateGamePage />);
    expect(screen.getByText("Game Details")).toBeInTheDocument();
    // It goes back where it came from, or else to the list of games not yet
    // started.
    expect(mockBackFallback).toHaveBeenCalledWith("/create");
    fireEvent.click(screen.getByRole("button", { name: /back/i }));
    expect(mockOnBack).toHaveBeenCalledTimes(1);
  });

  it("shows an error and re-enables the button when creation fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mockCreateGame.mockRejectedValue(new Error("boom"));

    render(<CreateGamePage />);
    fillDetails();
    fireEvent.click(screen.getByRole("button", { name: "Create Game" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Failed to create game. Please try again.");
    expect(mockReplace).not.toHaveBeenCalled();
    // Button back to enabled/default label after failure.
    expect(
      screen.getByRole("button", { name: "Create Game" }),
    ).not.toBeDisabled();
  });
});
