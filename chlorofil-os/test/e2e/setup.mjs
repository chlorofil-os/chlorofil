/**
 * Global setup of the browser suites (vitest.config.e2e.mjs). Builds what the selected suites
 * serve from disk (the app's dist/, the layout variants, the backend variant, the Rose theme
 * build, the className story, the fixture framework demo build; `SUITE_BUILDS`) into
 * test/e2e/out/builds (packaging-criteria builds, packs and installs the packages itself, under
 * tmp/9d), starts a Vite dev server on a free 127.0.0.1 port and warms it up. The suites get it
 * as E2E_BASE_URL (lib.mjs `BASE_URL`), and the run's folder test/e2e/out/runs/<timestamp>/ as
 * E2E_RUN_DIR: each writes its log `<suite>.log` and result `<suite>.json` there (worker.mjs,
 * lib.mjs).
 *
 * E2E_SHELL=<name>[,<name>…] names the shell host pages (hosts.mjs, spec 10-shell-conformance §1;
 * `react`, `wc`, `vue`, `svelte`, `solid`, `lit`, the `wc-<framework>` wrappers) the shell-generic
 * suites (`SHELL_SUITES`) run on; a name that is not registered fails the run here. Unset, each
 * keeps its hosts: `react` and `wc` (on CI `react`) for the suites with checks in both shells
 * (`shellHosts()`), `react` for the others (`suiteShell()` in lib.mjs). In such a suite the checks written for `wc`
 * only run when `wc` is named, and the React checks (`react`) on every other named host; checks
 * on a production build of the React app (variants, backend-dev, Rose) stay on it.
 *
 * Recording (local runs; off when CI is set unless E2E_RECORD=1, off locally with E2E_RECORD=0):
 * each suite loads record.mjs first, so every browser context records video and every page still
 * open at its context's close gets a final screenshot, under the run folder's `<suite>/`; the
 * screenshots a suite writes to test/e2e/out/ during its run (and prod-visual's report) are copied
 * there too, and the run folder's index.html links them all. After the run a suite's clips (one
 * per browser context, named in close order) are joined into one `<suite>/<suite>.webm` with the
 * system `ffmpeg` (each scaled and padded to 1280×800); without ffmpeg on PATH the page plays the
 * clips back to back instead (Playwright's bundled ffmpeg cannot join files). Recordings of runs
 * older than the newest E2E_KEEP_RUNS (default 5) are deleted; their logs stay.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer as createNetServer } from "node:net";
import { join, relative } from "node:path";
import { build as esbuild } from "esbuild";
import { build, createServer } from "vite";
import { chromium } from "@playwright/test";
import { demoBuildPlugins } from "./fixtures/host/demoBuild.mjs";
import { HOST_NAMES, host, requestedShells, unknownShells } from "./hosts.mjs";
import { SUITE_BUILDS, selectedSuites, shardLine, suiteFile } from "./suites.mjs";

const HERE = import.meta.dirname;
const APP = join(HERE, "..", "..");
const OUT = join(HERE, "out");
const BUILDS = join(OUT, "builds");
const FIXTURES = join(HERE, "fixtures");
const CONFIG = join(APP, "vite.config.ts");
const MAIN = join(APP, host("react").entry);
const INDEX_CSS = join(APP, "src", "index.css");

/**
 * Production builds that shell-basics and naming-search-palette serve from disk: the app as is
 * (`default`, null) and with the public mount's Phase 4b `layout` option set.
 */
const VARIANTS = {
  default: null,
  "lock-cards": '{ default: "cards", userCanChange: false }',
  "default-classic": '{ default: "classic", userCanChange: true }',
  "lock-classic": '{ default: "classic", userCanChange: false }',
};

/**
 * The backend variant (the backend suites): the public mount's `backend` option from the page URL,
 * `?backend=<base URL>&ws=<workspace id>[&token=<bearer token>][&cookie][&poll=<seconds>]`,
 * so a suite points it at the contract fake it started (share checks: `token=user:<name>` names
 * the user, L4; `cookie` sets `credentials: "include"`) and shortens the poll interval
 * (`pollSeconds`); `ws` is the workspace a fresh profile opens first (decision 250).
 */
