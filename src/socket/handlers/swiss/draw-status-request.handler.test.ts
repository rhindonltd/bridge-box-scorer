import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/services/security/validate-director-token", () => ({
  validateDirectorToken: vi.fn(),
}));
vi.mock("@/db/games", () => ({ getDb: vi.fn() }));
vi.mock("@/services/swiss-draw-status-service", () => ({
  readSwissDrawStatus: vi.fn(),
}));

import { validateDirectorToken } from "@/services/security/validate-director-token";
import { getDb } from "@/db/games";
import { readSwissDrawStatus } from "@/services/swiss-draw-status-service";
import { SocketEvents } from "@/socket/socket-events";
import { registerDrawStatusRequestHandler } from "./draw-status-request.handler";

const status = { section: "A", round: 1, nextRound: 2, ready: true } as const;

/** The registered handler, called with a payload; resolves to its ack. */
async function request(payload: unknown) {
  const socket = { on: vi.fn() } as any;
  registerDrawStatusRequestHandler(socket, {} as any);
  const [, handler] = socket.on.mock.calls.find(
    (c: unknown[]) => c[0] === SocketEvents.REQUEST_SWISS_DRAW_STATUS,
  );
  const ack = vi.fn();
  await handler(payload, ack);
  return ack.mock.calls[0][0];
}

const payload = { gameId: "g1", directorToken: "tok" };

describe("swiss:requestDrawStatus", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(validateDirectorToken).mockReturnValue(true);
    vi.mocked(getDb).mockResolvedValue({} as any);
    vi.mocked(readSwissDrawStatus).mockResolvedValue([status]);
  });

  it("answers a director with each Swiss section's draw status", async () => {
    expect(await request(payload)).toEqual({
      success: true,
      data: { statuses: [status] },
    });
    expect(validateDirectorToken).toHaveBeenCalledWith("tok", "g1");
  });

  it("refuses a device without the game's director token", async () => {
    vi.mocked(validateDirectorToken).mockReturnValue(false);
    expect(await request(payload)).toMatchObject({
      success: false,
      error: "Unauthorized",
    });
    expect(readSwissDrawStatus).not.toHaveBeenCalled();
  });

  it("answers with no statuses when the game's database is gone", async () => {
    vi.mocked(getDb).mockResolvedValue(null as any);
    expect(await request(payload)).toEqual({
      success: true,
      data: { statuses: [] },
    });
  });
});
