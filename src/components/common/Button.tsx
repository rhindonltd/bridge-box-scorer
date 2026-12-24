import type { ButtonHTMLAttributes } from "react";

/**
 * - `primary`     the screen's main action (blue)
 * - `secondary`   a neutral alternative: Cancel, Back, Done (grey)
 * - `danger`      an action that destroys something, e.g. Delete Game (red)
 * - `dangerSoft`  a cautious exit that loses nothing, e.g. Sign Out (pale red)
 */
type ButtonVariant = "primary" | "secondary" | "danger" | "dangerSoft";

const BASE =
  "w-full py-3.5 text-lg font-semibold rounded-xl transition active:scale-[0.98] disabled:opacity-50 disabled:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2";

const VARIANTS: Record<ButtonVariant, string> = {
  primary:
    "bg-blue-600 text-white hover:bg-blue-700 focus-visible:ring-blue-500",
  secondary:
    "bg-gray-200 text-gray-800 hover:bg-gray-300 focus-visible:ring-blue-500",
  danger: "bg-red-600 text-white hover:bg-red-700 focus-visible:ring-red-500",
  dangerSoft:
    "bg-red-100 text-red-800 hover:bg-red-200 focus-visible:ring-red-500",
};

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** How the button looks. Defaults to `primary`. */
  variant?: ButtonVariant;
};

/**
 * The app's full-width action button, as used across the director, settings
 * and export screens. Any other button attribute (`aria-label`, `form`,
 * `data-testid`, …) is passed through; `className` adds layout classes (a
 * margin, say) rather than restyling it.
 */
export default function Button({
  variant = "primary",
  type = "button",
  className = "",
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`${BASE} ${VARIANTS[variant]} ${className}`.trim()}
      {...rest}
    />
  );
}
