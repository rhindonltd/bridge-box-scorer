import { NextResponse } from "next/server";
import { findGameById } from "@/db/game-index/queries/find-game-by-id";
import { findClub } from "@/db/system/queries/find-club";
import { generateUsebio } from "@/services/export/usebio-service";
import { withDirectorRoute } from "@/lib/api/director-route";
import { requireFinalisedGuard } from "@/lib/api/finalised-guard";
import { failure } from "@/lib/api/failure";

/**
 * GET /api/games/[gameId]/usebio — download this game's USEBIO XML.
 * Director-only, because the file carries every player's EBU number, which is
 * never shown to players. Available once the game is finalised (403 before).
 * The EBU tournament level (which fixes the masterpoint/charge EVENT fields)
 * is the one saved on the game, and downloading never writes anything.
 */
export const GET = withDirectorRoute(async ({ db, gameId }) => {
  const game = await findGameById(gameId);
  if (!game) {
    return failure("Game not found.", 404);
  }

  const notFinalised = await requireFinalisedGuard(gameId);
  if (notFinalised) return notFinalised;

  const club = await findClub();
  if (!club) {
    return failure(
      "Club info not configured. Set the club name and EBU number in Settings → EBU.",
    );
  }

  const xml = await generateUsebio(db, game, club, game.tournamentLevel);

  // Return as downloadable XML file
  const filename = `${game.eventName.replace(/[^a-zA-Z0-9]/g, "_")}_${game.eventDate.split("T")[0]}.xml`;
  return new NextResponse(xml, {
    headers: {
      "Content-Type": "application/xml",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
});
