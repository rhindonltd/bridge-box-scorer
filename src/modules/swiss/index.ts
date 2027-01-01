/**
 * Swiss: the round-by-round draw for Swiss Pairs and Swiss Teams — the draw
 * engines, director edits and advisories, the round-1 layout, board ranges,
 * pair id encoding, the history the draw is built from, turning a drawn round
 * into a plan, and EBU §3.5 mismatch detection. Pure and browser-safe; depends
 * only on the kernel (`@/model`). See README.md in this folder.
 *
 * Everything outside `src/modules/swiss` imports from here, never from the
 * module's internal files.
 */

/* ---------- Pairs: engine, edits, advisories ---------- */
export {
  drawSwissRound,
  evaluateSwissSeating,
  reassignBye,
  rehydrateAdvisoryInputs,
  serializeAdvisoryInputs,
  swapPairs,
  swissPairHomeSeat,
  swissPairIdFromHomeSeat,
  type SerializableAdvisoryInputs,
  type SwissDrawInput,
  type SwissHalfMatchSeating,
  type SwissPairId,
  type SwissSeating,
} from "./pairs/swiss-pairing";

/* ---------- Pairs: ids, history, draw input, plan ---------- */
export {
  swissPairIdFromParticipant,
  swissPairMovementId,
} from "./pairs/pair-ids";
export { swissPairsHistory, type SwissBoardHistory } from "./pairs/history";
export {
  committedRoundNeedsBoards,
  swissCommittedRound,
  type SwissCommittedRound,
} from "./pairs/committed-round";
export {
  isValidHalfMatchCommit,
  pairsDrawInput,
  seatedSwissPairIds,
  swissPairsField,
  type RankedSwissPair,
  type SwissPairsDrawSpec,
} from "./pairs/draw-input";
export {
  swissHalfMatchToMaterializable,
  swissRoundToMaterializable,
  type SwissHalfMatchMaterialization,
} from "./pairs/plan-round";

/* ---------- Teams: engine, edits, advisories ---------- */
export {
  drawSwissTeamsRound,
  evaluateSwissTeamsRound,
  swapTeams,
  teamOpponentKey,
  type OddHandling,
  type OddRoundResolution,
  type SerializableTeamsAdvisoryInputs,
  type SwissTeamsRound,
  type TeamsTriple,
} from "./teams/swiss-teams-pairing";

/* ---------- Teams: history, draw input, plan ---------- */
export {
  swissTeamsCommittedRound,
  swissTeamsHistory,
  teamTableOf,
  type SwissTeamsCommittedRound,
  type SwissTeamsHistory,
} from "./teams/history";
export {
  isStructurallyValidTeamsRound,
  resolveTeamsOddRound,
  swissTeamsField,
  type RankedSwissTeam,
} from "./teams/draw-input";
export {
  swissTeamsRoundOneSeed,
  swissTeamsRoundToMaterializable,
  tripleBoardSets,
} from "./teams/plan-round";

/* ---------- Drawing the next round ---------- */
export {
  isSwissRoundFinal,
  nextSwissDrawRound,
  PAIRS_ROUND_COMPLETION,
  swissTeamsOddFieldRejection,
  TEAMS_ROUND_COMPLETION,
  type RoundCompletionPolicy,
  type SwissDrawGateRejection,
} from "./draw-gate";

/* ---------- Round 1 (the start) ---------- */
export {
  swissHomeAnchors,
  swissPairsRoundOnePlan,
  swissRoundOneIsHalfMatch,
  swissRoundOneLayout,
} from "./pairs/round-one";
export { swissTeamsRoundOnePlan } from "./teams/round-one";

/* ---------- Shared ---------- */
export { swissHalfMatchBoardSplit, swissRoundBoardRange } from "./board-ranges";
export type { SwissStandingEntry } from "./swiss-standings";
export {
  decodeStandingsOrder,
  decodeVpById,
  pairLeaderboardDecoder,
  teamLeaderboardDecoder,
} from "./standings-decode";
export {
  detectSwissPairsMismatches,
  detectSwissTeamsMismatches,
  ruledMismatches,
  teamsRoundToAssess,
  type PairsRoundReplay,
  type RuledMismatch,
  type SectionMismatchCandidate,
  type TeamsRoundReplay,
} from "./detection/replay";
