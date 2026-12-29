/**
 * The browser suites and how a run picks them (`npm run test:e2e`, vitest.config.e2e.mjs): every
 * suite, the shell-generic ones, the ones that run alone, the builds each reads from disk, and the
 * selection of a run. A suite is `<name>.mjs` in this directory; its header says what it covers.
 * specs/spec/10-shell-conformance.md §2 lists the suites per feature, specs/plan/README.md per phase.
 *
 * Env: E2E_SUITES=shell-suites picks `SHELL_SUITES` (CI runs them with E2E_SHELL=wc,
 * E2E_SHELL=vue, E2E_SHELL=svelte, E2E_SHELL=solid and E2E_SHELL=lit); E2E_SHARD=<i>/<n> keeps
 * only job i's part of an n-way split (CI's parallel jobs, shard.mjs),
 * E2E_SHARD_LOADS=<s1>,<s2>,… the seconds each job spends on other work (check, fuzz);
 * E2E_JOBS=<n> suites at once (default 2 locally, 1 on CI). Suite names on the command line narrow
 * the selection further.
 */
import { join } from "node:path";
import { shardPlan, shardSuites } from "./shard.mjs";

/** Every suite, in run order. */
export const SUITES = [
  "highlight-criteria",
  "view-ui-criteria",
  "motion-criteria",
  "motion-scale-criteria",
  "tiles-criteria",
  "tile-shapes-criteria",
  "tiles-responsive-criteria",
  "tile-preview-criteria",
  "icons-layout-criteria",
  "vue-shell-criteria",
  "svelte-shell-criteria",
  "solid-shell-criteria",
  "lit-shell-criteria",
  "wrappers-criteria",
  "trash-criteria",
  "activity-bin-criteria",
  "lifecycle-criteria",
  "history-backend-criteria",
  "shortcuts-card-criteria",
  "ui-polish-criteria",
  "top-layer-criteria",
  "ui-defects-criteria",
  "ai-extensions-criteria",
  "tool-approvals-criteria",
  "files-blobs-criteria",
  "layouts-selection-criteria",
  "data-query-criteria",
  "multi-workspace-criteria",
  "tenancy-criteria",
  "walkthrough-criteria",
  "read-provision-criteria",
  "small-gaps-criteria",
  "core-performance-criteria",
  "tool-registry-criteria",
  "packaging-criteria",
  "web-components-criteria",
  "web-components-parity-b-criteria",
  "framework-counters-criteria",
  "assistant-dock-criteria",
  "assistant-composer-criteria",
  "dock-criteria",
  "dock-tabs-criteria",
  "tabs-layout-criteria",
  "canvas-criteria",
  "drag-drop-criteria",
  "panel-resize-criteria",
  "backend-http-criteria",
  "backend-share-criteria",
  "backend-notify-criteria",
  "backend-watch-criteria",
  "sync-criteria",
  "architecture-fixes-criteria",
  "shell-fixes-criteria",
  "plugin-api-apps-criteria",
  "placement-rules-criteria",
  "move-copy-link-export-criteria",
  "shell-customisation-criteria",
  "naming-search-palette-criteria",
  "path-context-rollups-criteria",
  "card-types-criteria",
  "theme-criteria",
  "styling-tokens-criteria",
  "navigation-criteria",
  "card-toolbar-criteria",
  "shell-basics-criteria",
  "breadcrumb-overflow",
  "prod-visual",
];

/**
 * The shell-generic suites: their host pages come from E2E_SHELL (`shellHosts()` or
 * `suiteShell()`), so the conformance gate of a shell is these suites on its host page (spec
 * 10-shell-conformance).
 */
export const SHELL_SUITES = [
  "highlight-criteria",
  "view-ui-criteria",
  "motion-criteria",
  "motion-scale-criteria",
  "tiles-criteria",
  "tile-shapes-criteria",
  "tiles-responsive-criteria",
  "tile-preview-criteria",
  "icons-layout-criteria",
  "tool-approvals-criteria",
  "shortcuts-card-criteria",
  "ui-polish-criteria",
  "top-layer-criteria",
  "ui-defects-criteria",
  "layouts-selection-criteria",
  "small-gaps-criteria",
  "core-performance-criteria",
  "assistant-dock-criteria",
  "assistant-composer-criteria",
  "dock-criteria",
  "dock-tabs-criteria",
  "tabs-layout-criteria",
  "canvas-criteria",
  "drag-drop-criteria",
  "panel-resize-criteria",
  "shell-fixes-criteria",
  "placement-rules-criteria",
  "move-copy-link-export-criteria",
  "naming-search-palette-criteria",
  "card-types-criteria",
  "theme-criteria",
  "styling-tokens-criteria",
  "navigation-criteria",
  "card-toolbar-criteria",
  "shell-basics-criteria",
  "tenancy-criteria",
];

