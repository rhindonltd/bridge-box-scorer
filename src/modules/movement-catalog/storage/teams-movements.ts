import {
  MovementFileEntry,
  parseHeader,
  buildTables,
  buildMovementBase,
  parsePairsRounds,
} from "@/modules/movement-catalog/shared";
import { splitLinesOfFile } from "./movement-file";
import { normaliseTeamsTables } from "@/modules/movement-catalog/teams/teams-library";
import { Table } from "@/model/movement";

// ---- Generator ----

export const generateTeamsMovements = (): MovementFileEntry[] =>
  splitLinesOfFile("TSMovements.txt")
    .filter((lines) => lines.length >= 2)
    .map((lines) => {
      const header = parseHeader(lines);

      // Rows are tables; put them in team order so table T is team T's home.
      const tables: Table[] = normaliseTeamsTables(
        buildTables(lines, parsePairsRounds(header.defaultBoardsPerSet)),
      );

      return buildMovementBase(header, tables);
    });
