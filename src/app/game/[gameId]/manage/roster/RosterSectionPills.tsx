/** The value of the "All" pill: show every section. */
export const ALL_SECTIONS = "ALL";

/**
 * Section selector for the Pairs and Teams rosters: an "All" pill plus one per
 * section, in the same tab-pill style as the table-setup screen's
 * `SectionPills`. The director picks which section's container to show (or
 * All).
 */
export function RosterSectionPills({
  sections,
  labels = {},
  selected,
  onSelect,
}: {
  sections: string[];
  /** Display name per section letter; a missing entry shows the letter. */
  labels?: Record<string, string>;
  selected: string;
  onSelect: (section: string) => void;
}) {
  const pillBase =
    "rounded-lg px-3 py-1.5 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2";
  const options = [ALL_SECTIONS, ...sections];
  return (
    <div
      role="tablist"
      aria-label="Section"
      className="flex w-full flex-wrap gap-2"
    >
      {options.map((value) => {
        const active = value === selected;
        return (
          <button
            key={value}
            role="tab"
            aria-selected={active}
            onClick={() => onSelect(value)}
            className={`${pillBase} ${
              active
                ? "bg-blue-600 text-white"
                : "bg-gray-200 text-gray-800 hover:bg-gray-300"
            }`}
          >
            {value === ALL_SECTIONS ? "All" : (labels[value] ?? value)}
          </button>
        );
      })}
    </div>
  );
}
