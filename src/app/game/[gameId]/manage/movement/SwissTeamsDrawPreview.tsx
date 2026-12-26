"use client";

import { useMemo, useState } from "react";
import type {
  SwissTeamsPreviewAck,
  TeamsMatchEntry,
  TeamsTripleEntry,
} from "@/lib/client/swiss";
import type { NamedTeam } from "@/model/swiss-seating";
import type { TeamId } from "@/model/teams-match-layout";
import {
  evaluateSwissTeamsRound,
  swapTeams,
  teamOpponentKey,
  type SwissTeamsRound,
} from "@/modules/swiss";
import {
  DrawCard,
  DrawChip,
  DrawReviewLayout,
  useSwapPicker,
} from "./SwissDrawReview";

/**
 * Format a Swiss Teams VP total. The EBU discrete scale credits whole-integer
 * VP each round, so a session total is a whole number — show it as such (no
 * forced "2 dp"), trimming any stray fractional part defensively.
 */
function formatVp(total: number): string {
  return Number.isInteger(total) ? String(total) : String(Math.round(total));
}

export interface SwissTeamsDrawPreviewProps {
  preview: SwissTeamsPreviewAck;
  /** True while the commit request is in flight. */
  committing: boolean;
  /** Inline error from a failed commit, if any. */
  error: string | null;
  /** Accept the (possibly edited) round. */
  onConfirm: (
    matches: TeamsMatchEntry[],
    byeTeamId: number | null,
    triple: TeamsTripleEntry | null,
  ) => void;
  onCancel: () => void;
}

/**
 * Full-screen review of a freshly-drawn Swiss Teams round before it is
 * committed. Shows each match as the two teams meeting, the sit-out (bye) team,
 * or the three-way triple, plus a repeat advisory.
 *
 * The director may hand-adjust before accepting: tap two teams to swap their
 * places this round. Wherever one sits — in a match, as the bye, or in the
 * triple — the other takes its place (and vice versa), so a single tap-tap
 * re-pairs matches, changes who sits out, or reshapes the triple. The repeat
 * advisory re-checks live on every edit (the same pure check the server ran)
 * but never blocks — the director can commit an override. OK commits exactly
 * what is shown; Cancel discards it (nothing was written).
 */
