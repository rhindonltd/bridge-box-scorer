import type { ImpLine } from "@/modules/scoring";
import {
  ScoreTable,
  contractCell,
  numberCell,
  textCell,
} from "@/modules/results-views/table/score-table";
import type { PerBoardView } from "@/modules/results-views/view-types";
import { nsScoreCell, travellerRows } from "./traveller-rows";
import { pairLabel } from "@/model/pair-label";

type ImpScoredLines = ImpLine[];

const impView: PerBoardView<ImpScoredLines> = {
  id: "imps",
  label: "IMP",
  toTable(lines, options): ScoreTable {
    const hide = options?.hideSection ?? false;
    const rows = travellerRows(lines, (l) => l.nsImps);

    return {
      columns: [
        { label: "NS" },
        { label: "EW" },
        { label: "Contract" },
        { label: "NS Score" },
        { label: "NS IMP" },
        { label: "EW IMP" },
      ],
      rows: rows.map((row) => ({
        highlightIds: [row.nsId, row.ewId],
        cells: [
          textCell(pairLabel(row.nsId, hide)),
          textCell(pairLabel(row.ewId, hide)),
          contractCell(row.outcome),
          nsScoreCell(row.score),
          numberCell(row.nsImps),
          numberCell(row.ewImps),
        ],
      })),
    };
  },
};

/** The traveller views for this scoring, the default first. */
export const impTravellerViews: PerBoardView<ImpScoredLines>[] = [impView];
