import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const mockBack = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ back: mockBack }),
}));

const mockGetAdminToken = vi.fn();
vi.mock("@/lib/client/admin-token", () => ({
  getAdminToken: () => mockGetAdminToken(),
}));

import { UpdateAdminKeyPage } from "./UpdateAdminKeyPage";

function typeNew(value: string) {
  fireEvent.change(screen.getByLabelText("New Admin Key"), {
    target: { value },
  });
}
function typeConfirm(value: string) {
  fireEvent.change(screen.getByLabelText("Confirm Admin Key"), {
    target: { value },
  });
}

describe("UpdateAdminKeyPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetAdminToken.mockReturnValue("admin-tok");
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("rejects a key that is not 8 characters without calling the API", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    render(<UpdateAdminKeyPage />);
    typeNew("abcdefg");
    typeConfirm("abcdefg");
    fireEvent.click(screen.getByRole("button", { name: "Update Key" }));

    expect(
      screen.getByText("Admin key must be exactly 8 characters"),
    ).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("rejects a key longer than 8 characters without calling the API", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(<UpdateAdminKeyPage />);
    typeNew("abcdefghi");
    typeConfirm("abcdefghi");
    fireEvent.click(screen.getByRole("button", { name: "Update Key" }));
    expect(
      screen.getByText("Admin key must be exactly 8 characters"),
    ).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects mismatched keys without calling the API", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    render(<UpdateAdminKeyPage />);
    typeNew("abcdefgh");
    typeConfirm("abcdefgi");
    fireEvent.click(screen.getByRole("button", { name: "Update Key" }));

    expect(screen.getByText("Keys do not match")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("saves a valid key with the admin token and clears the fields", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ success: true, result: {} }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<UpdateAdminKeyPage />);
    typeNew("newkey12");
    typeConfirm("newkey12");
    fireEvent.click(screen.getByRole("button", { name: "Update Key" }));

    await waitFor(() =>
      expect(screen.getByText("✅ Admin key updated")).toBeInTheDocument(),
    );
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/system/admin-key",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ "x-admin-token": "admin-tok" }),
        body: JSON.stringify({ key: "newkey12" }),
      }),
    );
    // Fields cleared after success.
    expect(screen.getByLabelText("New Admin Key")).toHaveValue("");
    expect(screen.getByLabelText("Confirm Admin Key")).toHaveValue("");
  });

  it("shows the server error message on failure", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({ error: "Key rejected" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<UpdateAdminKeyPage />);
    typeNew("newkey12");
    typeConfirm("newkey12");
    fireEvent.click(screen.getByRole("button", { name: "Update Key" }));

    expect(await screen.findByText("Key rejected")).toBeInTheDocument();
  });

  it("shows a network error if the request throws", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("offline"));
    vi.stubGlobal("fetch", fetchMock);

    render(<UpdateAdminKeyPage />);
    typeNew("newkey12");
    typeConfirm("newkey12");
    fireEvent.click(screen.getByRole("button", { name: "Update Key" }));

    expect(
      await screen.findByText("Network error. Please try again."),
    ).toBeInTheDocument();
  });

  it("sends an empty token header when no admin token is stored", async () => {
    // No stored token exercises the `getAdminToken() ?? ""` fallback arm.
    mockGetAdminToken.mockReturnValue(null);
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ success: true, result: {} }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<UpdateAdminKeyPage />);
    typeNew("newkey12");
    typeConfirm("newkey12");
    fireEvent.click(screen.getByRole("button", { name: "Update Key" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/system/admin-key",
      expect.objectContaining({
        headers: expect.objectContaining({ "x-admin-token": "" }),
      }),
    );
  });

  it("falls back to a generic message when the error body has no error field", async () => {
    // A failure response without an `error` field exercises the
    // `body.error ?? "Failed to update admin key"` fallback.
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({}),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<UpdateAdminKeyPage />);
    typeNew("newkey12");
    typeConfirm("newkey12");
    fireEvent.click(screen.getByRole("button", { name: "Update Key" }));

    expect(
      await screen.findByText("Failed to update admin key"),
    ).toBeInTheDocument();
  });

  it("navigates back when the header back arrow is clicked", () => {
    render(<UpdateAdminKeyPage />);
    fireEvent.click(screen.getByRole("button", { name: "Go back" }));
    expect(mockBack).toHaveBeenCalled();
  });
});
