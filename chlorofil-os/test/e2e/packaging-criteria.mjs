/**
 * Phase 9d — packaging. Exit criteria 7–8 of
 * plan phase 9, checked locally without a registry: the
 * suite builds the `@chlorofil-os/*` packages whose dist is stale (scripts/packages.mjs
 * `buildStalePackages`; a fresh `npm run build:packages` output is reused), packs each with
 * `npm pack` into tmp/9d/packs and installs the tarballs into two scratch hosts under tmp/9d
 * (fixtures in test/e2e/fixtures/packaging), each served from disk on its own 127.0.0.1 port.
 * P* = the packages: P1 every package publishable (no `"private"`) as a public package on the npm
 * registry; P2 runtime externalisation (every bare import a package's dist makes is
 * core or a declared dependency or peer, frameworks are peers, no core code bundled outside
 * core); P4 `@chlorofil-os/core` ships `sandbox-proxy.html` as an export, the repo's
 * `public/` page byte for byte (decision 175); sizes as INFO lines.
 * C7* = criterion 7, tmp/9d/vanilla: no bundler, an import map, only the core and elements tarballs
 * plus theme.css; the page registers the elements package's framework-free `containerType` and
 * `noteType` (decision 177) and the sample `tally` plugin built on its own against
 * `@chlorofil-os/core/pluginApi.js`; C7h a note made through the element's `commands.callTool`.
 * C8* = criterion 8, tmp/9d/vite-host: Vite + Tailwind 3 with hand-written shadcn/ui tokens and
 * `Button` (shadcn's CLI asks questions; the files are what it generates for Tailwind 3, `tsx:
 * false`), the `chlorofil` preset and `chlorofilContent`, no theme.css; built with its own Vite.
 * C8f–C8g the `ChlorofilMount` handle and `NOTE_TYPE` from the packed react package (decision 175);
 * C8h the same build at `?selective`: `builtInTypes: false`, the host registering the exported
 * `containerType` and `noteType`, the exported type ids (spec 09-architecture §7).
 * P5 the native shell packages (`vue`, `svelte`, `solid`, `lit`) ship the Tailwind preset aimed at
 * their own dist, `theme.css` and the `./icons` module, each a named export (decision 282).
 * C9* = decision 282, tmp/9d/<framework>-host for each of vue, svelte, solid and lit: a Vite +
 * Tailwind 3 host in TypeScript that installs the core, elements and its framework's tarballs (no
 * `@chlorofil-os/react`, no React), with the package's preset, `chlorofilContent`, `theme.css` and
 * `shellIconResolver`, its own storage keys, a seed and a `counter` type whose views are written
 * in the framework; type-checked (`vue-tsc`, `svelte-check`, `tsc`), built with its own Vite,
 * then: the seeded workspace renders, the shell's utilities paint the tokens, icons are SVG and
 * the counter's action runs.
 * Each Vite host installs its own dependencies with `npm ci --prefer-offline` from the fixture's
 * committed package-lock.json (the npm cache serves them after the first run), then the tarballs
 * with `--no-save`, inside tmp/9d only. tmp/9d sits outside chlorofil-os/ on purpose: there, Node
 * resolution would fall back to the app's node_modules and hide a missing dependency of a packed
 * package (C7b, C8c).
 * Usage: npm run test:e2e -- packaging-criteria   (env: ONLY=P,C7,C8,C9)
 */
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import { extname, join, relative, sep } from "node:path";
import { gzipSync } from "node:zlib";
import { build as esbuild } from "esbuild";
import {
  APP,
  FIXTURES,
  OUT,
  REPO,
  V3_KEY,
  consoleCheck,
  createReporter,
  launch,
  J,
} from "./lib.mjs";
import {
  buildPlugin,
  buildStalePackages,
  CORE,
  PACKAGE_NAMES,
  PACKAGES_DIR,
} from "../../scripts/packages.mjs";

const R = createReporter("packaging-criteria");
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const want = (id) => !ONLY || ONLY.has(id);
const SCRATCH = join(REPO, "tmp", "9d");
const PACKS = join(SCRATCH, "packs");
const VANILLA = join(SCRATCH, "vanilla");
const HOST = join(SCRATCH, "vite-host");
const FIXTURE = join(FIXTURES, "packaging");

/** The native shell packages (decision 282) and each one's UI framework package. */
const NATIVE = { vue: "vue", svelte: "svelte", solid: "solid-js", lit: "lit" };

/** The default theme's light `--chlorofil-desktop` (src/index.css), which the host must not get. */
const DEFAULT_DESKTOP = "hsl(210 40% 96.1%)";

/* ------------------------------------------------------------------ seeds */
let k = 0;
const uid = () => `00000000-0000-4000-8000-${(++k).toString(16).padStart(12, "0")}`;
const card = (title, type, data, children = []) => ({
  id: uid(),
  title,
  type,
  data,
  autoTitle: false,
  capabilities: {},
  children,
});
const seedOf = (children, theme) =>
  JSON.stringify({
    tree: {
      id: "root",
      title: "Workspace",
      type: "container",
      data: {},
      autoTitle: false,
      capabilities: { canDelete: false, canResize: false, canMove: false },
      children,
    },
    ui: { focusId: "root", expandedRows: ["root"], recent: [], pinned: [], theme },
  });
