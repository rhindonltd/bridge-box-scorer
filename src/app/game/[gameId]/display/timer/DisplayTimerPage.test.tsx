import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/app/game/[gameId]/display/timer/TeaCupIcon", () => ({
  TeaCupIcon: () => <span data-testid="teacup" />,
}));

import { DisplayTimerPage } from "./DisplayTimerPage";

const endDate = new Date("2024-01-01T20:30:00");
const clock = (date: Date) =>
  date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
function baseProps() {
  return {
    title: "Round 1 of 8",
    remaining: 125,
    phase: "play" as "play" | "move" | "break" | "finished" | null,
    isRunning: true,
    projectedEndDate: endDate,
    warningSeconds: 60,
  };
}

describe("DisplayTimerPage", () => {
  it("renders a running play phase with a formatted time and board label", () => {
    render(<DisplayTimerPage {...baseProps()} />);
    expect(screen.getByText("Round 1 of 8")).toBeInTheDocument();
    // No board label: the room display shows only the round.
    expect(screen.queryByText(/Board/)).not.toBeInTheDocument();
    expect(screen.getByText("02:05")).toBeInTheDocument();
    // Running -> no PAUSED banner.
    expect(screen.queryByText("PAUSED")).not.toBeInTheDocument();
    // Not finished -> projected end shown.
    expect(screen.getByText(/Projected end:/)).toBeInTheDocument();
  });

  it("highlights the last minute of play", () => {
    const { container } = render(
      <DisplayTimerPage {...baseProps()} remaining={30} />,
    );
    expect(container.querySelector(".animate-pulse")).toBeTruthy();
  });

  it("renders the move phase in cyan", () => {
    const { container } = render(
      <DisplayTimerPage {...baseProps()} phase="move" />,
    );
    expect(container.querySelector(".text-cyan-400")).toBeTruthy();
  });

  it("renders a break with the teacup and the next round's start, not the session end", () => {
    const nextRound = new Date("2024-01-01T19:25:00");
    render(
      <DisplayTimerPage
        {...baseProps()}
        phase="break"
        nextRoundStartDate={nextRound}
      />,
    );
    expect(screen.getByTestId("teacup")).toBeInTheDocument();
    expect(
      screen.getByText(`Next round starts at ${clock(nextRound)}`),
    ).toBeInTheDocument();
    expect(
      screen.getByText(`Projected end: ${clock(endDate)}`),
    ).toBeInTheDocument();
  });
  it("omits the next-round line in a break when its start is not given", () => {
    render(<DisplayTimerPage {...baseProps()} phase="break" />);
    expect(screen.queryByText(/Next round starts at/)).not.toBeInTheDocument();
  });
  it("omits the projected end when it is not known", () => {
    render(<DisplayTimerPage {...baseProps()} projectedEndDate={null} />);
    expect(screen.queryByText(/Projected end/)).not.toBeInTheDocument();
  });

  it("shows a session-complete panel instead of a clock when finished", () => {
    render(
      <DisplayTimerPage
        {...baseProps()}
        phase="finished"
        title=""
        remaining={0}
        isRunning={false}
      />,
    );
    const panel = screen.getByRole("status");
    expect(panel).toHaveTextContent("Session complete");
    // The tick stands in for the clock, hidden from screen readers.
    expect(panel.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
    expect(screen.queryByText("00:00")).not.toBeInTheDocument();
    // Finished -> projected end hidden and no PAUSED banner.
    expect(screen.queryByText(/Projected end:/)).not.toBeInTheDocument();
    expect(screen.queryByText("PAUSED")).not.toBeInTheDocument();
  });

  it("shows PAUSED when not running and not finished", () => {
    render(<DisplayTimerPage {...baseProps()} isRunning={false} />);
    expect(screen.getByText("PAUSED")).toBeInTheDocument();
  });

  it("uses the default warning window when warningSeconds is omitted", () => {
    const { warningSeconds: _omit, ...rest } = baseProps();
    const { container } = render(<DisplayTimerPage {...rest} remaining={30} />);
    // remaining 30 < default 60 during play -> last-minute pulse.
    expect(container.querySelector(".animate-pulse")).toBeTruthy();
  });

  it("shows a drawing message instead of a countdown while awaiting a Swiss draw", () => {
    const { container } = render(
      <DisplayTimerPage
        {...baseProps()}
        phase={"awaitingDraw" as never}
        title=""
        isRunning={false}
      />,
    );
    // No title above the panel, so "next round" is not said twice.
    expect(container.querySelector(".text-6xl")).toBeNull();
    const panel = screen.getByRole("status");
    expect(panel).toHaveTextContent("The director is drawing the next round");
    // The hourglass stands in for the clock, hidden from screen readers.
    expect(panel.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    expect(screen.queryByText("02:05")).not.toBeInTheDocument();
    expect(screen.queryByText("PAUSED")).not.toBeInTheDocument();
    expect(screen.queryByText(/Projected end/)).not.toBeInTheDocument();
  });
});
