import { z } from "zod";

import { withBasicRoute } from "@/lib/api/basic-route";
import { ClientError, respondToActionError } from "@/lib/api/client-error";
import { GameTypes, GameFormats, ScoringTypes } from "@/model/game-types";
import { createBridgeGame } from "@/db/game-index/actions/create-game";
import { createGameDb } from "@/db/games/actions/create-game";
import { createLoginSession } from "@/db/system/actions/create-login-session";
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
 * the client stores). Broadcasts the updated joinable-games list to all
 * clients. Returns 201 Created.
 */
export const POST = withBasicRoute(async ({ req }) => {
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));

  try {
    if (!parsed.success) {
      throw new ClientError("Invalid game details");
    }

    const bridgeGame = await createBridgeGame(parsed.data);
    await createGameDb(bridgeGame.gameId, bridgeGame.tables);

    // The creator automatically becomes the director for this game.
    const directorToken = crypto.randomUUID();
    await createLoginSession({
      token: directorToken,
      gameId: bridgeGame.gameId,
      role: "DIRECTOR",
    });

    await broadcastJoinableGames();

    return NextResponse.json(
      { success: true, result: { game: bridgeGame, directorToken } },
      { status: 201 },
    );
  } catch (err) {
    return respondToActionError(err, "Failed to create game:");
  }
});
