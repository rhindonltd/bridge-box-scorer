"use client";

import { createContext, ReactNode, useContext } from "react";
import type { StandingChange } from "@/lib/client/standings";
import type { OccupantEligibilityInput } from "@/lib/client/participants";
import type { AbsenceTreatment } from "@/model/absence";
import type { RosterEntry } from "@/db/games/queries/find-game-roster";

export interface SubstitutionSaveOptions {
  /** Score the seat as two separate lines (true) or one merged line (false). */
  split: boolean;
  /** Per-occupant eligibility for the local ranking. */
  eligibility: OccupantEligibilityInput[];
}

/**
 * Swiss Pairs only: whether a pair is marked stationary (it keeps its table and
 * direction for the whole event) and how to flip that. A change applies to
 * rounds drawn from then on; rounds already drawn stay as they were. Supplied
 * by the container, which owns the section's Swiss movement spec.
 */
export interface StationaryControl {
  /** True/false for a pair that can be marked; null when it can't (no id). */
  isStationary: (entry: RosterEntry) => boolean | null;
  /** Flip the pair's stationary flag. Rejects with a message on failure. */
  toggle: (entry: RosterEntry) => Promise<void>;
}

/** The per-row action handlers the roster needs. */
export interface PairsRosterActions {
  /** Persist a substitution seat's split + eligibility choices. */
  onSaveSubstitution: (
    seat: string,
    options: SubstitutionSaveOptions,
  ) => Promise<void>;
  /** Set how a late / withdrawn pair's missed boards score. */
  onSetAbsenceTreatment: (
    seat: string,
    treatment: AbsenceTreatment,
  ) => Promise<void>;
  /** Director withdraws the pair at `seat` from the round it is on. */
  onWithdraw: (seat: string) => Promise<void>;
  /**
   * Change the pair's EBU §2.4 standing (active / without standing for a Pairs
   * game; also withdrawn / late for Swiss Pairs). Rejects with a message on
   * failure.
   */
  onChangeStanding: (seat: string, change: StandingChange) => Promise<void>;
  /**
   * Render the "reinstate on the returning device" code panel for `seat` — a
   * REINSTATE seat-transfer code the returning device claims. Supplied by the
   * container (it owns the game id); the page just mounts it under the row.
   */
  renderReinstatePanel: (seat: string) => ReactNode;
  /**
   * Render the "move to a new device" code panel for `seat` — a CHANGE_DEVICE
   * code minted by the director for a pair whose device has died. Optional so a
   * host that cannot mint one simply omits the control.
   */
  renderMoveDevicePanel?: (seat: string) => ReactNode;
}

/**
 * What every row of the roster shares: the page's action handlers and the kind
 * of event. Provided once by `PairsRosterPage` so the section, seat and row
 * components don't each pass the same props down.
 */
export interface RosterSettings extends PairsRosterActions {
  /** Gates the pairs-only NGS/Masterpoint warning on a substitution. */
  isPairs: boolean;
  /** Swiss Pairs uses the standing editor instead of board-pooled actions. */
  isSwiss: boolean;
  /** Swiss Pairs stationary control; null hides the toggle. */
  stationary: StationaryControl | null;
}

const RosterContext = createContext<RosterSettings | null>(null);

export const RosterProvider = RosterContext.Provider;

/** The roster's shared settings. Only valid inside `PairsRosterPage`. */
export function useRoster(): RosterSettings {
  const settings = useContext(RosterContext);
  /* v8 ignore next -- every roster component renders inside PairsRosterPage */
  if (!settings) throw new Error("useRoster must be used inside the roster");
  return settings;
}
