/**
 * The CI split of the browser suites over parallel jobs (`E2E_SHARD=<i>/<n>`, suites.mjs): every
 * job computes the same split and runs its own part. Each suite weighs what it took run alone
 * (`SUITE_SECONDS`), a suite running beside others (`jobs` at a time) a `1/jobs` share and a
 * `serial` one in full; a job also pays once for each build its suites need (`BUILD_SECONDS`) and
 * for the work it does besides the suites (`loads`, e.g. `check` on one job, the fuzz on another).
 * Heaviest suite first, each goes to the job it makes finish soonest (longest-processing-time
 * greedy), so the jobs end close together.
 */

/** Seconds each suite took run alone (one suite at a time); unknown ones 30. */
export const SUITE_SECONDS = {
  "highlight-criteria": 6,
  "view-ui-criteria": 15,
  "motion-criteria": 55,
  "motion-scale-criteria": 25,
  "tiles-criteria": 70,
  "tile-shapes-criteria": 21,
  "tiles-responsive-criteria": 17,
  "tile-preview-criteria": 25,
  "icons-layout-criteria": 4,
  "vue-shell-criteria": 59,
  "svelte-shell-criteria": 60,
  "solid-shell-criteria": 58,
  "lit-shell-criteria": 59,
  "wrappers-criteria": 26,
  "trash-criteria": 30,
  "activity-bin-criteria": 11,
  "lifecycle-criteria": 15,
  "history-backend-criteria": 10,
  "shortcuts-card-criteria": 4,
  "ui-polish-criteria": 56,
  "top-layer-criteria": 26,
  "ui-defects-criteria": 38,
  "ai-extensions-criteria": 11,
  "tool-approvals-criteria": 22,
  "files-blobs-criteria": 20,
  "layouts-selection-criteria": 37,
  "data-query-criteria": 17,
  "multi-workspace-criteria": 32,
  "tenancy-criteria": 33,
  "walkthrough-criteria": 10,
  "read-provision-criteria": 9,
  "small-gaps-criteria": 50,
  "core-performance-criteria": 74,
  "tool-registry-criteria": 33,
  "packaging-criteria": 53,
  "web-components-criteria": 17,
  "web-components-parity-b-criteria": 49,
  "framework-counters-criteria": 29,
  "assistant-dock-criteria": 52,
  "assistant-composer-criteria": 9,
  "dock-criteria": 49,
  "dock-tabs-criteria": 30,
  "tabs-layout-criteria": 30,
  "canvas-criteria": 30,
  "drag-drop-criteria": 6,
  "panel-resize-criteria": 12,
  "backend-http-criteria": 25,
  "backend-share-criteria": 34,
  "backend-notify-criteria": 48,
  "backend-watch-criteria": 30,
  "sync-criteria": 38,
  "architecture-fixes-criteria": 8,
  "shell-fixes-criteria": 16,
  "plugin-api-apps-criteria": 40,
  "placement-rules-criteria": 40,
  "move-copy-link-export-criteria": 46,
  "shell-customisation-criteria": 18,
  "naming-search-palette-criteria": 59,
  "path-context-rollups-criteria": 8,
  "card-types-criteria": 65,
  "theme-criteria": 57,
  "styling-tokens-criteria": 17,
  "navigation-criteria": 72,
  "card-toolbar-criteria": 29,
  "shell-basics-criteria": 67,
  "breadcrumb-overflow": 8,
  "prod-visual": 49,
};

/** Seconds each disk build takes (estimated; `variants` is four production builds). */
export const BUILD_SECONDS = {
  app: 25,
  variants: 100,
  backend: 25,
  "backend-dev": 25,
  demo: 30,
  rose: 25,
  story: 5,
  "prod-visual": 25,
};

/**
 * The suites of job `index` (1-based) of `count`, in `suites` order. `builds` maps a suite to the
 * builds it needs, `serial` holds the suites that run alone, `jobs` is how many run at once and
 * `loads` the seconds each job spends on other work (missing: 0).
 */
export function shardSuites(suites, { index, count, builds, serial, jobs, loads = [] }) {
  const plan = shardPlan(suites, { count, builds, serial, jobs, loads });
  const mine = new Set(plan[index - 1]?.suites ?? []);
  return suites.filter((name) => mine.has(name));
}

/** Every job's suites and estimated seconds (`shardSuites`' split, for reports). */
export function shardPlan(suites, { count, builds, serial, jobs, loads = [] }) {
  const weight = (name) => (SUITE_SECONDS[name] ?? 30) / (serial.has(name) ? 1 : jobs);
  const plan = Array.from({ length: count }, (_, i) => ({
    seconds: loads[i] ?? 0,
    suites: [],
    builds: new Set(),
  }));
  const extra = (job, name) =>
    (builds[name] ?? []).reduce(
      (sum, b) => sum + (job.builds.has(b) ? 0 : (BUILD_SECONDS[b] ?? 25)),
      0,
    );
  const order = [...suites].sort((a, b) => weight(b) - weight(a) || a.localeCompare(b));
  for (const name of order) {
    let best = plan[0];
    let bestEnd = Infinity;
    for (const job of plan) {
      const end = job.seconds + weight(name) + extra(job, name);
      if (end < bestEnd) {
        best = job;
        bestEnd = end;
      }
    }
    best.seconds = bestEnd;
    best.suites.push(name);
    for (const b of builds[name] ?? []) best.builds.add(b);
  }
  return plan.map((job) => ({
    seconds: Math.round(job.seconds),
    suites: job.suites,
    builds: [...job.builds],
  }));
}
