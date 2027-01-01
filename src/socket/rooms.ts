export const Rooms = {
  game: (gameId: string) => `game:${gameId}`,

  table: (gameId: string, tableId: string) => `game:${gameId}:table:${tableId}`,

  /**
   * A room scoped to a single seat, joined by the device currently holding it
   * when it mints a "change device" transfer code. When another device claims
   * that code the server emits `SEAT_TAKEN_OVER` to this room so the old
   * device learns it has been signed out (the claiming device has not joined
   * the room yet, so it is not notified).
   */
  seat: (gameId: string, seat: string) => `game:${gameId}:seat:${seat}`,

  /**
   * A room scoped to a single section of a game. Used to broadcast
   * section-specific updates (e.g. a section's movement changing) without
   * over-broadcasting to clients in other sections.
   */
  section: (gameId: string, section: string) =>
    `game:${gameId}:section:${section}`,

  /**
   * A room scoped to a single section's timer. Clients viewing that section's
   * timer (director controls or the Room Display) join this room so the
   * server broadcasts each section's timer only to the clients watching it.
   */
  timer: (gameId: string, section: string) => `game:${gameId}:timer:${section}`,
};

/**
 * Rooms for director devices, used for the security alerts (someone became a
 * director, or keeps failing to). A device joins after proving the director
 * tokens it holds (`director:watch`): one room per game it directs, plus one
 * shared by every director device for alerts that aren't about one game
 * (unlocking Settings).
 */
export const DirectorRooms = {
  prefix: "directors:",
  game: (gameId: string) => `directors:game:${gameId}`,
  all: "directors:all",
};