const V_BOX = card("Box", "container", {}, [card("Inner", "container", {})]);
const V_TALLY = card("Tally", "tally", { count: 2 });
const VANILLA_SEED = seedOf([V_BOX, V_TALLY], "dark");
const H_NOTE = card("Host note", "note", { text: "Rendered by @chlorofil-os/react" });
const H_BOX = card("Host box", "container", {});
const HOST_SEED = seedOf([H_NOTE, H_BOX], "light");

/* ------------------------------------------------------------------ helpers */

/** The environment for a child `npm`, without the `npm run` variables that pin its prefix. */
function npmEnv() {
  const env = { ...process.env };
  for (const key of Object.keys(env))
    if (key.startsWith("npm_") || key === "INIT_CWD") delete env[key];
  return env;
}

/** Runs a command; throws with its output when it fails. */
function run(command, args, cwd) {
  const r = spawnSync(command, args, { cwd, encoding: "utf8", env: npmEnv() });
  if (r.status !== 0)
    throw new Error(
      `${command} ${args.join(" ")} (in ${cwd}): ${(r.stderr || r.stdout).slice(-2000)}`,
    );
  return r.stdout;
}

/** Every `.js` file under `dir`. */
const jsFiles = (dir) =>
  readdirSync(dir, { recursive: true })
    .map(String)
    .filter((f) => f.endsWith(".js"))
    .map((f) => join(dir, f));

/**
 * The bare specifiers the ES modules `files` import (static, dynamic, re-exports; not `node:`
 * builtins), from esbuild's metafile with every bare import left external.
 */
async function bareImports(files) {
  const { metafile } = await esbuild({
    entryPoints: files,
    bundle: true,
    write: false,
    metafile: true,
    format: "esm",
    outdir: join(OUT, "packaging-scan"),
    logLevel: "silent",
    plugins: [
      {
        name: "bare-external",
        setup: (b) => b.onResolve({ filter: /^[^./]/ }, (a) => ({ path: a.path, external: true })),
      },
    ],
  });
  const found = new Set();
  for (const input of Object.values(metafile.inputs))
    for (const i of input.imports) if (i.external && !i.path.startsWith("node:")) found.add(i.path);
  return [...found].sort();
}

/** The npm package a bare specifier names (`@scope/name` or `name`). */
const packageOf = (specifier) =>
  specifier
    .split("/")
    .slice(0, specifier.startsWith("@") ? 2 : 1)
    .join("/");

const gzip = (files) =>
  files.reduce((n, f) => n + gzipSync(readFileSync(f), { level: 9 }).length, 0);

const TYPES = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".svg": "image/svg+xml",
};

/**
 * A static server for `dir` on a free 127.0.0.1 port (a secure context, as the app needs). A headed
 * browser asks every page for `/favicon.ico`, headless ones do not: it gets the app's.
 */
function serve(dir) {
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
    if (path === "/favicon.ico") {
      res.writeHead(200, { "content-type": "image/x-icon" });
      res.end(readFileSync(join(APP, "public", "favicon.ico")));
      return;
    }
    const file = join(dir, path.endsWith("/") ? `${path}index.html` : path);
    if (!file.startsWith(dir + sep) || !existsSync(file) || statSync(file).isDirectory()) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
    res.end(readFileSync(file));
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({ url: `http://127.0.0.1:${port}/`, close: () => server.close() });
    });
  });
}

/**
 * A fresh context whose first load in the tab has `seed` under the element's default key. The mouse
 * is parked mid-viewport before the load: headless Chromium may send a trusted pointermove at
 * (0, 0) while the page loads, which the `cards` layout's hover peek (spec 05-shell §2.3) takes as
 * a pointer resting at the left edge, and the peeking panel then covers the stage.
 */
async function openSeeded(browser, url, seed, log) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await context.addInitScript(
    ({ key, seed }) => {
      if (window.name === "__pw_seeded__") return;
      localStorage.clear();
      localStorage.setItem(key, seed);
      window.name = "__pw_seeded__";
    },
    { key: V3_KEY, seed },
  );
  const page = await context.newPage();
  const requests = [];
  page.on("request", (r) => requests.push(r.url()));
  page.on("console", (m) => {
    if (m.type() === "error" || m.type() === "warning")
      log.push({ kind: `console.${m.type()}`, text: m.text(), url: page.url() });
  });
  page.on("pageerror", (e) => log.push({ kind: "pageerror", text: String(e?.stack ?? e) }));
  await page.mouse.move(640, 400);
  await page.goto(url, { waitUntil: "load" });
  await page.locator("main[data-chlorofil-card]").waitFor({ state: "visible", timeout: 15000 });
  return { context, page, requests };
}

/** `css` (a colour expression over the tokens) as the document computes it. */
const probe = (page, css) =>
  page.evaluate((value) => {
    const el = document.createElement("div");
    el.style.backgroundColor = value;
    document.body.append(el);
    const computed = getComputedStyle(el).backgroundColor;
    el.remove();
    return computed;
  }, css);

const computed = (locator, prop) =>
  locator.evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), prop);

