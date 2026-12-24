import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import TextField from "./TextField";
import { describe, it, expect, vi } from "vitest";

describe("TextField", () => {
  it("renders label", () => {
    render(<TextField label="Name" value="" onChange={vi.fn()} />);

    expect(screen.getByText("Name")).toBeInTheDocument();
  });

  it("renders input with correct value", () => {
    render(<TextField label="Name" value="Alice" onChange={vi.fn()} />);

    const input = screen.getByRole("textbox") as HTMLInputElement;
    expect(input.value).toBe("Alice");
  });

  it("uses label as placeholder", () => {
    render(<TextField label="Email" value="" onChange={vi.fn()} />);

    expect(screen.getByPlaceholderText("Email")).toBeInTheDocument();
  });

  it("calls onChange when typing", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(<TextField label="Name" value="" onChange={onChange} />);

    const input = screen.getByRole("textbox");

    await user.type(input, "A");

    expect(onChange).toHaveBeenCalledWith("A");
  });

  it("calls onChange for each typed character", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(<TextField label="Name" value="" onChange={onChange} />);

    const input = screen.getByRole("textbox");

    await user.type(input, "Bob");

    expect(onChange).toHaveBeenCalledTimes(3);
    expect(onChange).toHaveBeenNthCalledWith(1, "B");
    expect(onChange).toHaveBeenNthCalledWith(2, "o");
    expect(onChange).toHaveBeenNthCalledWith(3, "b");
  });

  it("renders correct input type", () => {
    render(<TextField label="Test" value="" onChange={vi.fn()} />);

    const input = screen.getByRole("textbox");
    expect(input).toHaveAttribute("type", "text");
  });

  it("uses the label as the placeholder unless given one, or none", () => {
    const { rerender } = render(
      <TextField label="Club Name" value="" onChange={() => {}} />,
    );
    expect(screen.getByLabelText("Club Name")).toHaveAttribute(
      "placeholder",
      "Club Name",
    );
    rerender(
      <TextField
        label="Club Name"
        value=""
        onChange={() => {}}
        placeholder="e.g. Anytown"
      />,
    );
    expect(screen.getByLabelText("Club Name")).toHaveAttribute(
      "placeholder",
      "e.g. Anytown",
    );
    rerender(
      <TextField
        label="Club Name"
        value=""
        onChange={() => {}}
        placeholder=""
      />,
    );
    expect(screen.getByLabelText("Club Name")).not.toHaveAttribute(
      "placeholder",
    );
  });

  it("hides a password and passes the autofill hint", () => {
    render(
      <TextField
        label="Password"
        value=""
        onChange={() => {}}
        type="password"
        autoComplete="new-password"
      />,
    );
    const input = screen.getByLabelText("Password");
    expect(input).toHaveAttribute("type", "password");
    expect(input).toHaveAttribute("autocomplete", "new-password");
  });

  it("shows a hint under the field, announced with it", () => {
    const { rerender } = render(
      <TextField
        label="Password"
        value=""
        onChange={() => {}}
        hint="Optional."
      />,
    );
    const input = screen.getByLabelText("Password");
    expect(input).toHaveAccessibleDescription("Optional.");
    expect(screen.getByText("Optional.")).toHaveClass("text-gray-600");
    rerender(
      <TextField
        label="Password"
        value=""
        onChange={() => {}}
        hint="A password is saved."
        hintTone="success"
      />,
    );
    expect(screen.getByText("A password is saved.")).toHaveClass(
      "text-green-700",
    );
  });

  it("has no description without a hint", () => {
    render(<TextField label="Name" value="" onChange={() => {}} />);
    expect(screen.getByLabelText("Name")).not.toHaveAttribute(
      "aria-describedby",
    );
  });
});
