// @vitest-environment node
/**
 * Who may send each Socket.IO event, checked against the real handlers and
 * real SQLite databases (system + one game with a seated pair), with nothing
 * mocked.
 *
 * `ACCESS` lists every event the server registers. The handlers are registered
 * on a recording stub socket, so a new event fails here until it is given an
 * access level.
 *
 * For each protected event it sends a payload that passes the event's schema
 * with each wrong credential, and expects the "Unauthorized" reply. The schema
 * is checked before the credential, so getting "Unauthorized" (rather than
 * "Invalid request") also proves the payload reached the credential check. No
 * valid credential is sent to a protected event, so no handler gets as far as
 * changing anything.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import {
  GAME,
  SEATS,
  TOKENS,
  setUpAccessDatabases,
} from "@/db/test/access-fixture";

type Access = "public" | "director" | "player";

const ACCESS: Record<string, Access> = {
  // Taking an empty seat: the seat's secret is issued here.
  "game:createParticipant": "public",
  "game:leaveTable": "player",
  // Both ways in are tested below (director reinstate, own-device move).
  "game:createSeatTransfer": "player",
  // The transfer code is the credential.
  "game:inspectSeatTransfer": "public",
  "game:claimSeatTransfer": "public",
  "game:setParticipantStanding": "director",
  "game:setSeatExpectedLate": "director",
  "game:handoverSameDevice": "player",
  "game:withdrawPair": "player",
  // Room joins for public game updates.
  "game:join": "public",
  "game:leave": "public",
  // Always answers; only a valid token joins the seat room (tested below).
  "game:watchSeat": "public",
  "game:submitResult": "player",
  "game:withdrawSubmission": "player",
  "game:callDirector": "player",
  "timer:nextRound": "director",
  "timer:pause": "director",
  "timer:start": "director",
  "timer:previous": "director",
  "timer:adjustTime": "director",
  // Read-only snapshots shown on public screens (timer, leaderboard, ...).
  "timer:requestState": "public",
  "timer:leave": "public",
  "leaderboard:requestState": "public",
  "leaderboard:leave": "public",
  "traveller:requestState": "public",
  "traveller:leave": "public",
  "roundResults:requestState": "public",
  "roundResults:leave": "public",
  "scorecard:requestState": "public",
  "scorecard:leave": "public",
  "traveller:overrideResult": "director",
  "traveller:cancelBoard": "director",
  "traveller:setSeatsSwapped": "director",
  "traveller:removeTeamsBoard": "director",
  "traveller:voidTeamsMatch": "director",
  "traveller:voidPairsMatch": "director",
  "traveller:markMismatch": "director",
  "deal:submit": "player",
  "deal:override": "director",
  "deal:importBulk": "director",
  "swiss:previewNextRound": "director",
  "swiss:drawNextRound": "director",
  "swiss:requestDrawStatus": "director",
  "swissTeams:previewNextRound": "director",
  "swissTeams:drawNextRound": "director",
  // Sends alerts only for the tokens in it that are valid (it skips the rest).
  "director:watch": "public",
  "director:answerCall": "director",
};

const DEAL = { N: [], E: [], S: [], W: [] };

/** Fields that satisfy the schemas of the protected events. */
const BASE = {
  gameType: "PAIRS",
  gameId: GAME,
  section: "A",
  seat: SEATS.ns.seat,
  roundNumber: 1,
  tableNumber: 1,
  boardNumber: 1,
  result: "AVE",
  lead: null,
  deal: DEAL,
  deals: [{ boardNumber: 1, deal: DEAL }],
  side: "NS",
  direction: "HIGHER",
  fault: "OWN",
  expectedLate: true,
  change: { standing: "ACTIVE" },
  alertId: "alert-1",
  swapped: true,
  deltaSeconds: 0,
  seating: [],
  sitOutPairId: null,
  matches: [],
  byeTeamId: null,
  triple: null,
  realPair: {
    player1: { firstName: "Ann", lastName: "Real" },
    player2: { firstName: "Bob", lastName: "Real" },
  },
};

/** Fields where events with the same field name want different values. */
const OVERRIDES: Record<string, object> = {
  "traveller:removeTeamsBoard": { fault: "NS_FAULT" },
  "traveller:voidPairsMatch": { cause: "OFFENDER_NS" },
  "traveller:voidTeamsMatch": { cause: "SEATING_TD" },
};

const WRONG: Record<Exclude<Access, "public">, [string, object][]> = {
  director: [
    ["no token", {}],
    ["another game's director", { directorToken: TOKENS.otherDirector }],
    ["an expired director session", { directorToken: TOKENS.expiredDirector }],
    ["an admin token", { directorToken: TOKENS.admin }],
    ["a player's token", { directorToken: SEATS.ns.token }],
  ],
  player: [
    ["no token", {}],
    ["a wrong token", { token: "not-a-seat-token" }],
    ["the other seat's token", { token: SEATS.ew.token }],
    ["a director token", { token: TOKENS.director }],
  ],
};

type Listener = (payload: unknown, ack: (r: unknown) => void) => unknown;

