import { GameFormat, GameType, ScoringType } from "@/model/game-types";
import { SelectedMovement } from "@/model/selected-movement";

/**
 * The scoring/export format a game runs under — the cross-cutting answer to
 * "how is this event scored and exported", derived from the game type, the
 * scoring type, and the selected movement together.
 *
 * - PAIRS_BOARD: an ordinary pairs event (MP / Butler / Cross-IMP), ranked by
 *   pooling every table's result on a board.
 * - SWISS_PAIRS_VP: a Swiss Pairs event, ranked on per-round Victory Points.
 * - TEAMS_VP: a teams event ranked on per-round Victory Points, converting each
 *   match's IMP margin to VP on the WBF scale. The default for any teams
 *   movement (Swiss Teams, American Whist or a stored teams movement) whose
 *   scoring type does not pick
 *   another method. Chosen when a teams game's scoring type is "IMP_VP".
 * - TEAMS_IMP_AGG: a teams event ranked on aggregate (total net) IMPs — the raw
 *   sum of each match's IMP margin across all boards, with NO conversion to
 *   Victory Points. Chosen when a teams game's scoring type is "IMP".
 * - TEAMS_BAM: a teams event scored Board-a-Match (each board a win/tie/loss on
 *   a 0/0.5/1 scale), ranked on total boards won. Chosen when a teams game's
 *   scoring type is "BAM"; orthogonal to the movement (any teams movement can).
 * - TEAMS_PAB: a teams event scored Point-a-Board — identical to BAM but on a
 *   0/1/2 scale. Chosen when a teams game's scoring type is "PAB".
 */
export type ScoringFormat =
  | "PAIRS_BOARD"
  | "SWISS_PAIRS_VP"
  | "TEAMS_VP"
  | "TEAMS_IMP_AGG"
  | "TEAMS_BAM"
  | "TEAMS_PAB";

/**
 * How a Swiss Pairs game derives its per-round Victory Points, or null when the
 * game is not a Swiss Pairs VP game (any non-Swiss movement, or a Swiss Pairs
 * game whose scoring method has no VP mapping). "XIMP" converts each pair's
 * per-round cross-IMP (Butler) total against the field; "MP" converts each
 * round's field matchpoint percentage. (Swiss Pairs is scored by matchpoints or
 * cross-IMP only — head-to-head IMP is a teams method.)
 */
/** Whether a scoring format ranks teams rather than pairs. */
export function isTeamsScoringFormat(format: ScoringFormat): boolean {
  return (
    format === "TEAMS_VP" ||
    format === "TEAMS_IMP_AGG" ||
    format === "TEAMS_BAM" ||
    format === "TEAMS_PAB"
  );
}
/**
 * Whether design §11's late-arrival, withdrawal and absence rules apply: a
 * standard pairs event. Swiss events and teams events handle a missing pair
 * their own way.
 */
export function usesPairsAbsenceRules(game: {
  gameType: GameType;
  eventFormat: GameFormat;
}): boolean {
  return game.gameType === "PAIRS" && game.eventFormat !== "SWISS";
}
export type SwissVpMode = "XIMP" | "MP" | null;

/**
 * The full classification of a game's event format, plus the scoring type and
 * (for Swiss Pairs) the VP sub-mode.
 */
export interface EventClassification {
  format: ScoringFormat;
  scoringType: ScoringType;
  /** Only meaningful for SWISS_PAIRS_VP; null for every other format. */
  swissVpMode: SwissVpMode;
}

/**
 * The single place the app classifies a game's scoring/export format.
 *
 * Cross-cutting consumers that must route on the format (the leaderboard
 * scorer and the USEBIO exporter) call this rather than re-deriving the
 * `gameType` + `movement.source` (+ `scoringType`) combination themselves.
 *
 * Note: movement-specific modules (rehydration, sit-out handling, the live
 * draw services, `selectedMovementsEqual`, and the setup hooks) still narrow on
 * `selected.source` locally — that is legitimate discriminated-union narrowing
 * against a movement they already hold, not the cross-cutting format question
 * this function answers.
 *
 * The rules preserve the behaviour these consumers had before this classifier
 * existed:
 * - A Teams game whose movement is a teams movement (Swiss Teams, Teams Round
 *   Robin or a stored teams movement) is TEAMS_VP. (A TEAMS game type alone does not imply the teams
 *   format — the movement must also be one of those.)
 * - Any Swiss (Pairs) movement is SWISS_PAIRS_VP; its `swissVpMode` is the
 *   scoring type when that maps to a VP method (IMP or MP), else null. A Swiss
 *   movement with an unmapped scoring type therefore still classifies as
 *   SWISS_PAIRS_VP with a null mode, letting the leaderboard fall back to the
 *   board-pooled overall exactly as before.
 * - Everything else is PAIRS_BOARD.
 */
