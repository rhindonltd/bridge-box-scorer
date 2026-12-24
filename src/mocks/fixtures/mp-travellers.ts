import { PairTraveller } from "@/model/traveller";

export const mpBoard1 = {
  type: "PAIR",
  mode: "PAIR",
  board: 1,
  section: crypto.randomUUID(),
  lines: [
    {
      nsId: "1",
      ewId: "2",
      outcome: "3NTW+1",
    },
    {
      nsId: "3",
      ewId: "4",
      outcome: "6HE-1",
    },
    {
      nsId: "5",
      ewId: "6",
      outcome: "6CE+1",
    },
    {
      nsId: "7",
      ewId: "8",
      outcome: "3NTW+4",
    },
    {
      nsId: "9",
      ewId: "10",
      outcome: "6CE+1",
    },
  ],
} as PairTraveller;

/**
 * Board 1 with a director's adjusted score (60% / 40%), a weighted score and a
 * table still to play, beside three played results. The adjusted and weighted
 * lines count in the field and are shown on the traveller; the unplayed one is
 * not.
 */
export const mpBoardWithAssigned = {
  type: "PAIR",
  mode: "PAIR",
  board: 1,
  section: crypto.randomUUID(),
  lines: [
    { nsId: "1", ewId: "2", outcome: "3NTW+1" },
    { nsId: "3", ewId: "4", outcome: "6HE-1" },
    { nsId: "5", ewId: "6", outcome: "A60/40" },
    { nsId: "7", ewId: "8", outcome: "3NTW+4" },
    { nsId: "9", ewId: "10", outcome: "W50*6HE-1;50*3NTW+1" },
    { nsId: "11", ewId: "12", outcome: "NP" },
  ],
} as PairTraveller;
