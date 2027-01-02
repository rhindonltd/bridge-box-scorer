export const SocketEvents = {
  // Client initiated - Global
  // NOTE: game creation is an HTTP route (POST /api/games), not a socket event;
  // it notifies `games:changed` globally from that route.
  CONNECT: "connect",

  // Client initiated - Game specific
  JOIN_GAME: "game:join",
  CREATE_PARTICIPANT: "game:createParticipant",
  // Player-authed (the seat's own token), setup-only: a seated player vacates
  // their seat before the game starts, freeing it. Notifies `game:changed`
  // (participants, results).
  // (Director eviction is a separate director-authed HTTP DELETE.)
  LEAVE_TABLE: "game:leaveTable",
  // Player-authed seat handoff to another device (available any time). The old
  // device mints a short transfer code (CREATE_SEAT_TRANSFER); the new device
  // claims it (CLAIM_SEAT_TRANSFER, unauthenticated — the code is the
  // credential), which ROTATES the seat's secret so only the new device owns
  // the seat. Backed by the seatTransferCodes table (system db).
  CREATE_SEAT_TRANSFER: "game:createSeatTransfer",
  CLAIM_SEAT_TRANSFER: "game:claimSeatTransfer",
  // Unauthenticated (the code is the credential): validate a transfer code
  // WITHOUT consuming it, returning whether its seat is a §2.4.7 handover (held
  // by a stand-in). The claim UI calls this first so it knows whether to
  // collect the arriving pair's names before the real (consuming) claim.
  INSPECT_SEAT_TRANSFER: "game:inspectSeatTransfer",
  // Server-initiated: emitted to a seat's room when another device claims its
  // transfer code, so the device that previously held the seat learns it has
  // been signed out and can leave the play screen. The claiming (new) device
  // has not joined the seat room, so it does not receive this.
  SEAT_TAKEN_OVER: "game:seatTakenOver",
  // Client-initiated (PLAYER-authed, acknowledged): a play device asks whether it
  // still holds its seat. A live token joins the seat room (so it receives
  // SEAT_TAKEN_OVER); a stale one is told the seat has moved. Sent on mount and
  // on every reconnect, so a device that was offline during a move still finds
  // out.
  WATCH_SEAT: "game:watchSeat",
  // Server-initiated: a section split renumbered one or more seats (e.g. the
  // pair at A5NS is now B1NS). Broadcast to the whole game room carrying every
  // old→new seat move, because the affected player devices have NOT joined any
  // seat room; each device checks whether its own seat moved and, if so, adopts
  // the new seat (its auth secret is unchanged). Pre-start only.
  SEAT_RENUMBERED: "game:seatRenumbered",
  // Server-initiated: the director evicted the pair at a seat (pre-start only).
  // Broadcast to the game room carrying the evicted seat, because the evicted
  // device has not joined any seat room; the device holding that seat clears its
  // token and returns to the main menu.
  SEAT_EVICTED: "game:seatEvicted",
  // NOTE: participant eviction is an HTTP route
  // (DELETE /api/games/[gameId]/participants/[seat]), not a socket event; it
  // notifies `game:changed` (participants, results) and sends SEAT_EVICTED
  // from that route.
  // Client-initiated (director): set a seated contestant's EBU §2.4 standing
  // (WITHDRAWN / LATE / WITHOUT_STANDING / back to ACTIVE). A scored event, so
  // it notifies `game:changed` (participants, results).
  SET_PARTICIPANT_STANDING: "game:setParticipantStanding",
  // Client-initiated (director): mark/unmark an EMPTY seat as "expected late"
  // (§2.4.7), so the game can start short with that seat unfilled. Broadcasts
  // `game:changed` (participants, results: opponents' indemnity changes).
  SET_SEAT_EXPECTED_LATE: "game:setSeatExpectedLate",
  // Client-initiated (PLAYER-authed): the SAME-DEVICE variant of the §2.4.7
  // handover. The arriving pair takes over the earlier pair's own device: the
  // device proves it owns the seat with its player token, enters the arriving
  // pair's names, and the server runs the same handover engine but returns the
  // newly-minted secret so THIS device keeps playing as the arriving pair. No
  // options are entered here (deferred to the director's "Substitutions"
  // screen). Notifies `game:changed` (participants, results).
  HANDOVER_SAME_DEVICE: "game:handoverSameDevice",
  // Client-initiated (PLAYER-authed, design §11): the pair holding a seat
  // withdraws from the event from the round it is on. Its unplayed boards are
  // marked ABSENT; the director chooses AVE−/AVE+ or removal afterwards.
  // Notifies `game:changed` (schedule, participants, results).
  WITHDRAW_PAIR: "game:withdrawPair",
  // NOTE: starting a game is an HTTP route (POST /api/games/[gameId]/start),
  // not a socket event; it promotes the timer and notifies `game:changed` from
  // that route.
  // NOTE: table resize and section create/rename/delete/movement are HTTP
  // routes (src/app/api/games/[gameId]/sections/*), not socket events. They
  // notify `game:changed` (and send TIMER_CLEARED when a movement change
  // resets a timer) from those routes.
  LEAVE_GAME: "game:leave",
  // Server-initiated, to every connected socket, AFTER a change is committed:
  // the list of games changed (one created, deleted, finalised or reopened, or
  // its date changed). No payload. Only the lobby screens (the joinable and
  // finalised game lists) ask again over HTTP; see `notifyGamesChanged`.
  GAMES_CHANGED: "games:changed",
  // Client-initiated: a director device proves the director tokens it holds
  // and joins the director-alert rooms; recent alerts it may have missed come
  // back on the acknowledgement.
  DIRECTOR_WATCH: "director:watch",
  // Server-initiated: an alert for directors: a security alert (someone became
  // a director or unlocked Settings, or a device keeps failing to), or a
  // player calling the director to their table.
  DIRECTOR_ALERT: "director:alert",
  // Client-initiated (a seated player): call the director to the pair's table.
  CALL_DIRECTOR: "game:callDirector",
  // Client-initiated (a director): answered a call by dismissing its popup.
  DIRECTOR_ANSWER_CALL: "director:answerCall",
  // Server-initiated, to the calling seat's room: a director has answered the
  // call and is on the way.
  DIRECTOR_CALL_ANSWERED: "game:directorCallAnswered",

  // Server-initiated, to the game room, AFTER a change is committed: some of
  // the game's server-owned state changed, so screens showing it ask again over
  // HTTP. Carries only what changed (`GameChanged`: its topics, and the
  // sections when known), never the new state. The one notification for every
  // screen that shows a game's saved state: the game row and sections, the
  // seating, the director's checks, a seat's play state, the Swiss draw
  // status and the results screens. See `notifyGameChanged` and
  // `useLiveGameData`.
  GAME_CHANGED: "game:changed",

  // Client initiated - Board result submission
  SUBMIT_RESULT: "game:submitResult",
  // Client initiated - a pair withdraws its own pending (unconfirmed)
  // submission to re-enter it. Deletes only that side's row.
  WITHDRAW_SUBMISSION: "game:withdrawSubmission",

  // Server initiated - Timer specific
  TIMER_SYNC: "timer:sync",
  // Server initiated: a section's timer has been cleared (e.g. its movement
  // changed, invalidating the derived round structure). Clients drop their
  // current timer state and fall back to the unconfigured/empty view.
  TIMER_CLEARED: "timer:cleared",
  // NOTE: there is no ad-hoc "create timer" event. A timer is created and
  // started only via `promoteTimerAtGameStart` when the game starts (which
  // builds the engine, starts it, and schedules its phases). Timer setup writes
  // a config via HTTP (see the timer-config route); the controls below operate
  // on an already-live timer.
  START_TIMER: "timer:start",
  PAUSE_TIMER: "timer:pause",
  NEXT_ROUND_TIMER: "timer:nextRound",
  PREVIOUS_TIMER: "timer:previous",
  ADJUST_TIME_TIMER: "timer:adjustTime",
  // NOTE: saving a timer configuration during setup is an HTTP route (PUT
  // /api/games/[gameId]/sections/[section]/timer/config), not a socket event.
  // It persists the "configured but not started" state (phase null, not
  // running, promoted to a live timer at game start) and broadcasts
  // `timer:sync` via the shared timer broadcaster.
  // Client-initiated request for a section's current timer snapshot; the
  // current TimerState (or null) is returned on the acknowledgement callback,
  // and the socket joins that section's timer room for live updates.
  REQUEST_STATE_TIMER: "timer:requestState",
  // Client-initiated: leave a section's timer room (on unmount / section change).
  LEAVE_TIMER: "timer:leave",

  // Client-initiated (director): override a board result.
  OVERRIDE_RESULT_TRAVELLER: "traveller:overrideResult",
  // Client-initiated (director): cancel a board copy that could not be played
  // (fouled / mis-dealt / arrow-switched). Assigns the §3.3.2 artificial
  // adjusted score (AVE+/AVE+ or AVE) and flips the row to CANCELLED.
  CANCEL_BOARD_TRAVELLER: "traveller:cancelBoard",
  // Client-initiated (director): mark (or clear) a single board instance as
  // played the wrong way round (arrows not switched). The result is kept; it
  // is credited to the opposite pairs. Sets `boards.seatsSwapped` explicitly
  // (not a toggle), so it is idempotent. Status and result are untouched.
  SET_SEATS_SWAPPED_TRAVELLER: "traveller:setSeatsSwapped",
  // Client-initiated (director): remove a board from a TEAMS match that could
  // not be played (§3.3.7). Awards a ±3 IMP indemnity by the director's fault
  // ruling and flips the row to REMOVED_TEAMS.
  REMOVE_TEAMS_BOARD_TRAVELLER: "traveller:removeTeamsBoard",
  // Client-initiated (director): VOID a whole TEAMS match (§3.3.6.1 incorrect
  // seating / §3.3.9 less-than-half-playable). Credits each team a ruling VP
  // (flat 40%/60% or the §3.3.9 split) and flips the match's rows to VOID_MATCH.
  VOID_TEAMS_MATCH_TRAVELLER: "traveller:voidTeamsMatch",
  // Client-initiated (director): VOID a whole SWISS-PAIRS match (§3.3.8/§3.3.9).
  // Removes the match from the field and credits each pair an AVE+/AVE−/AVE
  // compensation by fault; flips the match's rows to VOID_PAIR.
  VOID_PAIRS_MATCH_TRAVELLER: "traveller:voidPairsMatch",
  // Client-initiated (director): declare a SWISS match a MISMATCH (§3.5). The
  // boards stay real/scored; only the mismatched side's round VP is recomputed
  // via the §3.5.2 one-sided adjustment. Flips the match's rows to MISMATCH.
  // (§3.5 mismatch CANDIDATE DETECTION is a read-only director HTTP GET —
  // `/api/games/[gameId]/mismatch-candidates` — not a socket event, since it is
  // a one-shot read with no live push, unlike this mutating declaration.)
  MISMATCH_TRAVELLER: "traveller:markMismatch",

  // Client-initiated (player): submit the dealt cards for a board after the
  // round is complete. First entry for a board wins (global across sections);
  // later submissions are told it already exists.
  DEAL_SUBMIT: "deal:submit",
  // Client-initiated (director): enter or overwrite the dealt cards for a
  // board.
  DEAL_OVERRIDE: "deal:override",
  // Client-initiated (director): import many boards' deals at once from a
  // dealing-machine PBN file. All-or-nothing; always overwrites existing deals.
  DEAL_IMPORT_BULK: "deal:importBulk",

  // Client-initiated (director): draw the next Swiss Pairs round from the
  // current standings. Only valid once the current round is fully scored and
  // the event has rounds remaining. Materializes the next round's boards and
  // broadcasts the resulting live updates; the acknowledgement carries the
  // drawn round number plus advisories (unavoidable repeat, stationary
  // conflict, sit-out pair) for the director.
  DRAW_NEXT_SWISS_ROUND: "swiss:drawNextRound",

  // Client-initiated (director): PREVIEW the next Swiss Pairs round without
  // committing it. Runs the same preconditions and draw as
  // DRAW_NEXT_SWISS_ROUND but writes nothing and broadcasts nothing; the
  // acknowledgement carries the proposed seating (stable pair ids + resolved
  // player names), the sit-out pair and the advisories, so the director can
  // review/edit it before accepting. The accompanying commit is
  // DRAW_NEXT_SWISS_ROUND, which now takes the (possibly edited) seating.
  PREVIEW_NEXT_SWISS_ROUND: "swiss:previewNextRound",

  // Client-initiated (director): draw the next Swiss Teams round from the
  // current standings. Only valid once the current round is fully scored and
  // the event has rounds remaining. Materializes the next round's boards (two
  // tables per match) and broadcasts the resulting live updates; the
  // acknowledgement carries the drawn round number plus an unavoidable-repeat
  // advisory for the director.
  DRAW_NEXT_SWISS_TEAMS_ROUND: "swissTeams:drawNextRound",

  // Client-initiated (director): PREVIEW the next Swiss Teams round without
  // committing it. Runs the same preconditions and draw as
  // DRAW_NEXT_SWISS_TEAMS_ROUND but writes nothing and broadcasts nothing; the
  // acknowledgement carries the proposed matches (stable team ids + resolved
  // team names), the odd-field resolution (bye or triple) and the repeat
  // advisory, so the director can review it before accepting. The accompanying
  // commit is DRAW_NEXT_SWISS_TEAMS_ROUND, which takes the accepted matches.
  PREVIEW_NEXT_SWISS_TEAMS_ROUND: "swissTeams:previewNextRound",
} as const;

