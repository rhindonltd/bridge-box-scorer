import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Button from "./Button";
import { describe, expect, it, vi } from "vitest";

describe("Button", () => {
  it("is a primary, type=button action by default", () => {
    render(<Button>Save</Button>);
    const button = screen.getByRole("button", { name: "Save" });
    expect(button).toHaveAttribute("type", "button");
    expect(button).toHaveClass("bg-blue-600", "text-white", "w-full");
  });

  it.each([
    ["secondary", "bg-gray-200"],
    ["danger", "bg-red-600"],
    ["dangerSoft", "bg-red-100"],
  ] as const)("looks %s", (variant, bg) => {
    render(<Button variant={variant}>Go</Button>);
    expect(screen.getByRole("button")).toHaveClass(bg);
  });

  it("adds layout classes and passes other attributes through", () => {
    render(
      <Button type="submit" className="mt-4" aria-label="Send" data-testid="b">
        →
      </Button>,
    );
    const button = screen.getByTestId("b");
    expect(button).toHaveAttribute("type", "submit");
    expect(button).toHaveClass("mt-4", "bg-blue-600");
    expect(button).toHaveAccessibleName("Send");
  });

  it("calls onClick, but not while disabled", async () => {
    const onClick = vi.fn();
    const { rerender } = render(<Button onClick={onClick}>Go</Button>);
    await userEvent.click(screen.getByRole("button"));
    expect(onClick).toHaveBeenCalledTimes(1);
    rerender(
      <Button onClick={onClick} disabled>
        Go
      </Button>,
    );
    await userEvent.click(screen.getByRole("button"));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
