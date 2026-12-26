// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import { writeFileAtomic } from "./atomic-write";

describe("writeFileAtomic", () => {
  let dir: string;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "bbs-atomic-"));
  });
  afterEach(() => {
    vi.restoreAllMocks();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("replaces the file with the new contents, private to the owner", () => {
    const target = path.join(dir, "wifi.json");
    fs.writeFileSync(target, "old");
    writeFileAtomic(target, "new");
    expect(fs.readFileSync(target, "utf8")).toBe("new");
    expect(fs.statSync(target).mode & 0o777).toBe(0o600);
    // Nothing is left behind beside it.
    expect(fs.readdirSync(dir)).toEqual(["wifi.json"]);
  });

  it("removes its temp file and passes on the error when the rename fails", () => {
    // A non-empty directory cannot be replaced by a file.
    const target = path.join(dir, "busy");
    fs.mkdirSync(target);
    fs.writeFileSync(path.join(target, "inside"), "x");
    expect(() => writeFileAtomic(target, "new")).toThrow();
    expect(fs.readdirSync(dir)).toEqual(["busy"]);
  });

  it("still reports the rename error when the temp file cannot be removed", () => {
    const target = path.join(dir, "busy");
    fs.mkdirSync(target);
    fs.writeFileSync(path.join(target, "inside"), "x");
    vi.spyOn(fs, "unlinkSync").mockImplementation(() => {
      throw new Error("cannot unlink");
    });
    expect(() => writeFileAtomic(target, "new")).toThrow(
      /ENOTEMPTY|EISDIR|EEXIST|EPERM/,
    );
  });
});
