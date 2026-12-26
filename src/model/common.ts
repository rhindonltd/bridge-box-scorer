// Regex
const CARD_REGEX = /^[SHDC][AKQJT98765432]$/;

// Consts
export const Directions = ["N", "E", "S", "W"] as const;
export const PairDirections = ["NS", "EW"] as const;
export const Ranks = [
  "A",
  "K",
  "Q",
  "J",
  "T",
  "9",
  "8",
  "7",
  "6",
  "5",
  "4",
  "3",
  "2",
] as const;
export const Suits = ["S", "H", "D", "C"] as const;
export const SuitMap: Record<Suit, string> = {
  S: "♠",
  H: "♥",
  D: "♦",
  C: "♣",
} as const;

// Types
export type Direction = (typeof Directions)[number];
export type PairDirection = (typeof PairDirections)[number];
export type Rank = (typeof Ranks)[number];
export type Suit = (typeof Suits)[number];
export type Card = `${Suit}${Rank}`;

/** The card a suit and rank make, or null until both have been chosen. */
export function cardOf(
  suit: Suit | null | undefined,
  rank: Rank | null | undefined,
): Card | null {
  return suit && rank ? `${suit}${rank}` : null;
}

// Helper functions
export function parseCard(code: string): { rank: Rank; suit: Suit } {
  if (!isCard(code)) {
    throw new Error(`Invalid card: ${code}`);
  }

  return {
    suit: code[0] as Suit,
    rank: code[1] as Rank,
  };
}

export function isCard(value: string): value is Card {
  return CARD_REGEX.test(value);
}

/**
 * A full deal is the four hands, one per compass direction. Each hand is a list
 * of {@link Card} codes (suit-first, e.g. "SA", "HT"). See `@/model/deal` for
 * the PBN codec and completeness validation.
 */
export type Deal = Record<Direction, Card[]>;
