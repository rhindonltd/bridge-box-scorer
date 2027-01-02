import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  prompt: null as null | {
    section: string;
    round: number;
    nextRound: number;
    ready: boolean;
  },
  markHandled: vi.fn(),
  push: vi.fn(),
  pathname: "/game/g1/manage",
}));
vi.mock("@/app/game/[gameId]/manage/use-swiss-draw-prompt", () => ({
  useSwissDrawPrompt: () => ({
    prompt: mocks.prompt,
    markHandled: mocks.markHandled,
  }),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => mocks.pathname,
  useRouter: () => ({ push: mocks.push }),
}));

import { SwissDrawPrompt } from "./SwissDrawPrompt";

const ready = { section: "A", round: 2, nextRound: 3, ready: true };

describe("SwissDrawPrompt", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.prompt = null;
    mocks.pathname = "/game/g1/manage";
  });

  it("shows nothing when no round is ready to draw", () => {
    render(<SwissDrawPrompt gameId="g1" />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("asks to draw the next round once the round's results are in", async () => {
    mocks.prompt = ready;
    render(<SwissDrawPrompt gameId="g1" />);
    expect(await screen.findByRole("dialog")).toHaveTextContent(
      "All results for round 2 are in. Draw round 3 now?",
    );
  });

  it("goes to the draw screen on Draw, remembering the round", async () => {
    mocks.prompt = ready;
    render(<SwissDrawPrompt gameId="g1" />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Draw round 3" }),
    );
    expect(mocks.markHandled).toHaveBeenCalledWith(2);
    expect(mocks.push).toHaveBeenCalledWith("/game/g1/manage/movement");
  });

  it("stays on the page on Cancel, remembering the round", async () => {
    mocks.prompt = ready;
    render(<SwissDrawPrompt gameId="g1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    expect(mocks.markHandled).toHaveBeenCalledWith(2);
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it("is not shown on the draw screen itself", () => {
    mocks.prompt = ready;
    mocks.pathname = "/game/g1/manage/movement";
    render(<SwissDrawPrompt gameId="g1" />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("opens when the round completes while the director is on a page, and keeps its round numbers while closing", async () => {
    const { rerender } = render(<SwissDrawPrompt gameId="g1" />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    mocks.prompt = ready;
    rerender(<SwissDrawPrompt gameId="g1" />);
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("round 2");
    mocks.prompt = null;
    rerender(<SwissDrawPrompt gameId="g1" />);
    expect(dialog).toHaveTextContent("round 2");
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
  });
});