const BACKEND_MOUNT = `const query = new URLSearchParams(location.search);
const token = query.get("token");
const poll = query.get("poll");
mountChlorofil(container, {
  backend: {
    baseUrl: query.get("backend") ?? "",
    workspaceId: query.get("ws") ?? "",
    ...(token ? { getToken: () => Promise.resolve(token) } : {}),
    ...(query.has("cookie") ? { credentials: "include" } : {}),
    ...(poll ? { pollSeconds: Number(poll) } : {}),
  },
});`;

/** The mount line of src/main.tsx that the variant and backend builds replace. */
const MOUNT_LINE = /^mountChlorofil\(container, options\);$/m;

/**
 * The prod-visual build's mount: the assistant on the endpoint `/assistant` (the suite's server
 * proxies it to the contract fake) for the suite's workspace id.
 */
const PROD_VISUAL_MOUNT = `mountChlorofil(container, {
  assistant: { endpoint: { baseUrl: "/assistant", workspaceId: "7e1a0000-0000-4000-8000-00000000c0de" } },
});`;

/** Whether suites record video and keep screenshots (see the file header). */
const RECORD = process.env.E2E_RECORD ? process.env.E2E_RECORD !== "0" : !process.env.CI;

/** How many recorded runs keep their videos and screenshots. */
const KEEP_RUNS = Number(process.env.E2E_KEEP_RUNS ?? 5);

/** A Vite plugin that rewrites one source file before any other plugin sees it. */
function rewrite(file, change) {
  return {
    name: "e2e-rewrite",
    enforce: "pre",
    transform(code, id) {
      if (id.split("?")[0] !== file) return null;
      const next = change(code);
      if (next === code) throw new Error(`e2e-rewrite: ${file} unchanged`);
      return next;
    },
  };
}

/**
 * Build of the app with `plugins` added, into `outDir`. Vite sets NODE_ENV for the whole process
 * on the first build; it is reset so each build, and the dev server after them, resolves it from
 * its own mode as a fresh CLI process would. `nodeEnv` sets it for this build instead:
 * `import.meta.env.DEV` follows NODE_ENV, not the mode.
 */
async function buildApp(outDir, plugins = [], mode = "production", nodeEnv = undefined) {
  delete process.env.NODE_ENV;
  if (nodeEnv) process.env.NODE_ENV = nodeEnv;
  await build({
    configFile: CONFIG,
    root: APP,
    mode,
    logLevel: "warn",
    plugins,
    build: { outDir, emptyOutDir: true },
  });
}

/** What the suites read from disk instead of the dev server: only the builds in `needed`. */
async function prepare(needed) {
  rmSync(BUILDS, { recursive: true, force: true });
  if (needed.has("app")) await buildApp(join(APP, "dist"));
  for (const [name, layout] of Object.entries(needed.has("variants") ? VARIANTS : {})) {
    const mount = rewrite(MAIN, (code) =>
      code.replace(MOUNT_LINE, `mountChlorofil(container, { layout: ${layout} });`),
    );
    await buildApp(join(BUILDS, "variants", name), layout ? [mount] : []);
  }
  if (needed.has("backend")) {
    const backend = rewrite(MAIN, (code) => code.replace(MOUNT_LINE, BACKEND_MOUNT));
    await buildApp(join(BUILDS, "backend"), [backend]);
  }
  if (needed.has("backend-dev")) {
    const backend = rewrite(MAIN, (code) => code.replace(MOUNT_LINE, BACKEND_MOUNT));
    await buildApp(join(BUILDS, "backend-dev"), [backend], "development", "development");
  }
  if (needed.has("prod-visual")) {
    const assistant = rewrite(MAIN, (code) => code.replace(MOUNT_LINE, PROD_VISUAL_MOUNT));
    await buildApp(join(BUILDS, "prod-visual"), [assistant]);
  }
  if (needed.has("demo")) await buildApp(join(BUILDS, "demo"), demoBuildPlugins());
  if (needed.has("rose")) await buildRose();
  if (needed.has("story")) await buildStory();
}

