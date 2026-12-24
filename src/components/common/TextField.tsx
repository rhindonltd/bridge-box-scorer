import { useId, type ReactNode } from "react";

type Props = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /**
   * Mark the field as invalid (e.g. a required value is missing after the user
   * tried to continue). Draws a red border/ring and sets `aria-invalid` so the
   * problem field stands out instead of a separate standing instruction.
   */
  invalid?: boolean;
  /** `password` hides what is typed. Defaults to `text`. */
  type?: "text" | "password";
  /** Shown while the field is empty. Defaults to the label; `""` for none. */
  placeholder?: string;
  /** The browser's autofill hint, e.g. `new-password`. */
  autoComplete?: string;
  /**
   * A note under the field (e.g. "A password is saved. Leave blank to keep
   * it."), announced with the field by screen readers.
   */
  hint?: ReactNode;
  /** `success` shows the hint in green (something is already set). */
  hintTone?: "muted" | "success";
};

/**
 * The app's labelled text field: a semibold label over a rounded,
 * thick-bordered box, used by the game setup and Settings forms.
 */
export default function TextField({
  label,
  value,
  onChange,
  invalid = false,
  type = "text",
  placeholder = label,
  autoComplete,
  hint,
  hintTone = "muted",
}: Props) {
  const id = useId();
  const hintId = `${id}-hint`;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-semibold text-gray-700">
        {label}
      </label>
      <input
        id={id}
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder || undefined}
        autoComplete={autoComplete}
        aria-invalid={invalid || undefined}
        aria-describedby={hint ? hintId : undefined}
        className={`w-full p-3 text-lg border-2 rounded-xl focus:outline-none focus:ring-2 ${
          invalid
            ? "border-red-500 focus:ring-red-500 focus:border-red-500"
            : "border-gray-300 focus:ring-blue-500 focus:border-blue-500"
        }`}
      />
      {hint && (
        <p
          id={hintId}
          className={`text-xs ${hintTone === "success" ? "text-green-700" : "text-gray-600"}`}
        >
          {hint}
        </p>
      )}
    </div>
  );
}
