#!/usr/bin/env node
/**
 * Headless core benchmark; not part of `npm run check`. Bundles
 * scripts/bench/core-bench.mjs with esbuild (the core, the built-in card types with their React
 * views stubbed, the headless `ui.*` tools) into the gitignored test/e2e/out/bench/, runs it once per
 * size in its own `node --expose-gc` process and prints every measurement with the 2k → 10k
 * scaling.
 *
 * The size `skewed` runs scripts/bench/skewed-bench.mjs instead: the
 * `gen:workspace --profile skewed` shapes, printed as their own table.
 *
 * Usage: npm run bench:core -- [--sizes 2000,10000,skewed] [--iterations 30] [--warmup 5] [--json]
 *        [--only <regex>] [--profile] [--compare base.json[,more.json]]
 * `--only` keeps the measurements whose name matches; `--profile` runs with `--cpu-prof` (profiles
 * in test/e2e/out/bench/prof/) and prints the top self-time functions mapped to src/ file:line;
 * `--compare` prints each median against the same row of saved `--json` output (runs matched by
 * size and profile) and flags rows more than 10% slower; `--repeat N` runs every size N times and
 * keeps each row's lowest median (a noisy, shared host).
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { createRequire, SourceMap } from "node:module";
import { join, relative, resolve } from "node:path";

const app = resolve(import.meta.dirname, "..");
const out = join(app, "test", "e2e", "out", "bench");
const profDir = join(out, "prof");
const ENTRIES = ["core-bench", "skewed-bench"];
const bundleOf = (entry) => join(out, `${entry}.mjs`);

/** `--name value` / `--name=value` / `--flag` arguments. */
function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const [key, inline] = argv[i].replace(/^--/, "").split("=");
    const next = argv[i + 1];
    if (inline !== undefined) args[key] = inline;
    else if (next !== undefined && !next.startsWith("--")) args[key] = argv[++i];
    else args[key] = true;
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
const sizes = String(args.sizes ?? "2000,10000,skewed")
  .split(",")
  .map((s) => (s === "skewed" ? s : Number(s)))
  .filter((n) => n === "skewed" || n > 0);
const runOptions = {
  iterations: Number(args.iterations ?? 30),
  warmup: Number(args.warmup ?? 5),
  only: typeof args.only === "string" ? args.only : "",
};

/** The names a `*Views.tsx` module exports (functions, constants, classes), for its stub. */
function viewExports(file) {
  const text = readFileSync(file, "utf8");
  const names = [...text.matchAll(/^export (?:async )?(?:function|const|let|class) (\w+)/gm)];
  return [...new Set(names.map((m) => m[1]))];
}

/**
 * Bundles the bench entries; React, the React adapter and the React views become stubs (each
 * `./*Views` module stubbed with every name it exports).
 */
async function build() {
  const { build: esbuild } = createRequire(join(app, "package.json"))("esbuild");
  const stubs = {
    name: "bench-stubs",
    setup(b) {
      b.onResolve({ filter: /^(react(\/.*)?|react-dom(\/.*)?|@\/adapters\/react)$/ }, (a) => ({
        path: a.path,
        namespace: "bench-stub",
      }));
      b.onResolve({ filter: /^\.\/\w+Views$/ }, (a) => ({
        path: join(a.resolveDir, `${a.path}.tsx`),
        namespace: "bench-stub",
      }));
      b.onLoad({ filter: /.*/, namespace: "bench-stub" }, (a) => ({
        loader: "js",
        contents: a.path.endsWith("Views.tsx")
          ? `const Stub = () => null;\n${viewExports(a.path)
              .map((name) => `export { Stub as ${name} };`)
              .join("\n")}`
          : `const view = { mount: () => ({ update() {}, unmount() {} }) };
             export const fromReact = () => view;
             export const jsx = () => null, jsxs = jsx, Fragment = null;
             export default {};`,
      }));
    },
  };
  const result = await esbuild({
    entryPoints: ENTRIES.map((entry) => join(app, "scripts", "bench", `${entry}.mjs`)),
    outdir: out,
    outExtension: { ".js": ".mjs" },
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node24",
    sourcemap: true,
    metafile: true,
    tsconfig: join(app, "tsconfig.app.json"),
    jsx: "automatic",
    define: { "import.meta.env.DEV": "false", "import.meta.env.PROD": "true" },
    plugins: [stubs],
    logLevel: "warning",
  });
  const leaked = Object.keys(result.metafile.inputs).filter((f) => f.includes("node_modules"));
  if (leaked.length > 0) throw new Error(`bench bundle pulls dependencies: ${leaked.join(", ")}`);
}