export function SwissTeamsDrawPreview({
  preview,
  committing,
  error,
  onConfirm,
  onCancel,
}: SwissTeamsDrawPreviewProps) {
  const { named } = preview;

  // The editable round as plain data. Names are resolved once from the preview
  // (they don't depend on placement), keyed by stable team id.
  const [round, setRound] = useState<SwissTeamsRound>({
    matches: preview.matches.map((m) => ({ ...m })),
    byeTeamId: preview.byeTeamId,
    triple: preview.triple ? { ...preview.triple } : null,
  });
  // Tap two teams to swap their places this round.
  const { selected, pick } = useSwapPicker<TeamId>((first, second) =>
    setRound((r) => swapTeams(r, first, second)),
  );

  // Resolve team id -> display name from the preview's named seating (the
  // initial draw), which covers every team in the field.
  const nameById = useMemo(() => {
    const map = new Map<TeamId, string>();
    const add = (t: NamedTeam) => map.set(t.teamId, t.name);
    for (const m of named.matches) {
      add(m.a);
      add(m.b);
    }
    if (named.bye) add(named.bye);
    if (named.triple) {
      add(named.triple.a);
      add(named.triple.b);
      add(named.triple.c);
    }
    return map;
  }, [named]);
  const teamName = (id: TeamId): string => nameById.get(id) ?? `Team ${id}`;

  // Running VP total per team, from the standings the draw ranked on — shown
  // inline next to each team so there's no separate standings list.
  const totalById = useMemo(
    () => new Map(preview.standings.map((s) => [s.id, s.total])),
    [preview.standings],
  );
  const totalFor = (teamId: TeamId): number | null =>
    totalById.get(teamId) ?? null;

  // Re-evaluate the repeat advisory on every edit. Pure and identical to the
  // server's check; drives both the warning and the per-match highlight.
  const advisories = useMemo(
    () => evaluateSwissTeamsRound(round, preview.advisoryInputs),
    [round, preview.advisoryInputs],
  );
  const repeatKeys = useMemo(
    () => new Set(advisories.repeats),
    [advisories.repeats],
  );

  const chip = (teamId: TeamId) => (
    <TeamChip
      key={teamId}
      teamId={teamId}
      name={teamName(teamId)}
      total={totalFor(teamId)}
      selected={selected === teamId}
      onClick={() => pick(teamId)}
    />
  );

  return (
    <DrawReviewLayout
      testId="swiss-teams-draw-preview"
      roundNumber={preview.roundNumber}
      intro={
        <>
          Review the team matches for round {preview.roundNumber}. Tap two teams
          to swap their places
          {round.byeTeamId != null
            ? " (including the team sitting out)"
            : round.triple != null
              ? " (including the three-way)"
              : ""}
          . Each match is played in two rooms — the away pairs travel to their
          opponents. Each team shows its current total (the order the draw ranks
          on). Nothing is saved until you tap OK.
        </>
      }
      advisories={
        advisories.hadUnavoidableRepeat
          ? "A match repeats an earlier-round opponent. You can swap teams to avoid it or accept it as shown."
          : null
      }
      error={error}
      committing={committing}
      confirmDisabled={advisories.structuralError}
      onCancel={onCancel}
      onConfirm={() => onConfirm(round.matches, round.byeTeamId, round.triple)}
    >
      {round.matches.map((m) => (
        <DrawCard
          key={`${m.a}-${m.b}`}
          testId="teams-match"
          title={
            <>
              Tables {m.a} &amp; {m.b}
            </>
          }
          problem={
            repeatKeys.has(teamOpponentKey(m.a, m.b))
              ? "Repeat — check this match"
              : null
          }
        >
          {chip(m.a)}
          {chip(m.b)}
        </DrawCard>
      ))}

      {round.triple && (
        <div
          className="rounded-xl border border-gray-200 bg-white p-3 shadow-sm"
          data-testid="teams-triple"
        >
          <div className="mb-1 text-sm font-semibold text-gray-500">
            {round.triple.kind === "LONG"
              ? "Three-way (long triple — over two rounds)"
              : "Three-way (short triple)"}
          </div>
          <p className="mb-2 text-xs text-gray-500">
            Three teams play a round-robin of three head-to-head comparisons
            {round.triple.kind === "LONG"
              ? " on full boards, spread across this round and the next."
              : ", each on its own board set within this round."}{" "}
            Tap a team to swap it.
          </p>
          <div className="flex flex-col gap-2">
            {(
              [
                [round.triple.a, round.triple.b],
                [round.triple.b, round.triple.c],
                [round.triple.a, round.triple.c],
              ] as [TeamId, TeamId][]
            ).map(([x, y]) => (
              <div
                key={`${x}-${y}`}
                data-testid="teams-triple-comparison"
                className="grid grid-cols-2 gap-2"
              >
                {chip(x)}
                {chip(y)}
              </div>
            ))}
          </div>
        </div>
      )}

      {round.byeTeamId != null && (
        <div
          className="rounded-xl border border-dashed border-gray-200 bg-gray-50 p-3"
          data-testid="teams-bye"
        >
          <div className="mb-1 text-sm font-semibold text-gray-500">
            Sitting out (bye)
          </div>
          {chip(round.byeTeamId)}
        </div>
      )}
    </DrawReviewLayout>
  );
}

/**
 * A team in the draw: its home table ("Table N", which is also its stable id)
 * and running VP total in the band, its name below. The total is omitted when
 * the team has no leaderboard line yet.
 */
function TeamChip({
  teamId,
  name,
  total,
  selected,
  onClick,
}: {
  teamId: TeamId;
  name: string;
  total: number | null;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <DrawChip
      heading={<>Table {teamId}</>}
      total={total == null ? null : formatVp(total)}
      selected={selected}
      onClick={onClick}
    >
      <span className="text-sm font-semibold text-gray-800">{name}</span>
    </DrawChip>
  );
}
