import { describe, it, expect } from "vitest";
import { DirectorRooms, Rooms } from "./rooms";

describe("Rooms", () => {
  describe("game", () => {
    it("returns game room name", () => {
      expect(Rooms.game("abc123")).toBe("game:abc123");
    });

    it("handles empty string", () => {
      expect(Rooms.game("")).toBe("game:");
    });
  });

  describe("timer", () => {
    it("returns a timer room scoped to a game's section", () => {
      expect(Rooms.timer("abc123", "A")).toBe("game:abc123:timer:A");
    });

    it("distinguishes sections' timers within the same game", () => {
      expect(Rooms.timer("g1", "A")).not.toBe(Rooms.timer("g1", "B"));
    });
  });

  describe("DirectorRooms", () => {
    it("names a game's director room and the shared one", () => {
      expect(DirectorRooms.game("g1")).toBe("directors:game:g1");
      expect(DirectorRooms.all).toBe("directors:all");
      expect(DirectorRooms.game("g1").startsWith(DirectorRooms.prefix)).toBe(
        true,
      );
    });
  });
});
