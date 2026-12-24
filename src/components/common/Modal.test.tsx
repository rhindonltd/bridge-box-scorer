import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { Modal, ModalDescription, ModalTitle } from "./Modal";

describe("Modal", () => {
  it("shows a dialog named by its title and described by its description", async () => {
    render(
      <Modal open onClose={vi.fn()}>
        <ModalTitle>Call the director?</ModalTitle>
        <ModalDescription>They will come to your table.</ModalDescription>
      </Modal>,
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Call the director?",
    });
    expect(dialog).toHaveAccessibleDescription("They will come to your table.");
  });

  it("uses the given panel classes in place of the standard card", async () => {
    render(
      <Modal open onClose={vi.fn()} panelClassName="max-w-2xl">
        <ModalTitle>Movement</ModalTitle>
      </Modal>,
    );
    const title = await screen.findByText("Movement");
    expect(title.parentElement).toHaveClass("max-w-2xl");
    expect(title.parentElement).not.toHaveClass("max-w-sm");
  });

  it("asks to close on Escape", async () => {
    const onClose = vi.fn();
    render(
      <Modal open onClose={onClose}>
        <ModalTitle>Pair details</ModalTitle>
      </Modal>,
    );
    fireEvent.keyDown(await screen.findByRole("dialog"), { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
  });

  it("renders nothing while closed", () => {
    render(
      <Modal open={false} onClose={vi.fn()}>
        <ModalTitle>Hidden</ModalTitle>
      </Modal>,
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
