import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { WifiSettingsForm } from "@/app/settings/wifi/WifiSettingsForm";
import type { Network } from "@/model/network";
import { describe, it, expect, vi } from "vitest";

const networks: Network[] = [
  { ssid: "Home WiFi", signal: 90 },
  { ssid: "CoffeeShop", signal: 60 },
];

describe("WifiSettingsForm UI", () => {
  it("enables Save & Apply after successful network test", async () => {
    const onTestConnection = vi.fn(async (ssid, _password) => {
      return ssid === "Home WiFi"; // simulate success for Home WiFi
    });

    const onSaveWifi = vi.fn();

    render(
      <WifiSettingsForm
        networks={networks}
        onTestConnection={onTestConnection}
        onSaveWifi={onSaveWifi}
      />,
    );

    // Open dropdown and select "Home WiFi"
    const dropdownButton = screen.getByRole("button", {
      name: /-- Select WiFi --/i,
    });
    await userEvent.click(dropdownButton);
    await userEvent.click(screen.getByText("Home WiFi"));

    // Enter password
    const passwordInput = screen.getByPlaceholderText("Enter WiFi password");
    await userEvent.type(passwordInput, "password123");

    // "Test Connection" should be enabled
    const testButton = screen.getByRole("button", { name: /Test Connection/i });
    expect(testButton).toBeEnabled();

    // "Save & Apply" should initially be disabled
    const saveButton = screen.getByRole("button", { name: /Save & Apply/i });
    expect(saveButton).toBeDisabled();

    // Click test
    await userEvent.click(testButton);

    // Wait for async test to complete
    expect(onTestConnection).toHaveBeenCalledWith("Home WiFi", "password123");

    // After successful test, Save & Apply should be enabled
    expect(saveButton).toBeEnabled();

    // Click Save & Apply
    await userEvent.click(saveButton);
    expect(onSaveWifi).toHaveBeenCalledWith("Home WiFi", "password123");
  });

  it("keeps Save disabled when the connection test fails", async () => {
    const onTestConnection = vi.fn(async () => false);

    render(
      <WifiSettingsForm
        networks={networks}
        onTestConnection={onTestConnection}
      />,
    );

    await userEvent.click(
      screen.getByRole("button", { name: /-- Select WiFi --/i }),
    );
    await userEvent.click(screen.getByText("CoffeeShop"));

    await userEvent.click(
      screen.getByRole("button", { name: /Test Connection/i }),
    );

    expect(onTestConnection).toHaveBeenCalled();
    // Failed test -> testedSSID reset to null -> Save stays disabled.
    expect(
      screen.getByRole("button", { name: /Save & Apply/i }),
    ).toBeDisabled();
  });

  it("keeps the selection and verified state across a rescan with fresh network objects", async () => {
    const onTestConnection = vi.fn(async () => true);

    const { rerender } = render(
      <WifiSettingsForm
        networks={networks}
        onTestConnection={onTestConnection}
      />,
    );

    await userEvent.click(
      screen.getByRole("button", { name: /-- Select WiFi --/i }),
    );
    await userEvent.click(screen.getByText("Home WiFi"));
    await userEvent.click(
      screen.getByRole("button", { name: /Test Connection/i }),
    );

    const saveButton = screen.getByRole("button", { name: /Save & Apply/i });
    expect(saveButton).toBeEnabled();

    // Simulate a background rescan: same SSIDs, brand-new object instances and
    // a fresh array (as page.tsx produces on every render). Selection is keyed
    // by SSID, so it must survive and Save must stay enabled.
    rerender(
      <WifiSettingsForm
        networks={[
          { ssid: "Home WiFi", signal: 88 },
          { ssid: "CoffeeShop", signal: 61 },
        ]}
        onTestConnection={onTestConnection}
      />,
    );

    expect(
      screen.getByRole("button", { name: /Home WiFi/i }),
    ).toBeInTheDocument();
    expect(saveButton).toBeEnabled();
  });

  it("keeps the selection when a failed test only disables Save", async () => {
    const onTestConnection = vi.fn(async () => false);

    render(
      <WifiSettingsForm
        networks={networks}
        onTestConnection={onTestConnection}
      />,
    );

    await userEvent.click(
      screen.getByRole("button", { name: /-- Select WiFi --/i }),
    );
    await userEvent.click(screen.getByText("CoffeeShop"));
    await userEvent.click(
      screen.getByRole("button", { name: /Test Connection/i }),
    );

    // Selection is retained (dropdown still shows the chosen SSID) even though
    // Save is disabled after the failed test.
    expect(
      screen.getByRole("button", { name: /CoffeeShop/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Save & Apply/i }),
    ).toBeDisabled();
  });

  it("does nothing when testing with no network selected or no handler", async () => {
    const onTestConnection = vi.fn(async () => true);

    const { rerender } = render(
      <WifiSettingsForm
        networks={networks}
        onTestConnection={onTestConnection}
      />,
    );

    // No selection: Test Connection is disabled, and handler guards on selection.
    expect(
      screen.getByRole("button", { name: /Test Connection/i }),
    ).toBeDisabled();

    // Select a network but drop the onTestConnection handler.
    rerender(<WifiSettingsForm networks={networks} />);
    await userEvent.click(
      screen.getByRole("button", { name: /-- Select WiFi --/i }),
    );
    await userEvent.click(screen.getByText("Home WiFi"));
    await userEvent.click(
      screen.getByRole("button", { name: /Test Connection/i }),
    );
    // No handler -> nothing to assert other than no crash.
    expect(onTestConnection).not.toHaveBeenCalled();
  });

  it("guards save when there is no save handler despite a successful test", async () => {
    const onTestConnection = vi.fn(async () => true);

    render(
      <WifiSettingsForm
        networks={networks}
        onTestConnection={onTestConnection}
      />,
    );

    await userEvent.click(
      screen.getByRole("button", { name: /-- Select WiFi --/i }),
    );
    await userEvent.click(screen.getByText("Home WiFi"));
    await userEvent.click(
      screen.getByRole("button", { name: /Test Connection/i }),
    );

    const saveButton = screen.getByRole("button", { name: /Save & Apply/i });
    expect(saveButton).toBeEnabled();
    // Clicking save with no onSaveWifi handler is a no-op (guard returns early).
    await userEvent.click(saveButton);
  });

  it("renders a status message and the testing/loading labels", () => {
    render(
      <WifiSettingsForm
        networks={networks}
        testing
        loading
        message="Applying changes"
      />,
    );

    expect(screen.getByText("Testing...")).toBeInTheDocument();
    expect(screen.getByText("Saving...")).toBeInTheDocument();
    expect(screen.getByText("Applying changes")).toBeInTheDocument();
  });

  it("calls onScan when the scan button is clicked", async () => {
    const onScan = vi.fn();
    render(<WifiSettingsForm networks={networks} onScan={onScan} hasScanned />);

    await userEvent.click(screen.getByTestId("wifi-scan-button"));
    expect(onScan).toHaveBeenCalledOnce();
  });

  it("shows a scanning hint during the initial automatic scan", () => {
    render(<WifiSettingsForm networks={[]} scanning />);

    expect(screen.getByTestId("wifi-scanning-hint")).toBeInTheDocument();
  });

  it("labels the scan button 'Rescan' once a scan has produced results", () => {
    render(<WifiSettingsForm networks={networks} hasScanned />);

    expect(screen.getByRole("button", { name: /Rescan/i })).toBeInTheDocument();
    expect(screen.queryByTestId("wifi-scanning-hint")).toBeNull();
  });

  it("shows an empty state when a completed scan found no networks", () => {
    render(<WifiSettingsForm networks={[]} hasScanned />);

    expect(screen.getByTestId("wifi-no-networks")).toBeInTheDocument();
  });

  it("shows a scanning label and disables the scan button while scanning", () => {
    render(<WifiSettingsForm networks={networks} scanning />);

    expect(screen.getByRole("button", { name: /Scanning/i })).toBeDisabled();
  });

  it("keeps a selected network in the dropdown after it drops out of range", async () => {
    const { rerender } = render(<WifiSettingsForm networks={networks} />);

    await userEvent.click(
      screen.getByRole("button", { name: /-- Select WiFi --/i }),
    );
    await userEvent.click(screen.getByText("Home WiFi"));

    // A rescan no longer sees "Home WiFi". The selection is kept via the bare
    // { ssid, signal: 0 } fallback (the `selectedSSID ? … : null` truthy arm).
    rerender(
      <WifiSettingsForm networks={[{ ssid: "CoffeeShop", signal: 61 }]} />,
    );

    expect(
      screen.getByRole("button", { name: /Home WiFi/i }),
    ).toBeInTheDocument();
  });

  it("styles a success message in green", () => {
    render(<WifiSettingsForm networks={networks} message="✅ Connected" />);

    expect(screen.getByText("✅ Connected")).toHaveClass("text-green-700");
  });

  it("styles a failure message in red", () => {
    render(<WifiSettingsForm networks={networks} message="❌ Failed" />);

    expect(screen.getByText("❌ Failed")).toHaveClass("text-red-600");
  });
});