const slug = runOptions.only ? `-${runOptions.only.replace(/[^\w]+/g, "_").slice(0, 40)}` : "";
const profiles = [];

/** Runs the bundle for one size (or `skewed`); returns its parsed output. */
function run(size) {
  const entry = size === "skewed" ? "skewed-bench" : "core-bench";
  const name = `core-${size}${slug}.cpuprofile`;
  if (args.profile) profiles.push([name, entry]);
  const prof = args.profile
    ? ["--cpu-prof", "--cpu-prof-dir", profDir, "--cpu-prof-name", name]
    : [];
  const child = spawnSync(
    process.execPath,
    ["--expose-gc", ...prof, bundleOf(entry), JSON.stringify({ ...runOptions, size })],
    { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "inherit"] },
  );
  if (child.status !== 0) throw new Error(`bench run for ${size} cards failed`);
  return { ...JSON.parse(child.stdout), entry };
}

const fmt = (ms) => (ms === undefined ? "—" : ms.toFixed(2));

/** A padded text table. */
function printRows(header, rows) {
  const widths = header.map((h, i) => Math.max(h.length, ...rows.map((r) => String(r[i]).length)));
  const line = (cells) => cells.map((c, i) => String(c).padEnd(widths[i])).join(" | ");
  console.log(line(header));
  console.log(widths.map((w) => "-".repeat(w)).join("-|-"));
  for (const row of rows) console.log(line(row));
  console.log("");
}

/** The skewed run's table and the facts of its workspace. */
function printSkewed(r) {
  const rows = r.results.map((m) => [m.group, m.name, `${fmt(m.median)} / ${fmt(m.p95)}`]);
  printRows(["group", "measurement", "skewed med/p95 ms"], rows);
  const f = r.facts;
  console.log(
    `skewed: ${f.cards} cards, ${f.links} links (${f.hotInbound} into the hot target), ` +
      `${f.trashItems} trash items, depth ≤ ${f.maxDepth}, ${(f.serialisedBytes / 1024).toFixed(0)} KB serialised`,
  );
}

/** Run label for matching against a baseline: the profile, else the card count. */
const runKey = (r) => r.facts.profile ?? String(r.facts.size);

/**
 * Each median against the same row of the baseline runs (`--compare`): delta in percent, flagged
 * SLOWER above +10% (and at least 0.01 ms, below timer noise), FASTER below −10%.
 */
function printCompare(runs, files) {
  const baseline = files.flatMap((file) => JSON.parse(readFileSync(resolve(file), "utf8")));
  const rows = [];
  let slower = 0;
  for (const r of runs) {
    const old = baseline.find((b) => runKey(b) === runKey(r));
    for (const m of r.results) {
      const was = old?.results.find((x) => x.name === m.name);
      const delta = was ? (m.median / was.median - 1) * 100 : NaN;
      const worse = delta > 10 && m.median - was.median >= 0.01;
      if (worse) slower += 1;
      const flag = worse ? "SLOWER" : delta < -10 ? "FASTER" : "";
      const pct = Number.isFinite(delta) ? `${delta > 0 ? "+" : ""}${delta.toFixed(0)}%` : "—";
      rows.push([runKey(r), m.name, fmt(was?.median), fmt(m.median), pct, flag]);
    }
  }
  printRows(["run", "measurement", "baseline med ms", "now med ms", "delta", ""], rows);
  console.log(`${slower} row(s) more than 10% slower than ${files.join(", ")}`);
}

