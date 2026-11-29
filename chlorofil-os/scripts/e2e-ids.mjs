#!/usr/bin/env node
/**
 * Lists every check id of the browser suites by a static scan: the first argument of each
 * `R.record(…)` / `R.check(…)` call (also `REPORT.` and `reporter.`) in `test/e2e/<suite>.mjs`, as
 * written in the source (template literals keep their `${…}`; a tag a suite adds at run time, such
 * as lifecycle-criteria's `tagged()` view, is not applied; a call whose first argument is not a
 * literal is a reporter wrapper and is skipped). Lines are `<suite>\t<id>`, then one
 * `<suite>: <n>` count per suite and the total, so two runs can be diffed.
 *
 * Usage: node scripts/e2e-ids.mjs [--counts] [--ref <git ref>] [suite ...]
 *   --counts       only the per-suite counts and the total
 *   --ref <ref>    scan the suites of a commit (`git show <ref>:chlorofil-os/test/e2e/<suite>.mjs`)
 *                  instead of the working tree, e.g. `--ref HEAD` for a before / after diff
 *   suite ...      names with or without `.mjs`; default every suite file in test/e2e/
 */
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const E2E = join(import.meta.dirname, "..", "test", "e2e");

/** The repository root, where git paths start. */
const REPO = join(import.meta.dirname, "..", "..");

/** test/e2e/*.mjs files that are not suites. */
const NOT_SUITES = new Set(["lib", "native", "record", "setup", "suites", "worker"]);

/** A reporter call whose first argument is the check id. */
const CALL = /\b(?:R|REPORT|reporter)\.(?:record|check)\(/g;

/** Parsed command line: `counts`, `ref` and the suite names asked for. */
function parseArgs(argv) {
  const out = { counts: false, ref: null, suites: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--counts") out.counts = true;
    else if (a === "--ref") out.ref = argv[++i];
    else if (a === "-h" || a === "--help") out.help = true;
    else out.suites.push(a.replace(/\.mjs$/, ""));
  }
  return out;
}

/** Suite names in test/e2e/ of the working tree, or of `ref`. */
function listSuites(ref) {
  const files = ref
    ? execFileSync("git", ["ls-tree", "--name-only", ref, "chlorofil-os/test/e2e/"], { cwd: REPO })
        .toString()
        .split("\n")
        .map((p) => p.split("/").pop())
    : readdirSync(E2E);
  return files
    .filter((f) => f.endsWith(".mjs"))
    .map((f) => f.slice(0, -4))
    .filter((n) => !NOT_SUITES.has(n))
    .sort();
}

/** Source text of one suite from the working tree, or from `ref`. */
function readSuite(name, ref) {
  if (!ref) return readFileSync(join(E2E, `${name}.mjs`), "utf8");
  return execFileSync("git", ["show", `${ref}:chlorofil-os/test/e2e/${name}.mjs`], {
    cwd: REPO,
    maxBuffer: 64 * 1024 * 1024,
  }).toString();
}

/** Index just past the string or template literal that starts at `i` (its quote character). */
function skipLiteral(src, i) {
  const q = src[i];
  let j = i + 1;
  while (j < src.length) {
    const c = src[j];
    if (c === "\\") j += 2;
    else if (c === q) return j + 1;
    else if (q === "`" && c === "$" && src[j + 1] === "{") j = skipBraces(src, j + 1);
    else j++;
  }
  return j;
}

/** Index just past the `{…}` group that starts at `i`, skipping literals inside it. */
function skipBraces(src, i) {
  let depth = 0;
  let j = i;
  while (j < src.length) {
    const c = src[j];
    if (c === "'" || c === '"' || c === "`") {
      j = skipLiteral(src, j);
      continue;
    }
    if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return j + 1;
    j++;
  }
  return j;
}

/** Index of the first non-blank, non-comment character at or after `i`. */
function skipBlank(src, i) {
  let j = i;
  for (;;) {
    while (/\s/.test(src[j] ?? "")) j++;
    if (src.startsWith("//", j)) j = src.indexOf("\n", j) + 1 || src.length;
    else if (src.startsWith("/*", j)) j = src.indexOf("*/", j) + 2;
    else return j;
  }
}

/** The check ids of one suite's source, in source order. */
function ids(src) {
  const out = [];
  for (const m of src.matchAll(CALL)) {
    const start = skipBlank(src, m.index + m[0].length);
    const c = src[start];
    if (c === "'" || c === '"' || c === "`") {
      const end = skipLiteral(src, start);
      out.push(src.slice(start + 1, end - 1).replace(/\s*\n\s*/g, " "));
    }
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
if (args.help) {
  console.log(readFileSync(import.meta.filename, "utf8").match(/\/\*\*([\s\S]*?)\*\//)[1]);
  process.exit(0);
}
const suites = args.suites.length ? args.suites : listSuites(args.ref);
const counts = [];
for (const name of suites) {
  const list = ids(readSuite(name, args.ref));
  counts.push([name, list.length]);
  if (!args.counts) for (const id of list) console.log(`${name}\t${id}`);
}
for (const [name, n] of counts) console.log(`${name}: ${n}`);
console.log(`total: ${counts.reduce((s, [, n]) => s + n, 0)}`);
