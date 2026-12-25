import {
  MovementFileEntry,
  parseHeader,
  buildTables,
  buildMovementBase,
  parsePairsRounds,
} from "@/modules/movement-catalog/shared";
import { splitLinesOfFile } from "./movement-file";
import { Table } from "@/model/movement";

// ---- Generator ----

export const generatePairsMovements = (): MovementFileEntry[] =>
  splitLinesOfFile("PSMovements.txt")
    .filter((lines) => lines.length >= 2)
    .map((lines) => {
      const header = parseHeader(lines);

      const tables: Table[] = buildTables(
        lines,
        parsePairsRounds(header.defaultBoardsPerSet),
      );

      return buildMovementBase(header, tables);
    });
