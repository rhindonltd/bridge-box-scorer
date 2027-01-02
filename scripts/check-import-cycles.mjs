// Guardrail: fail if the runtime imports under src/ form a cycle.
//
// A cycle between modules is a load-order hazard (a module can read another's
// export before it is initialised) and a sign that two layers depend on each
// other. Type-only imports are erased at build time and cannot cause either, so
// they are ignored, exactly as the compiler ignores them.
//
// The import graph comes from esbuild (already a dev dependency, used for the
// server bundle): it resolves the `@/*` alias from tsconfig.json, drops imports
// used only as types, and records every import that survives in its metafile.
// Every non-test source file is an entry point, so files no page reaches are
// checked too. Tests, stories and mocks are left out: a test importing the code
// it tests is not a cycle in the application.
//
// Usage: node scripts/check-import-cycles.mjs   (or: npm run check:cycles)
import { build } from "esbuild";
import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(root, "src");
const AUX = /\.(test|stories|int\.test|dom\.test)\.tsx?$|\.d\.ts$/;
const AUX_DIRS = new Set(["mocks", "test"]);

function sources(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (!AUX_DIRS.has(entry)) out.push(...sources(full));
    } else if (/\.tsx?$/.test(entry) && !AUX.test(entry)) {
      out.push(full);
    }
  }
  return out;
}

/** The runtime import graph of src/, from esbuild's metafile. */
async function importGraph(entryPoints) {
  const { metafile } = await build({
    absWorkingDir: root,
    entryPoints,
    bundle: true,
    write: false,
    metafile: true,
    outdir: "out",
    platform: "neutral",
    format: "esm",
    packages: "external",
    logLevel: "silent",
    jsx: "automatic",
    // Assets are leaves: they import nothing.
    loader: {
      ".css": "empty",
      ".svg": "empty",
      ".png": "empty",
      ".woff2": "empty",
      ".txt": "empty",
    },
  });
  const graph = new Map();
  for (const [file, input] of Object.entries(metafile.inputs)) {
    if (!file.startsWith("src/")) continue;
    graph.set(
      file,
      input.imports
        .filter((i) => !i.external && i.path.startsWith("src/"))
        .map((i) => i.path),
    );
  }
  return graph;
}

/** Each cycle once, as the list of files on it (Tarjan's strongly connected components). */
function findCycles(graph) {
  let index = 0;
  const stack = [];
  const onStack = new Set();
  const indexOf = new Map();
  const low = new Map();
  const cycles = [];
  function visit(v) {
    indexOf.set(v, index);
    low.set(v, index);
    index++;
    stack.push(v);
    onStack.add(v);
    for (const w of graph.get(v) ?? []) {
      if (!indexOf.has(w)) {
        visit(w);
        low.set(v, Math.min(low.get(v), low.get(w)));
      } else if (onStack.has(w)) {
        low.set(v, Math.min(low.get(v), indexOf.get(w)));
      }
    }
    if (low.get(v) === indexOf.get(v)) {
      const component = [];
      let w;
      do {
        w = stack.pop();
        onStack.delete(w);
        component.push(w);
      } while (w !== v);
      const selfLoop = (graph.get(v) ?? []).includes(v);
      if (component.length > 1 || selfLoop) cycles.push(component.sort());
    }
  }
  for (const v of graph.keys()) if (!indexOf.has(v)) visit(v);
  return cycles;
}

const entryPoints = sources(SRC);
let graph;
try {
  graph = await importGraph(entryPoints);
} catch (err) {
  // An import esbuild cannot resolve: the typecheck reports the same problem
  // with more context, so point there rather than guess at a cycle.
  const first = err.errors?.[0];
  console.error(
    "✗ Could not read the import graph (run `npm run typecheck` for details).",
  );
  if (first) {
    const where = first.location
      ? `${first.location.file}:${first.location.line}: `
      : "";
    console.error(`  ${where}${first.text}`);
  }
  process.exit(2);
}
const cycles = findCycles(graph);
if (cycles.length > 0) {
  console.error(`✗ ${cycles.length} import cycle(s) in src/:`);
  for (const files of cycles) {
    console.error(`\n  ${files.length} files:`);
    for (const f of files) console.error(`    ${f}`);
  }
  console.error(
    "\nBreak each cycle: move what both sides need below them, or pass it in. See docs/architecture.md.",
  );
  process.exit(1);
}
console.log(
  `✓ No import cycles (${graph.size} source files, type-only imports ignored).`,
);