/** The table of every measurement over every size, with scaling between the first and last. */
function printTable(runs) {
  const first = runs[0];
  const last = runs.at(-1);
  const ratio = last.facts.size / first.facts.size;
  const header = [
    "group",
    "measurement",
    ...runs.map((r) => `${r.facts.size} med/p95 ms`),
    "scale",
  ];
  const rows = first.results.map((m) => {
    const per = runs.map((r) => r.results.find((x) => x.name === m.name));
    const scale = per.at(-1) && per[0] ? per.at(-1).median / per[0].median : NaN;
    const flag = runs.length > 1 && scale > ratio * 1.5 ? " SUPERLINEAR" : "";
    return [
      m.group,
      m.name,
      ...per.map((x) => `${fmt(x?.median)} / ${fmt(x?.p95)}`),
      runs.length > 1 ? `${scale.toFixed(1)}x${flag}` : "",
    ];
  });
  printRows(header, rows);
  for (const r of runs) {
    const f = r.facts;
    const heap = f.heapMb;
    console.log(
      `${f.size} cards: ${f.cards} cards, ${f.links} links, ${f.trashItems} trash items, depth ≤ ${f.maxDepth}, ` +
        `${(f.serialisedBytes / 1024).toFixed(0)} KB serialised, ` +
        `${f.tools} ui tools, ${f.rowsExpandedAll} rows all-expanded; heap ${heap.start.toFixed(1)} → tree ${heap.tree.toFixed(1)} → warm ${heap.warm.toFixed(1)} → end ${heap.end.toFixed(1)} MB` +
        `${heap.gc ? "" : " (no gc)"}; audit ${f.auditEntries} entries, ${(f.auditBytes / 1024).toFixed(0)} KB`,
    );
  }
}

/** Top self-time functions of each profile written by this run, mapped through the source map. */
function printProfiles() {
  for (const [file, entry] of profiles) {
    const bundle = bundleOf(entry);
    const map = new SourceMap(JSON.parse(readFileSync(`${bundle}.map`, "utf8")));
    const profile = JSON.parse(readFileSync(join(profDir, file), "utf8"));
    const byId = new Map(profile.nodes.map((n) => [n.id, n]));
    const self = new Map();
    let total = 0;
    profile.samples.forEach((id, i) => {
      const dt = (profile.timeDeltas[i] ?? 0) / 1000;
      total += dt;
      const { callFrame: f } = byId.get(id);
      let where = f.url ? `${f.url.split("/").pop()}:${f.lineNumber + 1}` : "";
      if (f.url.endsWith(`${entry}.mjs`) && f.lineNumber >= 0) {
        const entry = map.findEntry(f.lineNumber, f.columnNumber);
        if (entry?.originalSource) {
          const src = entry.originalSource.replace(/^file:\/\//, "");
          where = `${relative(app, resolve(out, src))}:${entry.originalLine + 1}`;
        }
      }
      const key = `${f.functionName || "(anonymous)"} ${where}`.trim();
      self.set(key, (self.get(key) ?? 0) + dt);
    });
    console.log(`\n${relative(app, join(profDir, file))}: ${total.toFixed(0)} ms sampled`);
    const top = [...self].sort((a, b) => b[1] - a[1]).slice(0, Number(args.top ?? 15));
    for (const [key, ms] of top) {
      console.log(
        `  ${ms.toFixed(1).padStart(8)} ms ${((ms / total) * 100).toFixed(1).padStart(5)}%  ${key}`,
      );
    }
  }
}

mkdirSync(out, { recursive: true });
if (args.profile) mkdirSync(profDir, { recursive: true });
await build();
/** `run(size)` `--repeat` times; per row the sample with the lowest median. */
function best(size) {
  const repeats = Array.from({ length: Math.max(1, Number(args.repeat ?? 1)) }, () => run(size));
  const [first] = repeats;
  const results = first.results.map((m) =>
    repeats
      .map((r) => r.results.find((x) => x.name === m.name) ?? m)
      .reduce((a, b) => (b.median < a.median ? b : a)),
  );
  return { ...first, results };
}

const runs = sizes.map(best);
const uniform = runs.filter((r) => !r.facts.profile);
if (args.json) console.log(JSON.stringify(runs, null, 2));
else if (typeof args.compare === "string") printCompare(runs, args.compare.split(","));
else {
  if (uniform.length > 0) printTable(uniform);
  for (const r of runs.filter((x) => x.facts.profile)) printSkewed(r);
}
if (args.profile) printProfiles();
