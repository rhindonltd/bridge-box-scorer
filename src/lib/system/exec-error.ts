/**
 * The useful parts of an error from `execFile`: the command's output streams
 * (as text, whether Node gave strings or Buffers) and its exit code. When the
 * command never ran (e.g. not installed), there is no stderr, so the error's
 * own message stands in for it.
 */
export function execErrorDetail(err: unknown): {
  stdout: string;
  stderr: string;
  code: number | null;
} {
  const e = err as {
    stdout?: string | Buffer;
    stderr?: string | Buffer;
    code?: number;
    message?: string;
  };
  return {
    stdout: e.stdout?.toString() ?? "",
    stderr: e.stderr?.toString() ?? e.message ?? "",
    code: e.code ?? null,
  };
}
