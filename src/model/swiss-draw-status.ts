import type { SectionLetter } from "@/model/participants";

/** Whether a Swiss section's next round can be drawn now. */
export interface SwissDrawStatus {
  section: SectionLetter;
  /** The round in play: the highest round drawn so far. */
  round: number;
  /** The round a draw would make. */
  nextRound: number;
  /**
   * True when every result for `round` is in and the event has rounds left:
   * the same rule the draw itself checks (`nextSwissDrawRound`).
   */
  ready: boolean;
}

/** The `swiss:drawStatus` push, sent to a game's director devices. */
export interface SwissDrawStatusPayload {
  gameId: string;
  statuses: SwissDrawStatus[];
}
