/**
 * Rulings: every rewrite of results that happens before scoring — who a board
 * is credited to, which results the director has changed, and who is left out
 * of the ranking — plus who holds a seat after a §2.4.7 handover (the
 * handover rules and the ranked / device / merged-line occupant picks).
 * Pure and browser-safe; depends only on the kernel (`@/model`). See
 * README.md in this folder.
 */

export { applyRulings, appliesPairsAbsences } from "./apply-rulings";

export { ruledBoardInstances } from "./board-instances";

export { applySeatSwaps } from "./seat-swap";
export { isAbsentRow } from "./absence";
export { isResolvedRow } from "./resolution";
export {
  arrivalAnchorOf,
  mergedLineOf,
  occupancyCoversBoard,
  oneLineSecondaryByAnchorId,
  primaryOccupancyIds,
  rankedOf,
  splitSeatSecondaryOccupants,
} from "./occupants";
export {
  chooseHandover,
  MAX_PAIRS_PER_TEAM,
  newPairBoards,
  returningPairBoards,
  teamHandoverRejection,
} from "./handover";