/** How many suites run at once: `E2E_JOBS`, else 2 locally and 1 on CI. */
export const JOBS = Math.max(
  1,
  Math.floor(Number(process.env.E2E_JOBS ?? (process.env.CI ? 1 : 2))) || 1,
);

/**
 * Suites that run alone, after the others: their checks time the page (saves, performance) or
 * they build and install packages, so a suite running beside them would skew or race them.
 */
export const SERIAL = new Set([
  "shell-basics-criteria",
  "core-performance-criteria",
  "sync-criteria",
  "packaging-criteria",
  "prod-visual",
]);

/**
 * The production builds each suite reads from disk (`app` = chlorofil-os/dist, `variants`,
 * `backend`, `rose`, `story`, `prod-visual` = the app with an assistant endpoint; `backend-dev`
 * is the backend variant in development mode, so `window.__chlorofil.registry` exists for tool
 * calls; `demo` is the production build with the fixture framework counters in,
 * fixtures/host/demoBuild.mjs, plan Phase 9c); a suite not listed needs none. A run builds the
 * union for its suites, so the full run builds them all.
 */
export const SUITE_BUILDS = {
  "files-blobs-criteria": ["backend-dev"],
  "canvas-criteria": ["backend-dev"],
  "lifecycle-criteria": ["backend-dev"],
  "history-backend-criteria": ["backend-dev"],
  "data-query-criteria": ["backend-dev"],
  "multi-workspace-criteria": ["backend-dev"],
  "tenancy-criteria": ["backend-dev"],
  "framework-counters-criteria": ["app", "demo"],
  "assistant-dock-criteria": ["app", "backend-dev"],
  "backend-http-criteria": ["backend"],
  "backend-share-criteria": ["backend-dev"],
  "backend-notify-criteria": ["backend-dev", "backend"],
  "backend-watch-criteria": ["backend-dev"],
  "placement-rules-criteria": ["backend-dev"],
  "sync-criteria": ["backend-dev"],
  "shell-fixes-criteria": ["backend-dev"],
  "naming-search-palette-criteria": ["variants"],
  "card-types-criteria": ["app"],
  "styling-tokens-criteria": ["app", "rose", "story"],
  "shell-basics-criteria": ["variants"],
  "prod-visual": ["app", "prod-visual"],
};

/** Suite `name`'s file, relative to the app root. */
export const suiteFile = (name) => join("test", "e2e", `${name}.mjs`);

/** The split E2E_SHARD asks for, as `{ index, options }` for shard.mjs, or null. */
function shardOf(env) {
  const shard = /^(\d+)\/(\d+)$/.exec(env.E2E_SHARD ?? "");
  if (!shard) return null;
  const loads = (env.E2E_SHARD_LOADS ?? "").split(",").map((v) => Number(v) || 0);
  const options = {
    count: Number(shard[2]),
    builds: SUITE_BUILDS,
    serial: SERIAL,
    jobs: JOBS,
    loads,
  };
  return { index: Number(shard[1]), options };
}

/** The suites E2E_SUITES names: all of them, or the shell-generic ones. */
function groupOf(env) {
  const group = env.E2E_SUITES ?? "";
  if (group && group !== "shell-suites")
    throw new Error(`unknown E2E_SUITES "${group}": unset, or shell-suites`);
  return group ? SHELL_SUITES : SUITES;
}

/** The suites of this run, in run order: E2E_SUITES' group, then E2E_SHARD's part of it. */
export function selectedSuites(env = process.env) {
  const selected = groupOf(env);
  const shard = shardOf(env);
  return shard ? shardSuites(selected, { ...shard.options, index: shard.index }) : selected;
}

/** One line on E2E_SHARD's split (this job's suites and every job's estimated seconds), or "". */
export function shardLine(env = process.env) {
  const shard = shardOf(env);
  if (!shard) return "";
  const plan = shardPlan(groupOf(env), shard.options);
  const mine = selectedSuites(env).length;
  return `e2e: shard ${env.E2E_SHARD}: ${mine} suites; estimated ${plan.map((p) => `${p.seconds}s`).join(" / ")}`;
}
