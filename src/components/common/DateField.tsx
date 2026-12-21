import { useId } from "react";

type Props = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /**
   * The earliest selectable date ("YYYY-MM-DD"). The browser's date picker
   * greys out earlier days; it does not stop a typed earlier date, so callers
   * still validate the value.
   */
  min?: string;
  /**
   * Mark the field as invalid (e.g. the date is missing or too early after the
   * user tried to continue). Draws a red border/ring and sets `aria-invalid`,
   * matching TextField.
   */
  invalid?: boolean;
};

export default function DateField({
  label,
  value,
  onChange,
  min,
  invalid = false,
}: Props) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-semibold text-gray-700">
        {label}
      </label>
      <input
        id={id}
        type="date"
        value={value}
        min={min}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={invalid || undefined}
        className={`p-3 text-lg border rounded-lg focus:outline-none focus:ring-2 ${
          invalid
            ? "border-red-500 focus:ring-red-500 focus:border-red-500"
            : "border-gray-300 focus:ring-blue-500 focus:border-blue-500"
        }`}
      />
    </div>
  );
}
