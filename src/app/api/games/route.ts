import { z } from "zod";

import { withBasicRoute } from "@/lib/api/basic-route";
import { ClientError, respondToActionError } from "@/lib/api/client-error";
import {
  GameTypes,
  GameFormats,
  ScoringTypes,
  defaultScoringTypeFor,
  isScoringTypeFor,
} from "@/model/game-types";
import { createGame } from "@/services/create-game-service";
import { broadcastJoinableGames } from "@/socket/broadcast/joinable-broadcast";
import { NextResponse } from "next/server";
import { DATE_ONLY_PATTERN } from "@/model/event-date";

const bodySchema = z.object({
  eventName: z.string().min(1),
  director: z.string().nullish(),
  gameType: z.enum(GameTypes),
  eventFormat: z.enum(GameFormats).optional(),
  scoringType: z.enum(ScoringTypes).optional(),
  sectionName: z.string(),
  // Date-only, as every list and export reads it. Not checked against today:
  // the appliance and the director's device may disagree about the date.
  eventDate: z.string().regex(DATE_ONLY_PATTERN),
  tables: z.number().int().min(1),
  leadCardRequired: z.boolean().optional(),
  handEntryEnabled: z.boolean().optional(),
  bridgewebsEventId: z.string().nullish(),
});

/**
 * POST /api/games — create a new game. No auth: anyone can create a game and
 * automatically becomes its director. Provisions the per-game database, creates
 * a director login session, and returns the game plus the director token (which
 * the client stores). All or nothing: a failure part-way leaves no game behind.
 * Broadcasts the updated joinable-games list to all clients. Returns 201
 * Created.
 */
export const POST = withBasicRoute(async ({ req, log }) => {
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));

  try {
    if (!parsed.success) {
      throw new ClientError("Invalid game details");
    }

    // Teams scoring (IMP, BAM, Point-a-Board) cannot score a pairs game, and
    // matchpoints cannot score a teams game. With no scoring given, the game
    // gets its type's default, as the create form chooses.
    const { gameType, eventFormat } = parsed.data;
    const scoringType =
      parsed.data.scoringType ?? defaultScoringTypeFor(gameType, eventFormat);
    if (!isScoringTypeFor(gameType, scoringType)) {
      throw new ClientError(
        `A ${gameType === "PAIRS" ? "pairs" : "teams"} game cannot be scored by ${scoringType}`,
      );
    }
    const { game, directorToken } = await createGame(
      { ...parsed.data, scoringType },
      log,
    );
    // The game exists now. Failing to tell the other devices must not report
    // the create as failed: the director would make it again, and their lists
    // refresh on their next load anyway.
    try {
      await broadcastJoinableGames();
    } catch (err) {
      log.warn({ err, gameId: game.gameId }, "Could not announce the new game");
    }
    return NextResponse.json(
      { success: true, result: { game, directorToken } },
      { status: 201 },
    );
  } catch (err) {
    return respondToActionError(err, "Failed to create game:");
  }
});
