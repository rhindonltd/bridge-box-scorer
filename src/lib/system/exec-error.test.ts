import { describe, it, expect } from "vitest";
import { execErrorDetail } from "./exec-error";

describe("execErrorDetail", () => {
  it("reads string output streams and the exit code", () => {
    expect(
      execErrorDetail({ stdout: "out", stderr: "bad", code: 2, message: "x" }),
    ).toEqual({ stdout: "out", stderr: "bad", code: 2 });
  });

  it("decodes Buffer output streams", () => {
    expect(
      execErrorDetail({
        stdout: Buffer.from("out"),
        stderr: Buffer.from("bad"),
        code: 1,
      }),
    ).toEqual({ stdout: "out", stderr: "bad", code: 1 });
  });

  it("falls back to the error message when the command never ran", () => {
    expect(execErrorDetail(new Error("spawn nmcli ENOENT"))).toEqual({
      stdout: "",
      stderr: "spawn nmcli ENOENT",
      code: null,
    });
  });

  it("copes with a thrown value that carries nothing", () => {
    expect(execErrorDetail({})).toEqual({ stdout: "", stderr: "", code: null });
  });
});