/**
 * What a `game:changed` notification names. Each screen asks again only for
 * the topics its data depends on.
 *
 * - `game`: the game's setup: its settings, sections, tables and movements,
 *   the start, a Swiss round drawn, finalising and reopening, and deletion.
 * - `participants`: who is seated where, their players and their standing.
 * - `schedule`: boards a pair can no longer play were marked absent (a pair
 *   withdrew or a late pair was seated). A seated device replaces its local
 *   position with the server's.
 * - `entries`: the pending result entries at a table changed in a way the
 *   players must see (both pairs' entries disagree).
 * - `results`: everything the results screens read: board results and
 *   rulings, hands, the pairs and their standings, sections and movements,
 *   and the game's scoring settings.
 */
export type ChangeTopic =
  "game" | "participants" | "schedule" | "entries" | "results";
/**
 * The `game:changed` payload: which game, and what about it changed.
 *
 * `sections` narrows the change to those sections. A screen that shows one
 * section's data (a seat's play state) asks again only when its section is
 * listed; a screen that shows the whole game ignores the field. Absent means
 * the change may touch any section, so every section's screens ask again. A
 * change to several sections lists them all; a change whose sections are not
 * known for certain leaves the field out.
 */
export interface GameChanged {
  gameId: string;
  topics: ChangeTopic[];
  sections?: string[];
}
