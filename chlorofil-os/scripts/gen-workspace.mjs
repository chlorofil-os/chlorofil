#!/usr/bin/env node
/**
 * Workspace data for checking the real app by hand: writes a `chlorofil.workspace` export file
 * (spec 06-persistence-sync §3) to load with Import workspace (workspace menu, or the empty root's
 * "Import workspace…"). Deterministic per seed; trash dates are relative to now, so items survive
 * the boot purge (30-day retention). Files go to the gitignored test/e2e/out/workspaces/, which the dev
 * server also serves: http://<host>:9000/test/e2e/out/workspaces/<name>.json.
 *
 * Profiles:
 *   showcase  ~190 cards: an agency workspace with clients, projects and notes, an inbox, a reading
 *             list of link cards, a long note, a 60-child grid, an 8-level chain for breadcrumbs,
 *             empty containers, long / non-Latin titles, a broken link and a trash with items.
 *   scale     the showcase plus random fill up to `--cards` (default 2000) for performance feel.
 *   skewed    the showcase plus extreme shapes: one card with `--wide` direct children (default
 *             2000), a `--deep`-level chain (default 300), `--hot` link cards to one target
 *             (default 500), a trash of `--trashed` items (default 500) and a ~95,000-character
 *             note (the limit is 100,000).
 *
 * Load one in the dev host page with `?workspace=<name>` (src/devParams.ts). The shapes live in
 * scripts/bench/workspace-shapes.mjs, shared with `bench:core`'s skewed rows.
 *
 * Usage: node scripts/gen-workspace.mjs [--profile showcase|scale|skewed]
 *        [--cards N] [--seed N]
 *        [--wide N] [--deep N] [--hot N] [--trashed N]
 *        [--out file.json]
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { buildWorkspace } from "./bench/workspace-shapes.mjs";

const app = resolve(import.meta.dirname, "..");
const dir = join(app, "test", "e2e", "out", "workspaces");

const PROFILES = ["showcase", "scale", "skewed"];

/** Command-line options: `--name value` pairs. */
function options(argv) {
  const opts = {
    profile: "showcase",
    cards: 2000,
    seed: 1,
    wide: 2000,
    deep: 300,
    hot: 500,
    trashed: 500,
  };
  const numeric = ["cards", "seed", "wide", "deep", "hot", "trashed"];
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i].replace(/^--/, "");
    const value = argv[i + 1];
    if (value === undefined) throw new Error(`Missing value for ${argv[i]}`);
    opts[key] = numeric.includes(key) ? Number(value) : value;
  }
  if (!PROFILES.includes(opts.profile)) throw new Error(`--profile ${PROFILES.join("|")}`);
  if (!Number.isInteger(opts.cards) || opts.cards < 1) throw new Error("--cards: positive integer");
  return opts;
}

/** Writes `tree` as an export file to `file`; logs the card count. */
function write(file, tree, count, exportedAt) {
  mkdirSync(dirname(file), { recursive: true });
  const payload = { format: "chlorofil.workspace", exportedAt, tree };
  writeFileSync(file, `${JSON.stringify(payload)}\n`);
  console.log(`gen-workspace: ${count} cards → ${relative(process.cwd(), file)}`);
}

const opts = options(process.argv.slice(2));
const { root, count } = buildWorkspace(opts);
const name = opts.profile === "scale" ? `scale-${opts.cards}` : opts.profile;
const file = opts.out ? resolve(opts.out) : join(dir, `${name}.json`);
write(file, root, count, new Date().toISOString());