/**
 * Whether a selected movement is a teams movement (scored by the shared teams
 * scorer). Swiss Teams, American Whist, Circulation, Thurner, Stagger, a
 * head-to-head and a stored teams movement all qualify — they differ only in how the schedule is produced (live draw,
 * generated or stored), not in how they are scored.
 */
export function isTeamsMovement(movement: SelectedMovement | null): boolean {
  return (
    movement?.source === "SWISS_TEAMS" ||
    movement?.source === "AMERICAN_WHIST_TEAMS" ||
    movement?.source === "CIRCULATION_TEAMS" ||
    movement?.source === "THURNER_TEAMS" ||
    movement?.source === "STAGGER_TEAMS" ||
    movement?.source === "HEAD_TO_HEAD_TEAMS" ||
    movement?.source === "TEAMS_SPEC"
  );
}

/**
 * Whether a movement is a Swiss draw-as-you-go movement (Swiss Pairs or Swiss
 * Teams) — one whose later rounds are not fixed up front but drawn from the
 * current standings between rounds. An American Whist or stored teams movement
 * is NOT Swiss: its whole schedule is known in advance. Used to decide, among other things, that the
 * session timer must wait for the director to draw each round rather than
 * auto-advancing through a move gap.
 */
export function isSwissMovement(movement: SelectedMovement | null): boolean {
  return movement?.source === "SWISS" || movement?.source === "SWISS_TEAMS";
}

/**
 * Whether a pairs game is a **two-winner** movement — one where North/South and
 * East/West never swap seats, so the two directions form separate fields with
 * their own winners (a standard Mitchell). Such an event is ranked as two
 * independent leaderboards (an NS ranking and an EW ranking) rather than one
 * pooled ranking.
 *
 * A one-winner movement (Howell, or an arrow-switched Mitchell where some
 * rounds swap NS/EW so everyone competes in a single field) and any teams game
 * are NOT two-winner.
 *
 * Currently only detected for generated MITCHELL movements (no arrow switch);
 * SPEC (movement-library) movements don't yet surface a winner count, so they
 * are treated as one-winner until that is plumbed through.
 */
export function isTwoWinnerPairs(
  gameType: GameType,
  movement: SelectedMovement | null,
): boolean {
  if (gameType !== "PAIRS") return false;
  if (movement?.source !== "MITCHELL") return false;
  // Any arrow-switched round mixes the two directions into a single field,
  // collapsing the event to one winner.
  return !movement.mitchell.arrowSwitchRounds;
}

export function classifyEvent(
  gameType: GameType,
  scoringType: ScoringType,
  movement: SelectedMovement | null,
): EventClassification {
  if (gameType === "TEAMS" && isTeamsMovement(movement)) {
    // The teams scoring method is orthogonal to the movement, so every teams
    // movement honours it:
    //  - BAM / PAB rank on boards won (board-comparison);
    //  - IMP ranks on aggregate (total net) IMPs, no VP conversion;
    //  - IMP_VP (and any other/legacy value) ranks on per-round Victory Points.
    const format =
      scoringType === "BAM"
        ? "TEAMS_BAM"
        : scoringType === "PAB"
          ? "TEAMS_PAB"
          : scoringType === "IMP"
            ? "TEAMS_IMP_AGG"
            : "TEAMS_VP";
    return { format, scoringType, swissVpMode: null };
  }

  if (movement?.source === "SWISS") {
    // Swiss Pairs derive per-round VP from either matchpoint percentage (MP) or
    // cross-IMP (Butler, "XIMP"). Any other scoring type has no Swiss Pairs VP
    // mapping, so the leaderboard falls back to the board-pooled overall.
    const swissVpMode: SwissVpMode =
      scoringType === "XIMP" ? "XIMP" : scoringType === "MP" ? "MP" : null;
    return { format: "SWISS_PAIRS_VP", scoringType, swissVpMode };
  }

  return { format: "PAIRS_BOARD", scoringType, swissVpMode: null };
}
