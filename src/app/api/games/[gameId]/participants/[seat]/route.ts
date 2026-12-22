import { withDirectorEditRoute } from "@/lib/api/director-route";
import { success } from "@/lib/api/success";
import { ClientError, respondToActionError } from "@/lib/api/client-error";
import { deleteParticipant } from "@/db/games/actions/delete-participant";
import { isGameStarted } from "@/db/games/queries/is-game-started";
import { broadcastParticipants } from "@/socket/broadcast/participant-broadcast";
import { broadcastLeaderboardChanged } from "@/socket/handlers/results/broadcast-results";
import { getIO } from "@/socket/websocket";
import { Rooms } from "@/socket/rooms";
import { SocketEvents } from "@/socket/socket-events";
import { isPairSeat, type Seat } from "@/model/participants";

/**
 * Extract the `[seat]` path segment from a participants route URL, i.e. the
 * segment immediately after `/participants/`. Returns null when absent.
 */
function seatFromUrl(url: string): string | null {
  const parts = new URL(url).pathname.split("/").filter(Boolean);
  const idx = parts.lastIndexOf("participants");
  if (idx === -1) return null;
  const seat = parts[idx + 1];
  return seat ? decodeURIComponent(seat) : null;
}

/**
 * DELETE /api/games/[gameId]/participants/[seat] — evict (remove) the pair
 * seated at `seat` (director-only). Broadcasts the updated participant list.
 */
export const DELETE = withDirectorEditRoute(async ({ gameId, req }) => {
  const seat = seatFromUrl(req.url);

  try {
    if (!seat || !isPairSeat(seat as Seat)) {
      // A malformed seat is a caller error, not a server fault.
      throw new ClientError("Invalid seat");
    }

    // Eviction hard-deletes the participant (and its player rows). Once the
    // game has started, the pair owns board rows (and a matches FK), so a hard
    // delete would orphan them. Removing a seated pair mid-game is a WITHDRAWAL
    // (a scored event — see docs/design/withdrawals-late-arrivals.md), not an
    // eviction. Block it here, mirroring the player `leave-table` post-start
    // guard; the withdrawal flow will supersede this path.
    if (await isGameStarted(gameId)) {
      throw new ClientError(
        "The game has already started; a seated pair can no longer be evicted.",
      );
    }

    await deleteParticipant(gameId, seat as Seat);
    await broadcastParticipants(gameId);
    const io = getIO();
    // Tell the evicted device (on its waiting screen) it has lost its seat. It
    // is not in any seat room, so this goes to the whole game room and each
    // device checks whether the seat is its own.
    io?.to(Rooms.game(gameId)).emit(SocketEvents.SEAT_EVICTED, {
      gameId,
      seat,
    });
    // The leaderboard lists the seated field from the start, so an evicted pair
    // must drop off it live too — not only after a refresh. (Occupancy-gated
    // inside, and a no-op when no socket server is available.)
    if (io) await broadcastLeaderboardChanged(io, gameId);
  } catch (err) {
    return respondToActionError(
      err,
      `Failed to evict participant at seat ${seat} in game ${gameId}:`,
    );
  }

  return success({});
});
