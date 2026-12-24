import type { XimpLine } from "@/modules/scoring";
import {
  ScoreTable,
  contractCell,
  numberCell,
  textCell,
} from "@/modules/results-views/table/score-table";
import type { PerBoardView } from "@/modules/results-views/view-types";
import { nsScoreCell, travellerRows } from "./traveller-rows";
import { pairLabel } from "@/model/pair-label";

type XimpScoredLines = XimpLine[];

const crossImpsView: PerBoardView<XimpScoredLines> = {
  id: "cross-imps",
  label: "X-IMP",
  toTable(lines, options): ScoreTable {
    const hide = options?.hideSection ?? false;
    const rows = travellerRows(lines, (l) => l.nsCrossImps);

    return {
      columns: [
        { label: "NS" },
        { label: "EW" },
        { label: "Contract" },
        { label: "NS Score" },
        { label: "NS X-IMP" },
        { label: "EW X-IMP" },
      ],
      rows: rows.map((row) => ({
        highlightIds: [row.nsId, row.ewId],
        cells: [
          textCell(pairLabel(row.nsId, hide)),
          textCell(pairLabel(row.ewId, hide)),
          contractCell(row.outcome),
          nsScoreCell(row.score),
          numberCell(row.nsCrossImps, 2),
          numberCell(row.ewCrossImps, 2),
        ],
      })),
    };
  },
};

/** The traveller views for this scoring, the default first. */
export const ximpTravellerViews: PerBoardView<XimpScoredLines>[] = [
  crossImpsView,
];
