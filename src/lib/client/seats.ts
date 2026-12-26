import { SocketEvents } from "@/socket/socket-events";
import { emitWithAck } from "@/lib/client/socket";
import { NewParticipant } from "@/model/participants";
import type { CallingTable } from "@/model/director-alert";
import { getDirectorToken } from "@/lib/client/director-token";
import {
  setPlayerToken,
  getPlayerToken,
  clearPlayerToken,
} from "@/lib/client/player-token";

/**
 * A player's seat in a game: taking it, checking this device still holds it,
 * leaving, moving it to another device or handing it over, watching for it
 * being taken over, calling the director and withdrawing.
 */
/**
 * Design §11: withdraw the pair holding `seat` from the event, from the round
 * it is on. Its unplayed boards will not be played; the director decides how
 * they score. Throws the server's message on failure.
 */
export async function withdrawPair(
  gameId: string,
  seat: string,
): Promise<void> {
  await emitWithAck<null>(SocketEvents.WITHDRAW_PAIR, {
    gameId,
    seat,
    token: getPlayerToken(gameId)?.token ?? "",
  });
  // The server rotated the seat's secret away, so this device's token is now
  // dead — clear it so no stale credential lingers. Reinstating mints a fresh
  // code the returning device claims.
  clearPlayerToken(gameId);
}

export async function createParticipant(
  gameId: string,
  newParticipant: NewParticipant,
  teamName?: string,
) {
  const response = await emitWithAck<{ success: boolean; key: string }>(
    SocketEvents.CREATE_PARTICIPANT,
    { gameId, newParticipant, teamName },
  );

  setPlayerToken(gameId, {
    startingPosition: newParticipant.initialSeat,
    token: response.key,
  });
}

/**
 * Ask the server whether THIS device still holds `seat` — i.e. the stored
 * player token still matches the seat's current occupant. Used before a rejoin
 * routes to the play screen, so a stale token (the pair was evicted, or the
 * seat re-seated elsewhere) sends the player back to seat selection instead.
 *
 * Returns false (rather than throwing) on any failure — a missing token, a
 * server/network error, or a genuine "not held" — so the caller treats every
 * uncertain case as "pick a seat again". The secret travels in a header.
 */
export async function verifySeatHeld(
  gameId: string,
  seat: string,
): Promise<boolean> {
  const token = getPlayerToken(gameId)?.token;
  if (!token) return false;

  try {
    const res = await fetch(
      `/api/games/${gameId}/participants/${encodeURIComponent(seat)}/verify`,
      { headers: { "x-player-token": token } },
    );
    if (!res.ok) return false;
    const body = await res.json();
    return body?.result?.held === true;
  } catch {
    return false;
  }
}

/**
 * Leave (vacate) the seat this device holds, before the game starts. Authed by
 * the seat's own token. On success the local player token is cleared so this
 * device no longer claims the seat. Throws the server's message on failure
 * (e.g. the game has already started).
 */
export async function leaveTable(gameId: string, seat: string): Promise<void> {
  await emitWithAck<{ success: boolean }>(SocketEvents.LEAVE_TABLE, {
    gameId,
    seat,
    token: getPlayerToken(gameId)?.token ?? "",
  });

  clearPlayerToken(gameId);
}

/**
 * Mint a short, single-use code that another device can claim to take over this
 * seat. Authed by the seat's own token. Returns the code; throws the server's
 * message on failure.
 *
 * `kind` records what the claim will do: CHANGE_DEVICE (default) — the SAME pair
 * moves to a new device (plain secret rotation, no names); HANDOVER — a
 * DIFFERENT arriving pair takes over, so the claim collects their names;
 * REINSTATE — a withdrawn pair returns on a device, minted by the DIRECTOR
 * (authed with the director token, not a seat token).
 *
 * `byDirector` (CHANGE_DEVICE only) mints the code with the director credential
 * instead of the seat's token: the pair's device has died, so they cannot mint
 * it themselves.
 */
export async function generateSeatTransferCode(
  gameId: string,
  seat: string,
  kind: "CHANGE_DEVICE" | "HANDOVER" | "REINSTATE" = "CHANGE_DEVICE",
  byDirector = false,
): Promise<string> {
  const response = await emitWithAck<{ code: string }>(
    SocketEvents.CREATE_SEAT_TRANSFER,
    {
      gameId,
      seat,
      // A director mint presents no seat token (the director's device holds
      // none for this seat; any token it has is for a different seat).
      token: byDirector ? "" : (getPlayerToken(gameId)?.token ?? ""),
      // A REINSTATE code is minted by the director (the withdrawn pair's device
      // no longer holds a valid token), as is a dead-device move, so they carry
      // the director credential.
      ...(kind === "REINSTATE" || byDirector
        ? { directorToken: getDirectorToken(gameId) ?? "" }
        : {}),
      kind,
    },
  );

  return response.code;
}

