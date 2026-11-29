#!/usr/bin/env node
/**
 * Bundle sizes, gzip -9, reported on demand (`npm run size`; not part of `npm run check`). Exit
 * code 1 only when a build fails.
 * - Core: the packaged `@chlorofil-os/core` build (packages.mjs), its `dist/index.js` bundled by
 *   the Vite lib build of core-lib.config.mjs, minified with esbuild. The package build is reused
 *   when newer than every `src/core` file (`buildStalePackages`), else rebuilt.
 * - Main chunk: the production build in `dist/` (`npm run build`; built here when absent), the
 *   JS `dist/index.html` loads at start (its module script and modulepreloads, the reference
 *   React shell, core and the built-in types).
 * - Framework runtimes: the e2e `demo` build (test/e2e/fixtures/host/demoBuild.mjs, the fixture
 *   counters in a production build) into test/e2e/out/size-demo, its `runtime-<fw>` chunks for Vue,
 *   Svelte, Solid and Lit.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { gzipSync } from "node:zlib";
import { build as viteApiBuild } from "vite";
import { demoBuildPlugins } from "../test/e2e/fixtures/host/demoBuild.mjs";
import { buildStalePackages, PACKAGES_DIR } from "./packages.mjs";

const FRAMEWORKS = ["vue", "svelte", "solid", "lit"];
const app = resolve(import.meta.dirname, "..");
const out = join(app, "test", "e2e", "out", "core-lib");
const vite = join(app, "node_modules", ".bin", "vite");
const config = join(app, "scripts", "core-lib.config.mjs");
const entry = join(PACKAGES_DIR, "core", "dist", "index.js");

/** Gzip -9 size in bytes. */
function gzipped(content) {
  return gzipSync(typeof content === "string" ? Buffer.from(content) : content, { level: 9 })
    .length;
}

/** Exits 1 with the build's output when it failed. */
function failOn(result) {
  if (result.status === 0) return;
  console.error(result.stderr || result.stdout);
  process.exit(1);
}

/** A production `vite build` of the app into `outDir`. */
function viteBuild(outDir) {
  return spawnSync(vite, ["build", "--outDir", outDir, "--emptyOutDir"], {
    cwd: app,
    encoding: "utf8",
  });
}

const rebuilt = (await buildStalePackages(["core"])).length > 0;
delete process.env.NODE_ENV;

const build = spawnSync(vite, ["build", "--configLoader", "runner", "-c", config], {
  cwd: app,
  encoding: "utf8",
  env: { ...process.env, MODE: "bundle", CORE_LIB_OUT: out, CORE_LIB_ENTRY: entry },
});
failOn(build);
const source = readFileSync(join(out, "bundle", "core.js"), "utf8");
const { transform } = createRequire(join(app, "package.json"))("esbuild");
const minified = (await transform(source, { minify: true, format: "esm", target: "es2022" })).code;
const size = gzipped(minified);
console.log(
  `size: @chlorofil-os/core ${size} B gzip -9 minified (${minified.length} B raw) (package ${rebuilt ? "rebuilt" : "reused"})`,
);

const dist = join(app, "dist");
if (!existsSync(join(dist, "index.html"))) failOn(viteBuild(dist));
const html = readFileSync(join(dist, "index.html"), "utf8");
const initial = [
  ...html.matchAll(
    /<(?:script type="module"|link rel="modulepreload")[^>]*?(?:src|href)="\/([^"]+\.js)"/g,
  ),
].map((match) => match[1]);
const mainSize = initial.reduce((sum, file) => sum + gzipped(readFileSync(join(dist, file))), 0);
console.log(`size: main chunk ${mainSize} B gzip -9 (${initial.join(" + ")})`);

const demo = join(out, "..", "size-demo");
try {
  await viteApiBuild({
    configFile: join(app, "vite.config.ts"),
    root: app,
    mode: "production",
    logLevel: "warn",
    plugins: demoBuildPlugins(),
    build: { outDir: demo, emptyOutDir: true },
  });
} catch (error) {
  console.error(error);
  process.exit(1);
}
const assets = readdirSync(join(demo, "assets"));
for (const framework of FRAMEWORKS) {
  const file = assets.find(
    (name) => name.startsWith(`runtime-${framework}-`) && name.endsWith(".js"),
  );
  if (!file) {
    console.log(`size: runtime-${framework}: no chunk in the demo build`);
    continue;
  }
  const runtime = gzipped(readFileSync(join(demo, "assets", file)));
  console.log(`size: runtime-${framework} ${runtime} B gzip -9 (${file})`);
}
process.exit(0);
