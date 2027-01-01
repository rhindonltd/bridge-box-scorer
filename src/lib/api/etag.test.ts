// @vitest-environment node
import { describe, it, expect } from "vitest";
import { success } from "@/lib/api/success";
import { successWithETag } from "./etag";

function request(ifNoneMatch?: string) {
  return new Request("http://localhost/api/x", {
    headers: ifNoneMatch ? { "if-none-match": ifNoneMatch } : {},
  });
}

const RESULT = { standings: [1, 2, 3], player: { name: "A", nationalId: "9" } };

describe("successWithETag", () => {
  it("sends exactly the body success() sends, with an ETag", async () => {
    const res = successWithETag(request(), RESULT);

    expect(res.status).toBe(200);
    expect(await res.text()).toBe(await success(RESULT).text());
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(res.headers.get("etag")).toMatch(/^"[A-Za-z0-9_-]{43}"$/);
    expect(res.headers.get("cache-control")).toBe("private, no-cache");
    expect(res.headers.get("vary")).toBe("x-director-token, x-player-token");
  });

  it("still never sends a player's EBU number", async () => {
    expect(await successWithETag(request(), RESULT).text()).not.toContain(
      "nationalId",
    );
  });

  it("gives the same ETag for the same body and a different one for a different body", () => {
    const a = successWithETag(request(), RESULT).headers.get("etag");
    const again = successWithETag(request(), { ...RESULT }).headers.get("etag");
    const other = successWithETag(request(), {
      ...RESULT,
      standings: [1, 3, 2],
    }).headers.get("etag");
    expect(again).toBe(a);
    expect(other).not.toBe(a);
  });

  it("names the body after national ids are removed, as sent", () => {
    // Two results that differ only in what is never sent are the same body.
    const a = successWithETag(request(), RESULT).headers.get("etag");
    const b = successWithETag(request(), {
      ...RESULT,
      player: { name: "A", nationalId: "different" },
    }).headers.get("etag");
    expect(b).toBe(a);
  });

  describe("answers 304 with no body when If-None-Match names it", () => {
    const etag = successWithETag(request(), RESULT).headers.get("etag")!;

    it.each([
      ["the ETag itself", etag],
      ["a weak form of it", `W/${etag}`],
      ["a list including it", `"other", ${etag} , "more"`],
      ["*", "*"],
    ])("%s", async (_, header) => {
      const res = successWithETag(request(header), RESULT);
      expect(res.status).toBe(304);
      expect(await res.text()).toBe("");
      expect(res.headers.get("etag")).toBe(etag);
      expect(res.headers.get("cache-control")).toBe("private, no-cache");
    });
  });

  it.each([
    ["an ETag for other data", '"not-this-one"'],
    ["an empty header", ""],
    ["the ETag without its quotes", "abc"],
  ])("answers 200 with the body for %s", async (_, header) => {
    const res = successWithETag(request(header), RESULT);
    expect(res.status).toBe(200);
    expect(JSON.parse(await res.text()).result.standings).toEqual([1, 2, 3]);
  });
});
