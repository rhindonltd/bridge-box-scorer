import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/context/GameContext", () => ({
  useRequiredGame: () => ({
    game: { gameId: "g1", eventName: "Tuesday Pairs" },
  }),
}));
// The real layout reads the game from context; the page's own content is what
// matters here.
vi.mock("@/components/layout/GamePageLayout", () => ({
  GamePageLayout: ({
    headerTitle,
    actions,
    children,
    backAction,
    hideHeaderMenu,
  }: {
    headerTitle: string;
    actions?: React.ReactNode;
    children: React.ReactNode;
    backAction?: () => void;
    hideHeaderMenu?: boolean;
  }) => (
    <div data-testid="layout" data-hide-header-menu={String(hideHeaderMenu)}>
      {backAction && (
        <button aria-label="Go back" onClick={backAction} type="button" />
      )}
      <h1>{headerTitle}</h1>
      {children}
      <div>{actions}</div>
    </div>
  ),
}));

import {
  getDirectorToken,
  setDirectorToken,
} from "@/lib/client/director-token";
import { SignOutDirectorPage } from "./SignOutDirectorPage";

describe("SignOutDirectorPage", () => {
  beforeEach(() => {
    localStorage.clear();
    setDirectorToken("g1", "tok-1");
  });
  afterEach(() => vi.unstubAllGlobals());

  it("names the game and says what signing out means", () => {
    render(<SignOutDirectorPage onSignedOut={vi.fn()} onCancel={vi.fn()} />);
    expect(
      screen.getByRole("heading", { name: "Sign Out" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Tuesday Pairs")).toBeInTheDocument();
    expect(
      screen.getByText(/admin key or a share code from another director/),
    ).toBeInTheDocument();
    expect(screen.getByTestId("layout")).toHaveAttribute(
      "data-hide-header-menu",
      "false",
    );
  });

  it("signs out on the server and on this device, then reports it", async () => {
    const fetchSpy = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    vi.stubGlobal("fetch", fetchSpy);
    const onSignedOut = vi.fn();
    render(
      <SignOutDirectorPage onSignedOut={onSignedOut} onCancel={vi.fn()} />,
    );

    await userEvent.click(screen.getByRole("button", { name: "Sign Out" }));

    await waitFor(() => expect(onSignedOut).toHaveBeenCalledTimes(1));
    expect(fetchSpy).toHaveBeenCalledWith(
      "/api/games/g1/director/logout",
      expect.objectContaining({ method: "POST" }),
    );
    expect(getDirectorToken("g1")).toBeNull();
  });

  it("disables both buttons while signing out", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise(() => {})),
    );
    render(<SignOutDirectorPage onSignedOut={vi.fn()} onCancel={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Sign Out" }));
    expect(screen.getByRole("button", { name: "Signing out…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
  });

  it("keeps the director signed in when cancelled, from the button or the back arrow", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const onCancel = vi.fn();
    render(<SignOutDirectorPage onSignedOut={vi.fn()} onCancel={onCancel} />);
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await userEvent.click(screen.getByRole("button", { name: "Go back" }));
    expect(onCancel).toHaveBeenCalledTimes(2);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(getDirectorToken("g1")).toBe("tok-1");
  });

  it("leaves out the header menu when opened from the setup menu", () => {
    render(
      <SignOutDirectorPage
        onSignedOut={vi.fn()}
        onCancel={vi.fn()}
        fromSetup
      />,
    );
    expect(screen.getByTestId("layout")).toHaveAttribute(
      "data-hide-header-menu",
      "true",
    );
  });
});
