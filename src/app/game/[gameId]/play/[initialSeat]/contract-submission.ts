import type { ContractEntryInitial } from "@/hooks/use-contract-entry";
import type { Card, Rank, Suit } from "@/model/common";
import { buildPlayedContractCode } from "@/model/build-played-contract-code";
import { parseContract, type ContractCode } from "@/model/contract";
import type { SpecialBoardOutcome } from "@/model/result";

/** What the contract wizard hands back when a player finishes a board. */
export interface WizardResult {
  board: number;
  contract: ContractCode | SpecialBoardOutcome;
  /** Tricks over (made) or under (negative, down) the contract. */
  result: number;
  lead: Card | null;
}

/**
 * A finished wizard entry, in the two forms play needs: the `result` code and
 * `lead` sent to the server, and the `entry` the wizard reopens with if the
 * player backs out of the waiting screen to correct it.
 *
 * Passed out ("PO") and not played ("NP") are sent as they are, with no lead.
 */
export function toSubmission(data: WizardResult): {
  result: string;
  lead: Card | null;
  entry: ContractEntryInitial;
} {
  if (data.contract === "PO" || data.contract === "NP") {
    return {
      result: data.contract,
      lead: null,
      entry: { specialOutcome: data.contract },
    };
  }
  const parsed = parseContract(data.contract);
  const lead = data.lead;
  return {
    result: buildPlayedContractCode(
      parsed.level,
      parsed.suit,
      parsed.doubling,
      parsed.declarer,
      data.result,
    ),
    lead: lead ?? null,
    entry: {
      level: parsed.level,
      suit: parsed.suit,
      declarer: parsed.declarer,
      dbl: parsed.doubling,
      leadSuit: lead ? (lead[0] as Suit) : null,
      leadRank: lead ? (lead.slice(1) as Rank) : null,
      resultMode: data.result < 0 ? "down" : "made",
      resultValue: Math.abs(data.result),
    },
  };
}
