import {
  isPlayedContractCode,
  parsePlayedContract,
  type ParsedContract,
  type PlayedContractCode,
} from "@/model/result";
import {
  parseAdjustedScore,
  parseWeightedScore,
  type WeightedComponent,
} from "@/model/adjusted-score";
import {
  parseRemovedTeamsBoard,
  type TeamsRemovalFault,
} from "@/model/teams-removed-board";
import { parseVoidMatch, type VoidCause } from "@/model/teams-match-void";
import { parsePairVoid, type PairsVoidCause } from "@/model/pairs-match-void";

/**
 * What a stored board result means: the one place that reads the result
 * strings a board can hold (`confirmedResult` / `directorOverrideResult`).
 *
 * - `played`        a contract and its result, e.g. `3NTN=`, `4SXE-2`
 * - `passedOut`     `PO`
 * - `notPlayed`     `NP`
 * - `adjusted`      an artificial adjusted score, `A60/40` (or `AVE`, `AVE+`,
 *                   `AVE-`), as percentages to each side
 * - `weighted`      a weighted assigned score, `W80*3NTN=;20*3NTN+1`
 * - `teamsRemoved`  a teams board removed from the match, `TRM:<fault>`
 * - `teamsVoid`     a teams match voided, `VOID:<cause>`
 * - `pairsVoid`     a Swiss Pairs match voided, `VOIDP:<cause>`
 * - `unknown`       anything else (nothing a writer produces)
 *
 * Each format is still defined by its own module (`result`, `adjusted-score`,
 * `teams-removed-board`, …); this only decides which one a string is. A
 * removal or void token is only honoured on a board with the matching status,
 * which is the scorer's concern, not the decoder's.
 */
export type DecodedOutcome =
  | { kind: "played"; code: PlayedContractCode; contract: ParsedContract }
  | { kind: "passedOut" }
  | { kind: "notPlayed" }
  | { kind: "adjusted"; ns: number; ew: number }
  | { kind: "weighted"; components: WeightedComponent[] }
  | { kind: "teamsRemoved"; fault: TeamsRemovalFault }
  | { kind: "teamsVoid"; cause: VoidCause }
  | { kind: "pairsVoid"; cause: PairsVoidCause }
  | { kind: "unknown" };

/** Decode a stored board result. See {@link DecodedOutcome}. */
export function decodeOutcome(outcome: string): DecodedOutcome {
  if (outcome === "PO") return { kind: "passedOut" };
  if (outcome === "NP") return { kind: "notPlayed" };
  if (isPlayedContractCode(outcome)) {
    return {
      kind: "played",
      code: outcome,
      contract: parsePlayedContract(outcome),
    };
  }
  const adjusted = parseAdjustedScore(outcome);
  if (adjusted) return { kind: "adjusted", ...adjusted };
  const components = parseWeightedScore(outcome);
  if (components) return { kind: "weighted", components };
  const fault = parseRemovedTeamsBoard(outcome);
  if (fault) return { kind: "teamsRemoved", fault };
  const cause = parseVoidMatch(outcome);
  if (cause) return { kind: "teamsVoid", cause };
  const pairsCause = parsePairVoid(outcome);
  if (pairsCause) return { kind: "pairsVoid", cause: pairsCause };
  return { kind: "unknown" };
}
