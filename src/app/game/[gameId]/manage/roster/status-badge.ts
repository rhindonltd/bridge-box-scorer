import type { RosterStatus } from "@/db/games/queries/find-game-roster";

/**
 * The badge label and colour for each roster status, including the green
 * Active. Shared by the Pairs and Teams rosters.
 */
export const STATUS_BADGE: Record<
  RosterStatus,
  { label: string; className: string }
> = {
  ACTIVE: { label: "Active", className: "bg-green-100 text-green-700" },
  WITHDRAWN: { label: "Withdrawn", className: "bg-red-100 text-red-700" },
  LATE: { label: "Late", className: "bg-amber-100 text-amber-800" },
  SUBSTITUTED: {
    label: "Substituted",
    className: "bg-blue-100 text-blue-700",
  },
  WITHOUT_STANDING: {
    label: "Without standing",
    className: "bg-gray-200 text-gray-700",
  },
  NOT_ARRIVED: {
    label: "Not arrived",
    className: "bg-amber-100 text-amber-800",
  },
};
