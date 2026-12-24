import { describe, it, expect } from "vitest";
import { withoutNationalIds } from "./strip-national-ids";

describe("withoutNationalIds", () => {
  it("removes the field at any depth, in objects and arrays", () => {
    const pair = {
      initialSeat: "A1NS",
      player1: { id: 1, firstName: "Ann", nationalId: "1001" },
      player2: { id: 2, firstName: "Ben", nationalId: null },
    };
    expect(
      withoutNationalIds({ participants: [pair], meta: { nationalId: "x" } }),
    ).toEqual({
      participants: [
        {
          initialSeat: "A1NS",
          player1: { id: 1, firstName: "Ann" },
          player2: { id: 2, firstName: "Ben" },
        },
      ],
      meta: {},
    });
  });

  it("leaves the original untouched", () => {
    const player = { firstName: "Ann", nationalId: "1001" };
    withoutNationalIds({ player });
    expect(player.nationalId).toBe("1001");
  });

  it("keeps values that are not plain objects as they are", () => {
    const when = new Date("2030-01-01T10:00:00Z");
    const bytes = new Uint8Array([1, 2]);
    const out = withoutNationalIds({ when, bytes, n: 3, s: "x", none: null });
    expect(out.when).toBe(when);
    expect(out.bytes).toBe(bytes);
    expect(out).toMatchObject({ n: 3, s: "x", none: null });
    expect(withoutNationalIds(Object.create(null))).toEqual({});
  });
});