/** A stand-in socket that records what each handler registers and joins. */
function stubSocket() {
  const listeners = new Map<string, Listener>();
  const rooms = new Set<string>();
  const socket = {
    id: "access-test",
    data: {},
    rooms,
    on: (event: string, fn: Listener) => listeners.set(event, fn),
    join: (room: string) => rooms.add(room),
    leave: (room: string) => rooms.delete(room),
    emit: () => true,
    to: () => ({ emit: () => true }),
  };
  return { socket, listeners, rooms };
}

const io = {
  to: () => ({ emit: () => true }),
  in: () => ({ emit: () => true }),
  emit: () => true,
  sockets: { adapter: { rooms: new Map() } },
};

let cleanUp = () => {};
let listeners = new Map<string, Listener>();
let rooms = new Set<string>();

beforeAll(async () => {
  ({ cleanUp } = await setUpAccessDatabases());
  const stub = stubSocket();
  listeners = stub.listeners;
  rooms = stub.rooms;
  const groups = await Promise.all([
    import("@/socket/handlers/game/game.handlers"),
    import("@/socket/handlers/timer/timer.handlers"),
    import("@/socket/handlers/results/results.handlers"),
    import("@/socket/handlers/swiss/swiss.handlers"),
    import("@/socket/handlers/director/director.handlers"),
  ]);
  groups[0].registerGameHandlers(stub.socket as never, io as never);
  groups[1].registerTimerHandlers(stub.socket as never, io as never);
  groups[2].registerResultsHandlers(stub.socket as never, io as never);
  groups[3].registerSwissHandlers(stub.socket as never, io as never);
  groups[4].registerDirectorHandlers(stub.socket as never, io as never);
});

afterAll(() => cleanUp());

/** Send `event` with `payload` and resolve with the handler's reply. */
function send(event: string, payload: object) {
  const listener = listeners.get(event);
  if (!listener) throw new Error(`no handler for ${event}`);
  return new Promise<{ success: boolean; error?: string; data?: unknown }>(
    (resolve) => {
      void listener(payload, resolve as (r: unknown) => void);
    },
  );
}

/**
 * The reply must be the credential refusal. With no token at all, an event
 * whose schema requires the token refuses it as an invalid request instead;
 * the other cases send the same payload with a token, so they still show it
 * reaches the credential check.
 */
function expectRefused(
  reply: { success: boolean; error?: string },
  cred: object,
) {
  const allowed =
    Object.keys(cred).length === 0
      ? ["Unauthorized", "Invalid request"]
      : ["Unauthorized"];
  expect(reply.success).toBe(false);
  expect(allowed).toContain(reply.error);
}

describe("socket event access", () => {
  it("gives every registered event an access level", () => {
    const registered = [...listeners.keys()].sort();
    expect(registered.filter((e) => !(e in ACCESS))).toEqual([]);
    expect(Object.keys(ACCESS).filter((e) => !listeners.has(e))).toEqual([]);
  });

  const protectedEvents = Object.entries(ACCESS).filter(
    ([, access]) => access !== "public",
  );

  describe.each(protectedEvents)("%s", (event, access) => {
    const level = access as Exclude<Access, "public">;
    it.each(WRONG[level])(
      `refuses ${level} access with %s`,
      async (_, cred) => {
        const reply = await send(event, {
          ...BASE,
          ...OVERRIDES[event],
          ...(event === "game:createSeatTransfer"
            ? { kind: "CHANGE_DEVICE" }
            : {}),
          ...cred,
        });
        expectRefused(reply, cred);
      },
    );
  });

  describe("game:createSeatTransfer as a director (reinstating a pair)", () => {
    it.each(WRONG.director)("refuses %s", async (_, cred) => {
      const reply = await send("game:createSeatTransfer", {
        ...BASE,
        kind: "REINSTATE",
        ...cred,
      });
      expectRefused(reply, cred);
    });
  });

  describe("game:watchSeat", () => {
    const seatRoom = (r: string) => r.includes(SEATS.ns.seat);

    it.each(WRONG.player)(
      "does not report the seat held or join its room with %s",
      async (_, cred) => {
        rooms.clear();
        const reply = await send("game:watchSeat", { ...BASE, ...cred });
        expect(reply.success).toBe(true);
        expect(reply.data).not.toEqual({ status: "held" });
        expect([...rooms].filter(seatRoom)).toEqual([]);
      },
    );

    // Control: the seeded seat token really works, so the player refusals
    // above come from the wrong token and not from a broken setup.
    it("reports the seat held and joins its room with the seat's token", async () => {
      rooms.clear();
      const reply = await send("game:watchSeat", {
        ...BASE,
        token: SEATS.ns.token,
      });
      expect(reply).toEqual({ success: true, data: { status: "held" } });
      expect([...rooms].filter(seatRoom)).toHaveLength(1);
    });
  });

  // Control for the director refusals: a valid director token gets past the
  // check (this game is not Swiss, so the preview is refused for that reason).
  it("lets a valid director token past the check", async () => {
    const reply = await send("swiss:previewNextRound", {
      ...BASE,
      directorToken: TOKENS.director,
    });
    expect(reply.success).toBe(false);
    expect(reply.error).not.toBe("Unauthorized");
  });
});
