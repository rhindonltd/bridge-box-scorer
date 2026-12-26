import { describe, it, expect } from "vitest";
import { splitTerseFields } from "./nmcli-terse";

describe("splitTerseFields", () => {
  it("splits on colons", () => {
    expect(splitTerseFields("yes:HomeNet:72")).toEqual([
      "yes",
      "HomeNet",
      "72",
    ]);
  });

  it("keeps an escaped colon inside a field", () => {
    expect(splitTerseFields("yes:Cafe\\:Guest")).toEqual(["yes", "Cafe:Guest"]);
  });

  it("unescapes a literal backslash", () => {
    expect(splitTerseFields("no:Back\\\\slash")).toEqual(["no", "Back\\slash"]);
  });

  it("keeps empty fields", () => {
    expect(splitTerseFields(":WPA2:50")).toEqual(["", "WPA2", "50"]);
  });

  it("returns a single empty field for an empty line", () => {
    expect(splitTerseFields("")).toEqual([""]);
  });

  it("keeps a trailing lone backslash", () => {
    expect(splitTerseFields("a\\")).toEqual(["a\\"]);
  });
});
