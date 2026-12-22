"use client";

import type { RosterEntry } from "@/db/games/queries/find-game-roster";
import { StandingControl } from "@/app/game/[gameId]/manage/roster/StandingControl";
import { AbsenceChoice } from "./AbsenceChoice";
import { ConfirmAction } from "./ConfirmAction";
import { RevealCodePanel } from "./RevealCodePanel";
import { StationaryToggle } from "./StationaryToggle";
import { SubstitutionCard } from "./SubstitutionCard";
import { seatLabel } from "./roster-layout";
import { useRoster } from "./RosterContext";

/**
 * The actions available for one pair, by its status:
 * - a substituted seat: its split / main pair / eligibility settings;
 * - Swiss Pairs: the standing editor, the stationary toggle and a device move;
 * - withdrawn: the missed-boards choice and reinstating on a device;
 * - late or not arrived: the missed-boards choice, and a device move once seated;
 * - active or without standing: a device move, the standing button and withdraw.
 */
export function RosterRowActions({ entry }: { entry: RosterEntry }) {
  const {
    isPairs,
    isSwiss,
    onSaveSubstitution,
    onSetAbsenceTreatment,
    onChangeStanding,
    renderMoveDevicePanel,
  } = useRoster();

  if (entry.substitution) {
    return (
      <SubstitutionCard
        row={entry.substitution}
        isPairs={isPairs}
        onSave={onSaveSubstitution}
      />
    );
  }

  const absenceChoice = entry.absence && (
    <AbsenceChoice
      row={entry.absence}
      label={seatLabel(entry)}
      onSetTreatment={onSetAbsenceTreatment}
    />
  );

  if (isSwiss) {
    // No pair is seated at an expected-late seat yet, so there is no standing
    // to change.
    if (entry.status === "NOT_ARRIVED") return null;
    return (
      <div className="flex flex-col gap-3">
        <StandingControl
          seat={entry.seat}
          label={entry.pair ?? seatLabel(entry)}
          status={entry.status}
          onChangeStanding={onChangeStanding}
        />
        <StationaryToggle entry={entry} />
        {entry.status !== "WITHDRAWN" && <MoveDevice seat={entry.seat} />}
      </div>
    );
  }

  if (entry.status === "WITHDRAWN") {
    return (
      <div className="flex flex-col gap-3">
        {absenceChoice}
        <Reinstate seat={entry.seat} />
      </div>
    );
  }

  if (entry.status === "LATE" || entry.status === "NOT_ARRIVED") {
    // A late pair that has arrived is seated on a device, so it can be moved;
    // one that has not arrived has no device to lose.
    const canMove = entry.status === "LATE" && !!renderMoveDevicePanel;
    if (!entry.absence && !canMove) return null;
    return (
      <div className="flex flex-col gap-3">
        {absenceChoice}
        {canMove && <MoveDevice seat={entry.seat} />}
      </div>
    );
  }

  // ACTIVE / WITHOUT_STANDING: offer a director withdrawal, and a move to a new
  // device for a pair whose device has died.
  return (
    <div className="flex flex-col gap-3">
      <MoveDevice seat={entry.seat} />
      <WithoutStandingButton entry={entry} />
      <WithdrawButton seat={entry.seat} />
    </div>
  );
}

/**
 * Mark a playing pair "without standing" (it plays on but isn't ranked, EBU
 * §2.4.9), or restore it. Both are plain standing changes with no round or
 * treatment, so a confirm is all that is needed.
 */
function WithoutStandingButton({ entry }: { entry: RosterEntry }) {
  const { onChangeStanding } = useRoster();
  const restoring = entry.status === "WITHOUT_STANDING";
  return (
    <ConfirmAction
      label={restoring ? "Restore standing" : "Mark without standing"}
      confirm={
        restoring
          ? "Rank this pair again?"
          : "Mark without standing? They'll play on but won't be ranked."
      }
      run={() =>
        onChangeStanding(
          entry.seat,
          restoring ? { standing: "ACTIVE" } : { standing: "WITHOUT_STANDING" },
        )
      }
    />
  );
}

/** A director "Withdraw this pair" button with a confirm + error surface. */
function WithdrawButton({ seat }: { seat: string }) {
  const { onWithdraw } = useRoster();
  return (
    <ConfirmAction
      label="Withdraw this pair"
      confirm="Withdraw? They won't play any more boards from the round they're on."
      danger
      run={() => onWithdraw(seat)}
    />
  );
}

/**
 * "Reinstate on a device": reveals a REINSTATE code. The returning pair's
 * device claims it, which reinstates the pair with that device's fresh token —
 * there is no server-side undo, so the token never lingers.
 */
function Reinstate({ seat }: { seat: string }) {
  const { renderReinstatePanel } = useRoster();
  return (
    <RevealCodePanel
      buttonLabel="Reinstate on a device"
      variant="primary"
      instructions={
        <>
          On the returning pair&rsquo;s device, enter this code to bring them
          back in.
        </>
      }

      renderPanel={() => renderReinstatePanel(seat)}
    />
  );
}

/**
 * "Move to a new device", for a pair whose device has died (they cannot start
 * "Change device" themselves). Claiming the code moves the seat to the new
 * device and signs the old one out; unlike withdraw + reinstate, nothing is
 * marked as missed. Hidden when the container cannot mint the code.
 */
function MoveDevice({ seat }: { seat: string }) {
  const { renderMoveDevicePanel } = useRoster();
  if (!renderMoveDevicePanel) return null;
  return (
    <RevealCodePanel
      buttonLabel="Move to a new device"
      variant="secondary"
      instructions="Device lost or broken? Give this code to the pair to enter on their new device."

      renderPanel={() => renderMoveDevicePanel(seat)}
    />
  );
}
