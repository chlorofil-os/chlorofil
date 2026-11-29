/**
 * Shared harness of the `bench:core` entries (scripts/bench/core-bench.mjs, the uniform workspace,
 * and scripts/bench/skewed-bench.mjs, the skewed shapes): the options the runner
 * passes, timing loops with sorted-sample statistics, the heap probe, the built-in card types and
 * a headless store with the `workspace.*`, `ui.*` and `card.<type>.*` tools. Bundled into each
 * entry by scripts/bench-core.mjs.
 */
import {
  createAuditLog,
  createCommandRegistry,
  createStore,
  DEFAULT_LAYOUT_OPTIONS,
  reducer,
  registerCardType,
  registerCardTypeTools,
  registerWorkspaceTools,
} from "@/core";
import { containerType, noteType } from "@/builtins/types";
import { linkType } from "@/builtins/link";
import { trashType } from "@/builtins/trash";
import { registerUiTools } from "@/shell-common/tools/ui";

/** The JSON options object the runner passes as the first argument, over the defaults. */
export const options = {
  size: 2000,
  iterations: 30,
  warmup: 5,
  only: "",
  seed: 1,
  ...(process.argv[2] ? JSON.parse(process.argv[2]) : {}),
};
const only = options.only ? new RegExp(options.only, "i") : undefined;

/** Every measurement recorded so far, in order. */
export const results = [];

/** Sorted-sample statistics in ms. */
function stats(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  const at = (q) =>
    sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1))];
  return { median: at(0.5), p95: at(0.95), min: sorted[0], runs: sorted.length };
}

/** Records a measurement unless `--only` excludes it. */
export function record(group, name, samples, extra = {}) {
  results.push({ group, name, ...stats(samples), ...extra });
}

/** A row whose median and p95 are the differences of two measured rows' medians and p95s. */
export function derive(group, name, from, minus) {
  const a = results.find((r) => r.name === from);
  const b = results.find((r) => r.name === minus);
  if (!a || !b) return;
  results.push({ group, name, median: a.median - b.median, p95: a.p95 - b.p95, runs: a.runs });
}

/** Whether `--only` keeps the measurement `name`. */
export const wanted = (name) => !only || only.test(name);

/**
 * Times `fn` (no per-run setup): warm-up, then `iterations` samples; calls cheaper than 0.5 ms are
 * repeated inside a sample and averaged, so timer resolution does not dominate.
 */
export function bench(group, name, fn, extra) {
  if (!wanted(name)) return;
  for (let i = 0; i < options.warmup; i++) fn();
  const t0 = performance.now();
  fn();
  const once = performance.now() - t0;
  const reps = Math.min(2000, Math.max(1, Math.ceil(0.5 / Math.max(once, 0.0005))));
  const samples = [];
  for (let i = 0; i < options.iterations; i++) {
    const start = performance.now();
    for (let r = 0; r < reps; r++) fn();
    samples.push((performance.now() - start) / reps);
  }
  record(group, name, samples, extra);
}

/** Times `fn(setup())` per sample; `setup` is not timed. */
export function benchWith(group, name, setup, fn, extra) {
  if (!wanted(name)) return;
  for (let i = 0; i < options.warmup; i++) fn(setup());
  const samples = [];
  for (let i = 0; i < options.iterations; i++) {
    const input = setup();
    const start = performance.now();
    fn(input);
    samples.push(performance.now() - start);
  }
  record(group, name, samples, extra);
}

/** Async variant of `benchWith`: the time until the returned promise settles. */
export async function benchAsync(group, name, setup, fn, extra) {
  if (!wanted(name)) return;
  for (let i = 0; i < options.warmup; i++) await fn(setup());
  const samples = [];
  for (let i = 0; i < options.iterations; i++) {
    const input = setup();
    const start = performance.now();
    await fn(input);
    samples.push(performance.now() - start);
  }
  record(group, name, samples, extra);
}

/** Heap used in MB, after a full GC when node runs with `--expose-gc`. */
export function heapMb() {
  globalThis.gc?.();
  globalThis.gc?.();
  return process.memoryUsage().heapUsed / 1_048_576;
}

/** A no-op for the headless hooks. */
export const nothing = () => undefined;

/** Headless `ui.*` hooks (as shell-common/boot.ts): pins, sections and dock work, nothing shows. */
const HEADLESS_UI = {
  layout: DEFAULT_LAYOUT_OPTIONS,
  dock: true,
  panel: { localOpen: nothing, setLocalOpen: nothing, peeking: () => false, endPeek: nothing },
  hasTitle: () => false,
  beginRename: () => false,
  openSwitcher: nothing,
  openCardMenu: () => false,
  openSettings: nothing,
  openPicker: nothing,
};

const NO_HISTORY = {
  back: nothing,
  forward: nothing,
  canGoBack: () => false,
  canGoForward: () => false,
};

/** Registers the built-in card types the benchmark workspaces use. */
export function registerTypes() {
  registerCardType(containerType);
  registerCardType(noteType);
  registerCardType(linkType);
  registerCardType(trashType);
}

/** A store on `state` with an audit log and the `workspace.*`, `ui.*` and card-type tools. */
export function bootStore(state) {
  const store = createStore(reducer, state);
  const audit = createAuditLog();
  const registry = createCommandRegistry(store, { audit });
  registerWorkspaceTools(registry, {
    audit,
    copyLink: (id) => Promise.resolve({ url: id, copied: false }),
    history: NO_HISTORY,
  });
  registerUiTools(registry, HEADLESS_UI);
  registerCardTypeTools(registry);
  return { store, audit, registry };
}

/** A new tree object whose subtrees are all shared: a cold tree index, warm per-node caches. */
export const freshRoot = (state) => ({ ...state, tree: { ...state.tree } });

let unique = 0;

/** A counter shared by the entries for titles and ids no earlier sample used. */
export const nextUnique = () => ++unique;

/** A title no earlier sample used. */
export const nextTitle = () => `Bench title ${nextUnique()}`;

/** Writes the run's JSON (`facts`, `results`) for the runner. */
export function finish(facts) {
  process.stdout.write(JSON.stringify({ facts, results }));
}