/** The Rose theme build (styling-tokens): index.css with fixtures/rose-theme.css appended. */
async function buildRose() {
  const rose = readFileSync(join(FIXTURES, "rose-theme.css"), "utf8");
  const theme = rewrite(INDEX_CSS, (code) => {
    const at = code.indexOf("@tailwind utilities;");
    if (at < 0) throw new Error('index.css has no "@tailwind utilities;"');
    return `${code.slice(0, at + "@tailwind utilities;".length)}\n\n${rose}`;
  });
  await buildApp(join(BUILDS, "rose"), [theme], "development");
}

/** The className story bundle (styling-tokens). */
async function buildStory() {
  await esbuild({
    entryPoints: [join(FIXTURES, "classname-story.tsx")],
    outfile: join(BUILDS, "story.js"),
    bundle: true,
    format: "iife",
    jsx: "automatic",
    alias: { "@": join(APP, "src") },
    define: { "process.env.NODE_ENV": '"development"', "import.meta.env.DEV": "true" },
    logLevel: "warning",
  });
}

/** A port nothing listens on right now. */
function freePort() {
  return new Promise((resolve, reject) => {
    const probe = createNetServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

/**
 * Opens every host page in a browser (headless unless `E2E_HEADED=1`, as `launch` in lib.mjs) so
 * Vite's dependency optimisation has finished before a suite starts: the optimiser misses some
 * hosts' dependencies (`vue`, `lit`) in its scan, and finding them later re-optimises and reloads
 * every open page, including other suites' pages when they share the dev server (`E2E_JOBS`). A
 * second pass with the react page open throws if a host still reloads it.
 */
async function warmUp(url) {
  const browser = await chromium.launch({ headless: process.env.E2E_HEADED !== "1" });
  const open = (page, name) =>
    page.goto(`${url}${host(name).page}`, { waitUntil: "networkidle", timeout: 120000 });
  try {
    for (const name of HOST_NAMES) {
      const page = await browser.newPage();
      await open(page, name);
      await page.close();
    }
    const page = await browser.newPage();
    await open(page, "react");
    await page.locator("main[data-chlorofil-card]").waitFor({ state: "visible", timeout: 60000 });
    if (!(await page.evaluate(() => "registry" in (window.__chlorofil ?? {}))))
      throw new Error("dev server is not in development mode (no window.__chlorofil)");
    const reloads = new Set();
    let opening = "";
    page.on("framenavigated", (frame) => {
      if (frame === page.mainFrame()) reloads.add(opening);
    });
    for (const name of HOST_NAMES.filter((n) => n !== "react")) {
      opening = name;
      const other = await browser.newPage();
      await open(other, name);
      await other.close();
    }
    if (reloads.size)
      throw new Error(`warm-up: opening ${[...reloads].join(", ")} still reloads open pages`);
  } finally {
    await browser.close();
  }
}

/** Whether a system `ffmpeg` is on PATH (checked once). */
const HAS_FFMPEG = spawnSync("ffmpeg", ["-hide_banner", "-version"]).status === 0;

/**
 * Joins suite `name`'s clips in `recordDir/video` (close-order names first, then any left with
 * Playwright's names) into `recordDir/<name>.webm`: each re-encoded to 1280×800 at 25 fps, then
 * concatenated without re-encoding. Returns whether the file was written.
 */
function joinVideos(name, recordDir) {
  const dir = join(recordDir, "video");
  if (!HAS_FFMPEG || !existsSync(dir)) return false;
  const numbered = (f) => /^\d+\.webm$/.test(f);
  const clips = readdirSync(dir)
    .filter((f) => f.endsWith(".webm"))
    .sort((a, b) => Number(numbered(b)) - Number(numbered(a)) || a.localeCompare(b));
  if (clips.length === 0) return false;
  const parts = join(recordDir, ".parts");
  mkdirSync(parts, { recursive: true });
  const fit =
    "scale=1280:800:force_original_aspect_ratio=decrease,pad=1280:800:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=25";
  const list = [];
  for (const [i, clip] of clips.entries()) {
    const part = join(parts, `${String(i).padStart(4, "0")}.webm`);
    const r = spawnSync("ffmpeg", [
      ...["-y", "-loglevel", "error", "-i", join(dir, clip), "-vf", fit, "-an"],
      ...["-c:v", "libvpx", "-deadline", "realtime", "-cpu-used", "8", "-b:v", "1M", part],
    ]);
    if (r.status === 0) list.push(`file '${part}'`);
  }
  const listFile = join(parts, "list.txt");
  writeFileSync(listFile, `${list.join("\n")}\n`);
  const r = list.length
    ? spawnSync("ffmpeg", [
        ...["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", listFile],
        ...["-c", "copy", join(recordDir, `${name}.webm`)],
      ])
    : { status: 1 };
  rmSync(parts, { recursive: true, force: true });
  return r.status === 0;
}

/** Files under `dir` (recursively) whose name matches `re`, as paths relative to `base`. */
function filesIn(dir, re, base) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true })
    .map(String)
    .filter((f) => re.test(f))
    .sort()
    .map((f) => relative(base, join(dir, f)));
}

