import { apiRequest } from "@/db/test/route-fixture";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { GET } from "./route";

let dir: string;
let statusFile: string;

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "bbs-cloud-sync-"));
  statusFile = path.join(dir, "cloud-sync-status.json");
  process.env.CLOUD_SYNC_STATUS_PATH = statusFile;
});

afterEach(() => {
  fs.rmSync(statusFile, { force: true });
});

afterAll(() => {
  delete process.env.CLOUD_SYNC_STATUS_PATH;
  fs.rmSync(dir, { recursive: true, force: true });
});

const NOT_ENABLED = {
  enabled: false,
  backup: { last_success: null, last_attempt: null, last_result: null },
  logs: { last_success: null, last_attempt: null, last_result: null },
};

async function get() {
  const res = await GET(apiRequest("/api/system/cloud-sync/status"), {
    params: Promise.resolve({}),
  } as never);
  return { status: res.status, body: await res.json() };
}

describe("GET /api/system/cloud-sync/status", () => {
  it("returns the status the box wrote", async () => {
    const backup = {
      last_success: "2026-01-05T10:00:00Z",
      last_attempt: "2026-01-05T10:00:00Z",
      last_result: "ok",
    };
    fs.writeFileSync(
      statusFile,
      JSON.stringify({
        enabled: true,
        backup,
        logs: { last_result: "offline" },
      }),
    );
    const { status, body } = await get();
    expect(status).toBe(200);
    expect(body).toEqual({
      success: true,
      result: {
        enabled: true,
        backup,
        logs: {
          last_success: null,
          last_attempt: null,
          last_result: "offline",
        },
      },
    });
  });

  it("fills in missing sections of a partial status file", async () => {
    fs.writeFileSync(statusFile, "{}");
    const { body } = await get();
    expect(body.result).toEqual(NOT_ENABLED);
  });

  it("reads as not enabled when the file is missing", async () => {
    const { status, body } = await get();
    expect(status).toBe(200);
    expect(body).toEqual({ success: true, result: NOT_ENABLED });
  });

  it("reads as not enabled when the file is corrupt", async () => {
    fs.writeFileSync(statusFile, "{ not json");
    const { body } = await get();
    expect(body).toEqual({ success: true, result: NOT_ENABLED });
  });
});