/** The arriving real pair for a handover seat-transfer claim. */
export interface SeatTransferRealPair {
  player1: HandoverSameDevicePlayer;
  player2: HandoverSameDevicePlayer;
}

/**
 * Validate a seat-transfer code WITHOUT claiming it, reporting whether its seat
 * is a §2.4.7 handover (held by a stand-in). The claim UI calls this first so
 * it knows whether to collect the arriving pair's names before the real claim.
 * No auth — the code is the credential. Throws the server's message for an
 * invalid / used / expired code.
 */
export async function inspectSeatTransfer(
  code: string,
): Promise<{ gameId: string; seat: string; isHandover: boolean }> {
  return emitWithAck<{ gameId: string; seat: string; isHandover: boolean }>(
    SocketEvents.INSPECT_SEAT_TRANSFER,
    { code },
  );
}

/**
 * Claim a seat-transfer code on a new device. No auth — the code is the
 * credential. On success the seat's secret has been rotated to a fresh token
 * (invalidating the old device); that token is stored locally and the resolved
 * game + seat are returned so the caller can route into play.
 *
 * For a §2.4.7 HANDOVER seat (held by a stand-in), pass the arriving real
 * pair's names as `realPair`: the server runs the handover engine, seating the
 * real pair with this device's new secret (and signing out the stand-in's old
 * device). A plain change-device transfer omits `realPair`.
 *
 * Throws the server's message on failure (invalid/expired/used code, the seat
 * is no longer occupied, or a handover claim missing the arriving names).
 */
export async function claimSeatTransfer(
  code: string,
  realPair?: SeatTransferRealPair,
): Promise<{ gameId: string; seat: string }> {
  const { gameId, seat, token } = await emitWithAck<{
    gameId: string;
    seat: string;
    token: string;
    isHandover: boolean;
  }>(SocketEvents.CLAIM_SEAT_TRANSFER, {
    code,
    ...(realPair ? { realPair } : {}),
  });

  setPlayerToken(gameId, { startingPosition: seat, token });

  return { gameId, seat };
}

/** A player on the arriving real pair for a same-device handover. */
export interface HandoverSameDevicePlayer {
  firstName: string;
  lastName: string;
  nationalId?: string | null;
}

/**
 * EBU §2.4.7 stand-in → real-pair handover, SAME-DEVICE variant (Path 1). The
 * arriving real pair takes over the stand-in's own device: this device proves
 * it owns the seat with its player token, the server runs the handover engine
 * and mints a fresh secret, and we store that secret locally so THIS device
 * keeps playing as the now-primary real pair (the stand-in's old secret is
 * rotated away server-side, so storing the new one is required). No options are
 * entered here — the director sets them later on the "Substitutions" screen.
 * Throws the server's message on failure (e.g. the seat already handed over).
 */
export async function handoverSameDevice(
  gameId: string,
  seat: string,
  realPair: {
    player1: HandoverSameDevicePlayer;
    player2: HandoverSameDevicePlayer;
  },
): Promise<void> {
  const { key } = await emitWithAck<{ key: string }>(
    SocketEvents.HANDOVER_SAME_DEVICE,
    {
      gameId,
      seat,
      token: getPlayerToken(gameId)?.token ?? "",
      realPair,
    },
  );

  // The stand-in's old secret was rotated server-side; keep this device working
  // by storing the real pair's new secret for the same seat.
  setPlayerToken(gameId, { startingPosition: seat, token: key });
}

/**
 * Ask the server whether THIS device still holds `seat`, over the socket, and
 * (if it does) subscribe it to the seat's takeover notice. Returns "held",
 * "moved" (the seat now belongs to another device) or "unknown". Never throws:
 * a network/server problem is "unknown", so a flaky connection can never sign a
 * player out of their seat.
 */
export async function watchSeat(
  gameId: string,
  seat: string,
): Promise<"held" | "moved" | "unknown"> {
  const token = getPlayerToken(gameId)?.token;
  if (!token) return "unknown";
  try {
    const { status } = await emitWithAck<{
      status: "held" | "moved" | "unknown";
    }>(SocketEvents.WATCH_SEAT, { gameId, seat, token });
    return status;
  } catch {
    return "unknown";
  }
}

/**
 * Ask the director to come to this seat's table. Authed by the seat's own
 * token. Resolves with the table the director was sent to and how many times
 * this seat has now called (calling again before a director answers bumps the
 * same call). Throws the server's message on failure.
 */
export async function callDirector(
  gameId: string,
  seat: string,
): Promise<{ table: CallingTable; calls: number }> {
  return emitWithAck<{ table: CallingTable; calls: number }>(
    SocketEvents.CALL_DIRECTOR,
    { gameId, seat, token: getPlayerToken(gameId)?.token ?? "" },
  );
}
