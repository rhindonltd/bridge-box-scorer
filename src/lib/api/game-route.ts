import { NextResponse } from "next/server";
import { z } from "zod";
import type { Logger } from "pino";
import { Db, getDb } from "@/db/games";
import { parseJsonBody, type BodyOptions } from "@/lib/api/body";
import { failure } from "@/lib/api/failure";
import { runRoute } from "@/lib/api/route-core";

const boardNumberSchema = z.coerce.number().int().min(1);

export type RouteParams = {
  gameId: string;
  boardNumber?: string;
  seat?: string;
  section?: string;
};

export type GameRouteContext<TBody = undefined> = {
  req: Request;
  gameId: string;
  boardNumber: number | null;
  seat: string | null;
  section: string | null;
  db: Db;
  /** The parsed request body when the route declared a `bodySchema`. */
  body: TBody;
  /** Request-scoped logger bound to this request's correlation id. */
  log: Logger;
};

/** What a game route's `bodySchema` option accepts (see {@link BodyOptions}). */
export type GameRouteOptions<TBody> = BodyOptions<TBody>;

/**
 * Wrapper for routes about one game (`/api/games/[gameId]/...`). Checks the
 * board number when the route has one (400 when it isn't a positive whole
 * number), validates the JSON body when the route declared a `bodySchema`
 * (400 when it is missing, malformed or fails the schema), and opens the
 * game's database (404 when the game doesn't exist). See {@link runRoute} for
 * the correlation id and the 500 safety net.
 */
export function withGameRoute<TBody = undefined>(
  handler: (context: GameRouteContext<TBody>) => Promise<NextResponse>,
  options: GameRouteOptions<TBody> = {},
) {
  return (req: Request, { params }: { params: Promise<RouteParams> }) => {
    let gameId: string | undefined;
    return runRoute(
      req,
      "game",
      async (log) => {
        const resolved = await params;
        gameId = resolved.gameId;
        const { boardNumber, seat, section } = resolved;
        let parsedBoardNumber: number | null = null;
        if (boardNumber !== undefined) {
          const result = boardNumberSchema.safeParse(boardNumber);
          if (!result.success) return failure("Invalid board number");
          parsedBoardNumber = result.data;
        }
        const parsed = await parseJsonBody(req, options);
        if (!parsed.ok) return parsed.response;
        const db = getDb(gameId);
        if (!db) return failure("Game not found", 404);
        return handler({
          req,
          gameId,
          boardNumber: parsedBoardNumber,
          seat: seat ?? null,
          section: section ?? null,
          db,
          body: parsed.body,
          log,
        });
      },
      () => ({ gameId }),
    );
  };
}
