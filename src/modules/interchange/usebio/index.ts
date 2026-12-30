/**
 * interchange, USEBIO entry (see ../README.md).
 *
 * Writes USEBIO 1.2 results files. It lays results out and computes none of
 * them: every score, ranking and Victory Point it writes is passed in by the
 * caller. Server-side only, because the XML library does not load in the
 * browser; the PBN half of the module is the browser-safe main entry.
 */

export { generateUsebioXml } from "./generate-usebio";
export type {
  UsebioBoardComparisonTeamsData,
  UsebioPairsData,
  UsebioSwissPairsData,
  UsebioSwissTeamsData,
} from "./usebio-types";
export { type TeamOccupancy } from "./team-pairing";
export {
  buildUsebioData,
  type UsebioField,
  type UsebioRosterPair,
} from "./assemble-usebio";