/** Writes `runDir/index.html` of run `tag`: per suite its result, log, videos and screenshots. */
function writeIndex(runDir, tag, rows) {
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const sections = rows.map(({ name, line, code }) => {
    const dir = join(runDir, name);
    const videos = filesIn(join(dir, "video"), /\.webm$/, runDir);
    const joined = existsSync(join(dir, `${name}.webm`)) ? `${name}/${name}.webm` : null;
    const shots = filesIn(dir, /\.png$/, runDir);
    const report = existsSync(join(dir, "prod-visual", "index.html"))
      ? `<p><a href="${name}/prod-visual/index.html">prod-visual report</a></p>`
      : "";
    return `<section class="${code === 0 ? "ok" : "fail"}">
<h2>${esc(name)} — ${code === 0 ? "passed" : "FAILED"}</h2>
<p><code>${esc(line)}</code> · <a href="${esc(name)}.log">log</a></p>${report}
${joined ? `<video class="full" controls preload="metadata" src="${esc(joined)}"></video><p>Clips, one per browser context:</p>` : ""}
${videos.length ? `<video class="play${joined ? " hidden" : ""}" controls preload="metadata" data-clips="${esc(JSON.stringify(videos))}"></video><p class="clips">${videos.map((v, i) => `<a href="${esc(v)}" data-i="${i}">${i + 1}</a>`).join(" ")}</p>` : ""}
<div class="shots">${shots.map((p) => `<a href="${esc(p)}"><img loading="lazy" src="${esc(p)}" title="${esc(p)}"></a>`).join("")}</div>
</section>`;
  });
  writeFileSync(
    join(runDir, "index.html"),
    `<!doctype html><meta charset="utf-8"><title>e2e ${esc(tag)}</title>
<style>body{font:14px system-ui;margin:2rem}section{border-left:4px solid #2a2;padding:0 1rem;margin:1.5rem 0}
.fail{border-color:#c22}video.play,video.full{width:960px;display:block;background:#000}video.hidden{display:none}.clips a{margin-right:.4rem}.clips a.on{font-weight:700}.shots img{width:240px;margin:.25rem;border:1px solid #ccc}</style>
<h1>e2e run ${esc(tag)}</h1>${sections.join("\n")}
<script>
for (const video of document.querySelectorAll("video.play:not(.hidden)")) {
  const clips = JSON.parse(video.dataset.clips);
  const links = [...video.nextElementSibling.querySelectorAll("a")];
  let at = 0;
  const show = (i, play) => {
    at = i;
    video.src = clips[i];
    links.forEach((a, j) => a.classList.toggle("on", j === i));
    if (play) video.play();
  };
  video.addEventListener("ended", () => at + 1 < clips.length && show(at + 1, true));
  links.forEach((a, i) => a.addEventListener("click", (e) => (e.preventDefault(), show(i, true))));
  show(0, false);
}
</script>\n`,
  );
}