const rebuilt = await buildStalePackages();
R.info(`packages rebuilt: ${rebuilt.length ? rebuilt.join(", ") : "none (dist fresh)"}`);
delete process.env.NODE_ENV;
rmSync(PACKS, { recursive: true, force: true });
mkdirSync(PACKS, { recursive: true });
const packed = JSON.parse(
  run(
    "npm",
    [
      "pack",
      "--json",
      "--pack-destination",
      PACKS,
      ...PACKAGE_NAMES.flatMap((n) => ["-w", `packages/${n}`]),
    ],
    APP,
  ),
);
const TARBALL = Object.fromEntries(
  packed.map((p) => [p.name.replace("@chlorofil-os/", ""), join(PACKS, p.filename)]),
);
const manifest = (name) =>
  JSON.parse(readFileSync(join(PACKAGES_DIR, name, "package.json"), "utf8"));
R.info(`packed: ${packed.map((p) => `${p.filename} (${p.size} B)`).join(", ")}`);

if (want("P")) {
  await R.check(
    "P1 every package is publishable, scoped @chlorofil-os, public on the npm registry",
    () => {
      const bad = PACKAGE_NAMES.filter((n) => {
        const m = manifest(n);
        return (
          m.name !== `@chlorofil-os/${n}` ||
          "private" in m ||
          m.publishConfig?.access !== "public" ||
          "registry" in (m.publishConfig ?? {}) ||
          !TARBALL[n] ||
          "scripts" in m
        );
      });
      return {
        ok: bad.length === 0 && packed.length === PACKAGE_NAMES.length,
        detail: `bad: ${J(bad)}`,
      };
    },
  );

  await R.check(
    "P2a every bare import in a package's dist is core or a declared (peer) dependency",
    async () => {
      const problems = [];
      for (const name of PACKAGE_NAMES) {
        const m = manifest(name);
        const declared = new Set([
          ...Object.keys(m.dependencies ?? {}),
          ...Object.keys(m.peerDependencies ?? {}),
        ]);
        for (const spec of await bareImports(jsFiles(join(PACKAGES_DIR, name, "dist"))))
          if (!declared.has(packageOf(spec))) problems.push(`${name} imports ${spec}`);
      }
      return { ok: problems.length === 0, detail: problems.slice(0, 5).join("; ") || "none" };
    },
  );

  await R.check(
    "P2b frameworks are peers, core a dependency, of every package but core; tailwindcss (decision 279) and @tailwindcss/forms (decision 113) optional peers of react",
    () => {
      const peers = {
        react: ["react", "react-dom", "tailwindcss", "@tailwindcss/forms"],
        elements: [],
        vue: ["vue"],
        svelte: ["svelte"],
        solid: ["solid-js"],
        lit: ["lit"],
      };
      const bad = Object.entries(peers).filter(([name, expected]) => {
        const m = manifest(name);
        return (
          J(Object.keys(m.peerDependencies ?? {}).sort()) !== J([...expected].sort()) ||
          m.dependencies?.[CORE] !== m.version ||
          (name === "react" &&
            ["tailwindcss", "@tailwindcss/forms"].some(
              (peer) => m.peerDependenciesMeta?.[peer]?.optional !== true,
            ))
        );
      });
      return { ok: bad.length === 0, detail: `bad: ${J(bad.map(([n]) => n))}` };
    },
  );

  await R.check(
    "P2c no core code outside @chlorofil-os/core; each framework package imports its framework bare",
    async () => {
      const marker = /function createCommandRegistry\(/;
      const inCore = jsFiles(join(PACKAGES_DIR, "core", "dist")).some((f) =>
        marker.test(readFileSync(f, "utf8")),
      );
      const leaked = PACKAGE_NAMES.filter(
        (n) =>
          n !== "core" &&
          jsFiles(join(PACKAGES_DIR, n, "dist")).some((f) => marker.test(readFileSync(f, "utf8"))),
      );
      const framework = { react: "react", vue: "vue", svelte: "svelte", solid: "solid-js" };
      const notBare = [];
      for (const [n, fw] of Object.entries(framework)) {
        const specs = await bareImports(jsFiles(join(PACKAGES_DIR, n, "dist")));
        if (!specs.some((s) => packageOf(s) === fw)) notBare.push(n);
      }
      const lit = await bareImports(jsFiles(join(PACKAGES_DIR, "lit", "dist")));
      return {
        ok: inCore && leaked.length === 0 && notBare.length === 0,
        detail: `core has it: ${inCore}; leaked into: ${J(leaked)}; no bare framework import: ${J(notBare)}; lit imports ${J(lit)} (Lit types only)`,
      };
    },
  );

  await R.check(
    "P3 elements inlines its shadow-root sheet; react ships no compiled CSS; both ship theme.css",
    () => {
      const dist = (n) => join(PACKAGES_DIR, n, "dist");
      const sheet = jsFiles(dist("elements"))
        .map((f) => readFileSync(f, "utf8"))
        .join("\n");
      const utilities = [".bg-chlorofil-desktop", ".bg-card"].filter((c) => !sheet.includes(c));
      const reactCss = readdirSync(dist("react"), { recursive: true })
        .map(String)
        .filter((f) => f.endsWith(".css") && f !== "theme.css");
      const themes = ["react", "elements"].filter((n) => {
        const css = readFileSync(join(dist(n), "theme.css"), "utf8");
        return (
          /:root\s*\{/.test(css) && /\.dark\s*\{/.test(css) && !/@tailwind|@layer|@apply/.test(css)
        );
      });
      return {
        ok: utilities.length === 0 && reactCss.length === 0 && themes.length === 2,
        detail: `sheet missing ${J(utilities)}, react css ${J(reactCss)}, theme.css ok in ${J(themes)}`,
      };
    },
  );

  await R.check(
    "P4 core ships sandbox-proxy.html as the export ./sandbox-proxy.html, equal to public/'s (decision 175)",
    () => {
      const core = packed.find((p) => p.name === CORE);
      const inTarball = core.files.some((f) => f.path === "dist/sandbox-proxy.html");
      const target = manifest("core").exports["./sandbox-proxy.html"];
      const shipped = join(PACKAGES_DIR, "core", "dist", "sandbox-proxy.html");
      const same =
        existsSync(shipped) &&
        readFileSync(shipped, "utf8") ===
          readFileSync(join(APP, "public", "sandbox-proxy.html"), "utf8");
      return {
        ok: inTarball && target === "./dist/sandbox-proxy.html" && same,
        detail: `in tarball ${inTarball}, export → ${target}, equal to public/ ${same}`,
      };
    },
  );

  await R.check(
    "P5 vue, svelte, solid and lit ship the preset aimed at their own dist, theme.css and ./icons, each exported (decision 282)",
    async () => {
      const problems = [];
      for (const name of Object.keys(NATIVE)) {
        const dist = join(PACKAGES_DIR, name, "dist");
        const exported = manifest(name).exports;
        const shipped = new Set(
          packed.find((p) => p.name === `@chlorofil-os/${name}`).files.map((f) => f.path),
        );
        const expected = {
          "./tailwind-preset": "./dist/tailwind.preset.js",
          "./theme.css": "./dist/theme.css",
        };
        for (const [key, target] of Object.entries(expected))
          if (exported[key] !== target || !shipped.has(target.slice(2)))
            problems.push(`${name}: ${key}`);
        const icons = exported["./icons"];
        if (
          icons?.default !== "./dist/icons.js" ||
          icons.types !== "./dist/icons.d.ts" ||
          !shipped.has("dist/icons.js") ||
          !shipped.has("dist/icons.d.ts")
        )
          problems.push(`${name}: ./icons`);
        const preset = await import(join(dist, "tailwind.preset.js"));
        if (J(preset.chlorofilContent) !== J([join(dist, "**/*.js")]))
          problems.push(`${name}: chlorofilContent ${J(preset.chlorofilContent)}`);
        const css = readFileSync(join(dist, "theme.css"), "utf8");
        if (!/:root\s*\{/.test(css) || !/\.dark\s*\{/.test(css) || /@tailwind|@layer/.test(css))
          problems.push(`${name}: theme.css`);
        const compiled = readdirSync(dist, { recursive: true })
          .map(String)
          .filter((f) => f.endsWith(".css") && f !== "theme.css");
        if (compiled.length) problems.push(`${name}: compiled css ${J(compiled)}`);
        const { SHELL_ICONS, shellIconResolver } = await import(join(dist, "icons.js"));
        if (
          !shellIconResolver("plus").startsWith("<svg") ||
          shellIconResolver("no-such-icon") !== "" ||
          Object.keys(SHELL_ICONS).length < 40
        )
          problems.push(`${name}: icons.js`);
        if ((await bareImports([join(dist, "icons.js")])).length)
          problems.push(`${name}: icons.js imports`);
      }
      return { ok: problems.length === 0, detail: problems.join("; ") || "none" };
    },
  );

  for (const name of PACKAGE_NAMES) {
    const files = jsFiles(join(PACKAGES_DIR, name, "dist"));
    const raw = files.reduce((n, f) => n + statSync(f).size, 0);
    R.info(
      `size ${name}: ${files.length} js file(s), ${raw} B raw, ${gzip(files)} B gzip -9 (sum per file, unminified)`,
    );
  }
}

/* ------------------------------------------------------------------ C7: vanilla host */
const browser = await launch();
const log7 = [];
const log8 = [];

if (want("C7")) {
  rmSync(VANILLA, { recursive: true, force: true });
  cpSync(join(FIXTURE, "vanilla"), VANILLA, { recursive: true });
  await buildPlugin(
    join(APP, "test", "e2e", "fixtures", "host", "tally.ts"),
    join(VANILLA, "plugins"),
    "tally.js",
  );
  delete process.env.NODE_ENV;
  run("npm", ["install", "--no-audit", "--no-fund", TARBALL.core, TARBALL.elements], VANILLA);

  await R.check(
    "C7a @chlorofil-os/core installed with zero dependencies, and its dist imports nothing bare",
    async () => {
      const m = JSON.parse(
        readFileSync(join(VANILLA, "node_modules", CORE, "package.json"), "utf8"),
      );
      const bare = await bareImports(jsFiles(join(VANILLA, "node_modules", CORE, "dist")));
      const deps =
        Object.keys(m.dependencies ?? {}).length + Object.keys(m.peerDependencies ?? {}).length;
      return {
        ok: deps === 0 && bare.length === 0,
        detail: `deps ${deps}, bare imports ${J(bare)}`,
      };
    },
  );

  await R.check(
    "C7a2 @chlorofil-os/core/sandbox-proxy.html resolves through the installed package's exports",
    () => {
      const require = createRequire(join(VANILLA, "package.json"));
      const file = require.resolve(`${CORE}/sandbox-proxy.html`);
      const html = readFileSync(file, "utf8");
      return {
        ok:
          file === join(VANILLA, "node_modules", CORE, "dist", "sandbox-proxy.html") &&
          html.includes("ui/notifications/sandbox-proxy-ready"),
        detail: relative(VANILLA, file),
      };
    },
  );

  await R.check(
    "C7b the host installed only the two tarballs (no framework, nothing else)",
    async () => {
      const top = readdirSync(join(VANILLA, "node_modules")).filter((f) => !f.startsWith("."));
      const scoped = readdirSync(join(VANILLA, "node_modules", "@chlorofil-os")).sort();
      const plugin = await bareImports([join(VANILLA, "plugins", "tally.js")]);
      return {
        ok:
          J(top) === J(["@chlorofil-os"]) &&
          J(scoped) === J(["core", "elements"]) &&
          J(plugin) === J([`${CORE}/pluginApi.js`]),
        detail: `node_modules ${J(top)}, @chlorofil-os ${J(scoped)}, plugin imports ${J(plugin)}`,
      };
    },
  );

  const server = await serve(VANILLA);
  try {
    const { context, page, requests } = await openSeeded(browser, server.url, VANILLA_SEED, log7);
    const tile = (id) => page.locator(`main article[data-chlorofil-card="${id}"]`);

    await R.check(
      "C7c the vanilla page renders a workspace (stage, the root's two tiles)",
      async () => {
        const stage = await page
          .locator("main[data-chlorofil-card]")
          .getAttribute("data-chlorofil-card");
        await tile(V_TALLY.id).waitFor({ state: "visible", timeout: 5000 });
        const tiles = await page.locator("main article[data-chlorofil-card]").count();
        return { ok: stage === "root" && tiles === 2, detail: `stage ${stage}, tiles ${tiles}` };
      },
    );

    await R.check(
      "C7d the separately built plugin shares the page's core: its type renders in the element",
      async () => {
        const text = (
          await tile(V_TALLY.id).locator('[data-tally="thumbnail"]').textContent()
        )?.trim();
        return { ok: text === "Tally 2", detail: `thumbnail ${J(text)}` };
      },
    );

    await R.check(
      "C7e theme.css supplies the tokens: the frame paints them (dark), none without",
      async () => {
        const desktop = page.locator('[class~="bg-chlorofil-desktop"]').first();
        const got = await computed(desktop, "background-color");
        const expected = await probe(page, "hsl(var(--chlorofil-desktop))");
        const card = await computed(tile(V_TALLY.id), "background-color");
        const expectedCard = await probe(page, "hsl(var(--card))");
        const dark = await page.evaluate(() => document.documentElement.classList.contains("dark"));
        return {
          ok: dark && got === expected && card === expectedCard && expected !== "rgba(0, 0, 0, 0)",
          detail: `desktop ${got} vs ${expected}, tile ${card} vs ${expectedCard}`,
        };
      },
    );

    await R.check("C7f a tool call through the element: zoom into Tally, Add one → 3", async () => {
      await page.evaluate(
        (id) => document.querySelector("chlorofil-workspace").focusCard(id),
        V_TALLY.id,
      );
      await page.locator('main [data-tally="full"] button').click();
      await page
        .locator('main [data-tally="full"] output', { hasText: "3" })
        .waitFor({ timeout: 3000 });
      const stage = await page
        .locator("main[data-chlorofil-card]")
        .getAttribute("data-chlorofil-card");
      return { ok: stage === V_TALLY.id, detail: `stage ${stage}` };
    });

    await R.check(
      "C7h the exported containerType and noteType: a note via the element's commands.callTool renders its tile and its textarea",
      async () => {
        const made = await page.evaluate(async () => {
          const el = document.querySelector("chlorofil-workspace");
          const r = await el.commands.callTool(
            "workspace.card.create",
            {
              parentId: "root",
              type: "note",
              title: "Vanilla note",
              data: { text: "Hello, elements" },
            },
            "ui",
          );
          el.focusCard("root");
          return { error: !!r.isError, id: r.structuredContent?.id ?? null };
        });
        const thumb = tile(made.id ?? "none").locator("p", { hasText: "Hello, elements" });
        await thumb.waitFor({ timeout: 5000 });
        const box = await tile(V_BOX.id).locator("[data-container-summary]").textContent();
        await page.evaluate(
          (id) => document.querySelector("chlorofil-workspace").focusCard(id),
          made.id,
        );
        const area = page.locator("main textarea");
        await area.waitFor({ timeout: 5000 });
        const value = await area.inputValue();
        return {
          ok: !made.error && value === "Hello, elements" && box === "1 card",
          detail: J({ ...made, value, box }),
        };
      },
    );

    await R.check(
      "C7g network: core's index.js once, every module from the two packages, nothing else",
      () => {
        const local = requests
          .filter((u) => u.startsWith(server.url))
          .map((u) => u.slice(server.url.length));
        const external = requests.filter(
          (u) => !u.startsWith(server.url) && !u.startsWith("data:"),
        );
        const modules = local.filter((p) => p.startsWith("node_modules/"));
        const foreign = modules.filter(
          (p) =>
            !p.startsWith(`node_modules/${CORE}/`) &&
            !p.startsWith("node_modules/@chlorofil-os/elements/"),
        );
        const coreIndex = modules.filter((p) => p === `node_modules/${CORE}/dist/index.js`).length;
        const own = local.filter((p) => !p.startsWith("node_modules/"));
        return {
          ok: foreign.length === 0 && coreIndex === 1 && external.length === 0,
          detail: `${modules.length} package module(s), core index ×${coreIndex}, page files ${J(own)}, foreign ${J(foreign)}, off-host ${J(external)}`,
        };
      },
    );

    await page.screenshot({ path: join(OUT, "packaging-c7-vanilla.png") });
    await context.close();
  } finally {
    server.close();
  }
  consoleCheck(R, log7, "C7 console: no errors or pageerrors");
}

if (want("C8")) {
  rmSync(HOST, { recursive: true, force: true });
  cpSync(join(FIXTURE, "vite-host"), HOST, { recursive: true });
  run("npm", ["ci", "--no-audit", "--no-fund", "--prefer-offline"], HOST);
  run(
    "npm",
    [
      "install",
      "--no-save",
      "--no-audit",
      "--no-fund",
      "--prefer-offline",
      TARBALL.core,
      TARBALL.elements,
      TARBALL.react,
    ],
    HOST,
  );
  run(join(HOST, "node_modules", ".bin", "vite"), ["build", "--logLevel", "warn"], HOST);
  const assets = join(HOST, "dist", "assets");
  const cssFiles = readdirSync(assets).filter((f) => f.endsWith(".css"));
  const css = cssFiles.map((f) => readFileSync(join(assets, f), "utf8")).join("\n");

  await R.check(
    "C8b one preflight in the built CSS; the workspace's utilities are in it; no default tokens",
    () => {
      const preflights = css.split("-webkit-text-size-adjust:100%").length - 1;
      const utilities = [".bg-chlorofil-desktop", ".bg-card", ".text-muted-foreground"].filter(
        (c) => !css.includes(c),
      );
      const defaults = ["243.4 75.4% 58.6%", "210 40% 96.1%"].filter((t) => css.includes(t));
      return {
        ok:
          cssFiles.length === 1 &&
          preflights === 1 &&
          utilities.length === 0 &&
          defaults.length === 0,
        detail: `${cssFiles.length} css file(s), preflight ×${preflights}, missing ${J(utilities)}, default tokens ${J(defaults)}`,
      };
    },
  );

  await R.check("C8c one React: no nested react / react-dom under the packages", () => {
    const nested = ["@chlorofil-os/react", "lucide-react"].flatMap((p) =>
      ["react", "react-dom"].filter((r) =>
        existsSync(join(HOST, "node_modules", p, "node_modules", r)),
      ),
    );
    return { ok: nested.length === 0, detail: `nested ${J(nested)}` };
  });

  const server = await serve(join(HOST, "dist"));
  try {
    const { context, page } = await openSeeded(browser, server.url, HOST_SEED, log8);
    const tile = (id) => page.locator(`main article[data-chlorofil-card="${id}"]`);

    await R.check(
      "C8d @chlorofil-os/react's workspace renders in the host, next to the shadcn Button",
      async () => {
        await tile(H_NOTE.id).waitFor({ state: "visible", timeout: 5000 });
        const tiles = await page.locator("main article[data-chlorofil-card]").count();
        const inHost = await page
          .locator("[data-host-workspace] main[data-chlorofil-card]")
          .count();
        const button = page.locator("button[data-host-button]");
        return {
          ok: tiles === 2 && inHost === 1 && (await button.isVisible()),
          detail: `tiles ${tiles}, stage inside the host element ${inHost}`,
        };
      },
    );

    await R.check(
      "C8e in the host's theme: desktop, tile border and Button read the host's tokens",
      async () => {
        const root = await page.evaluate(() => {
          const s = getComputedStyle(document.documentElement);
          return {
            primary: s.getPropertyValue("--primary").trim(),
            desktop: s.getPropertyValue("--chlorofil-desktop").trim(),
            dark: document.documentElement.classList.contains("dark"),
          };
        });
        const desktop = await computed(
          page.locator('[class~="bg-chlorofil-desktop"]').first(),
          "background-color",
        );
        const wantDesktop = await probe(page, "hsl(var(--background))");
        const notDefault = await probe(page, DEFAULT_DESKTOP);
        const border = await computed(tile(H_NOTE.id), "border-top-color");
        const wantBorder = await probe(page, "hsl(var(--border))");
        const button = await computed(page.locator("button[data-host-button]"), "background-color");
        const wantButton = await probe(page, "hsl(var(--primary))");
        return {
          ok:
            root.primary === "240 5.9% 10%" &&
            root.desktop === "" &&
            !root.dark &&
            desktop === wantDesktop &&
            desktop !== notDefault &&
            border === wantBorder &&
            button === wantButton,
          detail: `${J(root)}; desktop ${desktop} (host background ${wantDesktop}, default ${notDefault}); border ${border} vs ${wantBorder}; button ${button} vs ${wantButton}`,
        };
      },
    );

    await R.check(
      "C8f the mount handle's commands create a NOTE_TYPE card; store, listTools and focusCard work",
      async () => {
        const result = await page.evaluate(async () => {
          const mount = window.__hostMount;
          const created = await mount.commands.callTool(
            "workspace.card.create",
            { parentId: "root", type: window.__hostNoteType, title: "Via handle" },
            "ui",
          );
          const tools = mount.commands.listTools("ui").map((t) => t.name);
          const id = created.structuredContent?.id;
          const node = mount.store.getState().tree.children.find((c) => c.id === id);
          return {
            type: window.__hostNoteType,
            error: created.isError ?? false,
            id,
            nodeType: node?.type,
            listed: tools.includes("workspace.card.create"),
          };
        });
        await tile(result.id).waitFor({ state: "visible", timeout: 5000 });
        await page.evaluate((id) => window.__hostMount.focusCard(id), result.id);
        await page
          .locator(`main[data-chlorofil-card="${result.id}"]`)
          .waitFor({ state: "visible", timeout: 5000 });
        return {
          ok:
            result.type === "note" && !result.error && result.nodeType === "note" && result.listed,
          detail: J(result),
        };
      },
    );

    await page.screenshot({ path: join(OUT, "packaging-c8-vite-host.png") });

    await R.check(
      "C8g unmount() empties the host element and clears store and commands; a second call is a no-op",
      async () => {
        const after = await page.evaluate(() => {
          const mount = window.__hostMount;
          mount.unmount();
          mount.unmount();
          return {
            children: document.querySelector("[data-host-workspace]").childElementCount,
            store: mount.store === undefined,
            commands: mount.commands === undefined,
          };
        });
        return {
          ok: after.children === 0 && after.store && after.commands,
          detail: J(after),
        };
      },
    );
    await context.close();

    const selective = await openSeeded(browser, `${server.url}?selective`, HOST_SEED, log8);
    await R.check(
      "C8h builtInTypes: false with the exported containerType and noteType: a note via commands.callTool; the type ids resolve",
      async () => {
        const result = await selective.page.evaluate(async () => {
          const mount = window.__hostMount;
          const ids = window.__hostIds;
          const created = await mount.commands.callTool(
            "workspace.card.create",
            { parentId: "root", type: ids.NOTE_TYPE, title: "Selective note" },
            "ui",
          );
          const id = created.structuredContent?.id;
          return {
            ids,
            registered: window.__hostRegistered(["container", "note", "link", "query", "file"]),
            error: created.isError ?? false,
            id,
            nodeType: mount.store.getState().tree.children.find((c) => c.id === id)?.type,
          };
        });
        await selective.page
          .locator(`main article[data-chlorofil-card="${result.id}"]`)
          .waitFor({ state: "visible", timeout: 5000 });
        return {
          ok:
            J(result.ids) ===
              J({
                NOTE_TYPE: "note",
                QUERY_TYPE: "query",
                FILE_TYPE: "file",
                ASSISTANT_TYPE: "assistant",
              }) &&
            J(result.registered) === J([true, true, false, false, false]) &&
            !result.error &&
            result.nodeType === "note",
          detail: J(result),
        };
      },
    );
    await selective.context.close();
  } finally {
    server.close();
  }
  consoleCheck(R, log8, "C8 console: no errors or pageerrors");
}

/* ------------------------------------------------------------------ C9: native shell hosts */

/** A fresh context on `url` with empty storage, the mouse parked mid-viewport (`openSeeded`). */
async function openFresh(url, log) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  page.on("console", (m) => {
    if (m.type() === "error" || m.type() === "warning")
      log.push({ kind: `console.${m.type()}`, text: m.text(), url: page.url() });
  });
  page.on("pageerror", (e) => log.push({ kind: "pageerror", text: String(e?.stack ?? e) }));
  await page.mouse.move(640, 400);
  await page.goto(url, { waitUntil: "load" });
  await page.locator("main[data-chlorofil-card]").waitFor({ state: "visible", timeout: 15000 });
  return { context, page };
}

if (want("C9")) {
  for (const [fw, framework] of Object.entries(NATIVE)) {
    const host = join(SCRATCH, `${fw}-host`);
    const log9 = [];
    rmSync(host, { recursive: true, force: true });
    cpSync(join(FIXTURE, `${fw}-host`), host, { recursive: true });
    run("npm", ["ci", "--no-audit", "--no-fund", "--prefer-offline"], host);
    run(
      "npm",
      [
        "install",
        "--no-save",
        "--no-audit",
        "--no-fund",
        "--prefer-offline",
        TARBALL.core,
        TARBALL.elements,
        TARBALL[fw],
      ],
      host,
    );

    await R.check(
      `C9a ${fw}: the host installed core, elements and its shell package; no React, no other framework`,
      () => {
        const modules = join(host, "node_modules");
        const scoped = readdirSync(join(modules, "@chlorofil-os")).sort();
        const foreign = [
          "react",
          "react-dom",
          "lucide-react",
          ...Object.values(NATIVE).filter((name) => name !== framework),
        ].filter((name) => existsSync(join(modules, name)));
        const declared = JSON.parse(readFileSync(join(host, "package.json"), "utf8"));
        const direct = Object.keys(declared.dependencies);
        return {
          ok:
            J(scoped) === J(["core", "elements", fw].sort()) &&
            foreign.length === 0 &&
            J(direct) === J([framework]) &&
            existsSync(join(modules, framework)),
          detail: `@chlorofil-os ${J(scoped)}, dependencies ${J(direct)}, foreign ${J(foreign)}`,
        };
      },
    );

    await R.check(
      `C9b ${fw}: the host type-checks against the packed declarations (entry, ./icons, the adapter, no cast)`,
      () => {
        run("npm", ["run", "typecheck"], host);
        return true;
      },
    );

    run(join(host, "node_modules", ".bin", "vite"), ["build", "--logLevel", "warn"], host);
    const assets = join(host, "dist", "assets");
    const cssFiles = readdirSync(assets).filter((f) => f.endsWith(".css"));
    const css = cssFiles.map((f) => readFileSync(join(assets, f), "utf8")).join("\n");

    await R.check(
      `C9c ${fw}: one stylesheet with one preflight, the shell's utilities, the host's and theme.css's tokens`,
      () => {
        const preflights = css.split("-webkit-text-size-adjust:100%").length - 1;
        const missing = [
          ".bg-chlorofil-desktop",
          ".bg-card",
          ".text-muted-foreground",
          ".tabular-nums",
          "--chlorofil-desktop:",
        ].filter((c) => !css.includes(c));
        return {
          ok: cssFiles.length === 1 && preflights === 1 && missing.length === 0,
          detail: `${cssFiles.length} css file(s), preflight ×${preflights}, missing ${J(missing)}`,
        };
      },
    );

    const server = await serve(join(host, "dist"));
    try {
      const { context, page } = await openFresh(server.url, log9);
      const tiles = page.locator("main article[data-chlorofil-card]");
      const counterId = () =>
        page.evaluate(
          () =>
            window.__hostMount.store.getState().tree.children.find((c) => c.type === "counter")?.id,
        );

      await R.check(
        `C9d ${fw}: the seed's three cards render as tiles; the workspace is stored under the host's key`,
        async () => {
          await tiles.nth(2).waitFor({ state: "visible", timeout: 5000 });
          const count = await tiles.count();
          const state = await page.evaluate(() => {
            const { tree } = window.__hostMount.store.getState();
            return tree.children.map((c) => c.type);
          });
          const keys = await page.evaluate(() => Object.keys(localStorage).sort());
          return {
            ok:
              count === 3 &&
              J(state) === J(["note", "counter", "container"]) &&
              keys.includes(`${fw}-host:workspace`) &&
              !keys.includes(V3_KEY),
            detail: `tiles ${count}, types ${J(state)}, keys ${J(keys)}`,
          };
        },
      );

      await R.check(
        `C9e ${fw}: styled by the generated utilities on theme.css's tokens (desktop, tile, tile radius)`,
        async () => {
          const desktop = await computed(
            page.locator('[class~="bg-chlorofil-desktop"]').first(),
            "background-color",
          );
          const wantDesktop = await probe(page, "hsl(var(--chlorofil-desktop))");
          const tile = tiles.first();
          const card = await computed(tile, "background-color");
          const wantCard = await probe(page, "hsl(var(--card))");
          const border = await computed(tile, "border-top-color");
          const wantBorder = await probe(page, "hsl(var(--border))");
          const radius = parseFloat(await computed(tile, "border-top-left-radius"));
          return {
            ok:
              desktop === wantDesktop &&
              desktop !== "rgba(0, 0, 0, 0)" &&
              card === wantCard &&
              card !== "rgba(0, 0, 0, 0)" &&
              border === wantBorder &&
              radius > 0,
            detail: `desktop ${desktop} vs ${wantDesktop}; tile ${card} vs ${wantCard}; border ${border} vs ${wantBorder}; radius ${radius}px`,
          };
        },
      );

      await R.check(
        `C9f ${fw}: icons are the package's SVG (the counter's type icon, the chrome), none a text glyph`,
        async () => {
          const id = await counterId();
          const icons = await page.evaluate((cardId) => {
            const root = document.getElementById("root");
            const tile = root.querySelector(`main article[data-chlorofil-card="${cardId}"]`);
            return {
              svg: root.querySelectorAll("svg.lucide").length,
              hash: tile.querySelectorAll("svg.lucide-hash").length,
              glyphs: root.querySelectorAll('span[aria-hidden="true"].leading-none').length,
            };
          }, id);
          return {
            ok: icons.svg > 3 && icons.hash >= 1 && icons.glyphs === 0,
            detail: J(icons),
          };
        },
      );

      await R.check(
        `C9g ${fw}: the counter's ${framework} view on the stage: Add one calls the action, Count 2 → 3`,
        async () => {
          const id = await counterId();
          await page.evaluate((cardId) => window.__hostMount.focusCard(cardId), id);
          const stage = page.locator(`main[data-chlorofil-card="${id}"]`);
          await stage.waitFor({ state: "visible", timeout: 5000 });
          const output = stage.getByLabel("Count");
          const before = (await output.textContent())?.trim();
          const button = stage.getByRole("button", { name: "Add one", exact: true });
          const background = await computed(button, "background-color");
          const wantBackground = await probe(page, "hsl(var(--primary))");
          await button.click();
          await stage.locator("output", { hasText: "3" }).waitFor({ timeout: 3000 });
          const stored = await page.evaluate(
            (cardId) =>
              window.__hostMount.store.getState().tree.children.find((c) => c.id === cardId)?.data,
            id,
          );
          return {
            ok: before === "2" && stored?.count === 3 && background === wantBackground,
            detail: `before ${before}, stored ${J(stored)}, button ${background} vs ${wantBackground}`,
          };
        },
      );

      await page.screenshot({ path: join(OUT, `packaging-c9-${fw}-host.png`) });
      await context.close();
    } finally {
      server.close();
    }
    consoleCheck(R, log9, `C9 ${fw} console: no errors or pageerrors`);
  }
}

writeFileSync(
  join(OUT, "packaging-packs.json"),
  `${J(packed.map((p) => ({ name: p.name, filename: p.filename, size: p.size, unpackedSize: p.unpackedSize })))}\n`,
);
await browser.close();
R.finish();
