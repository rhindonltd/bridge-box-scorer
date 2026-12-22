import { PairTraveller } from "@/model/traveller";

export const impBoard1 = {
  type: "PAIR",
  mode: "PAIR",
  board: 1,
  section: crypto.randomUUID(),
  lines: [
    {
      nsId: "1:1",
      ewId: "3:2",
      outcome: "2NTN-1",
    },
    {
      nsId: "2:1",
      ewId: "4:2",
      outcome: "2NTN+1",
    },
    {
      nsId: "3:1",
      ewId: "1:2",
      outcome: "1NTN=",
    },
    {
      nsId: "4:1",
      ewId: "2:2",
      outcome: "2DN-1",
    },
  ],
} as PairTraveller;

export const board2 = {
  mode: "PAIR",
  board: 2,
  section: crypto.randomUUID(),
  lines: [
    {
      nsId: "1:1",
      ewId: "3:2",
      outcome: "2HE+1",
    },
    {
      nsId: "2:1",
      ewId: "4:2",
      outcome: "4HW-1",
    },
    {
      nsId: "3:1",
      ewId: "1:2",
      outcome: "3HE=",
    },
    {
      nsId: "4:1",
      ewId: "2:2",
      outcome: "3HE=",
    },
  ],
} as PairTraveller;