/** Deletes the per-suite recording folders of all but the newest `KEEP_RUNS` recorded runs. */
function pruneRecordings() {
  const runs = join(OUT, "runs");
  const recorded = readdirSync(runs)
    .filter((d) => existsSync(join(runs, d, "index.html")))
    .sort()
    .reverse();
  for (const d of recorded.slice(KEEP_RUNS)) {
    for (const entry of readdirSync(join(runs, d), { withFileTypes: true })) {
      if (entry.isDirectory()) rmSync(join(runs, d, entry.name), { recursive: true, force: true });
    }
  }
}

/** The results the suites of this run wrote (`<key>.json` in `runDir`), by key. */
function resultsIn(runDir) {
  const rows = new Map();
  for (const file of readdirSync(runDir).filter((f) => f.endsWith(".json"))) {
    const row = JSON.parse(readFileSync(join(runDir, file), "utf8"));
    rows.set(row.name, row);
  }
  return rows;
}

/**
 * Starts the run: validates E2E_SHELL, builds, starts and warms the dev server, and sets
 * E2E_BASE_URL, E2E_RUN_DIR and E2E_RECORDING for the suites. `project.vitest.filenamePattern`
 * holds the suite names given on the command line. Returns the teardown: stops the server, joins the
 * recordings, writes summary.txt and (when recording) index.html.
 */
export default async function setup(project) {
  const unknownHosts = unknownShells();
  if (unknownHosts.length)
    throw new Error(
      `unknown shell host(s) in E2E_SHELL: ${unknownHosts.join(", ")}; registered: ${HOST_NAMES.join(", ")}`,
    );
  const patterns = project.vitest.filenamePattern ?? [];
  const suites = selectedSuites().filter(
    (name) => !patterns.length || patterns.some((p) => suiteFile(name).includes(p)),
  );
  if (shardLine()) console.log(shardLine());
  const tag = new Date().toISOString().replace(/[:.]/g, "-");
  const runDir = join(OUT, "runs", tag);
  mkdirSync(runDir, { recursive: true });

  const needed = new Set(suites.flatMap((name) => SUITE_BUILDS[name] ?? []));
  console.log(`e2e: building ${needed.size ? [...needed].join(", ") : "nothing"}`);
  await prepare(needed);
  delete process.env.NODE_ENV;

  const port = await freePort();
  const server = await createServer({
    configFile: CONFIG,
    root: APP,
    logLevel: "warn",
    clearScreen: false,
    optimizeDeps: { entries: [host("react").html] },
    server: { host: "127.0.0.1", port, strictPort: true, watch: { ignored: ["**/test/e2e/**"] } },
  });
  await server.listen();
  const baseUrl = `http://127.0.0.1:${port}/`;
  try {
    await warmUp(baseUrl);
  } catch (error) {
    await server.close();
    throw error;
  }
  console.log(`e2e: dev server ${baseUrl}; logs ${runDir}`);
  process.env.E2E_BASE_URL = baseUrl;
  process.env.E2E_RUN_DIR = runDir;
  if (RECORD) process.env.E2E_RECORDING = "1";
  else delete process.env.E2E_RECORDING;

  return async () => {
    await server.close();
    const found = resultsIn(runDir);
    const one = (requestedShells() ?? []).length <= 1;
    const missing = one ? suites.filter((name) => !found.has(name)) : [];
    const rows = [
      ...found.values(),
      ...missing.map((name) => ({ name, code: 1, line: `${name} exit=1 :: (no summary line)` })),
    ];
    writeFileSync(join(runDir, "summary.txt"), `${rows.map((row) => row.line).join("\n")}\n`);
    if (RECORD) {
      for (const { name } of rows) joinVideos(name, join(runDir, name));
      writeIndex(runDir, tag, rows);
      pruneRecordings();
      console.log(`e2e: recordings ${join(runDir, "index.html")}`);
    }
    const passed = rows.filter((row) => row.code === 0).length;
    console.log(`e2e: ${passed}/${rows.length} suites passed`);
  };
}
