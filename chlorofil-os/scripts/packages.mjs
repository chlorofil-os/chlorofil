#!/usr/bin/env node
/**
 * Builds the `@chlorofil-os/*` packages (spec 09-architecture §7) from `src/` into
 * `packages/<name>/dist` with Vite library builds: `node scripts/packages.mjs [name ...]` (default:
 * all, `npm run build:packages`). CI's `publish` job publishes them on a `v*` tag; `npm pack -w
 * packages/<name>` makes the tarball.
 *
 * - `core`: every module of `src/core` as its own file (`preserveModules`), so `@chlorofil-os/core`
 *   is `dist/index.js` and a deep module is `@chlorofil-os/core/<path>.js` (`browser/history.js`,
 *   `pluginApi.js`, …), each one module instance however many packages import it. Only the deep
 *   modules named in `packages/core/package.json` `exports` are public; the build fails when
 *   another package's code or types import one that is not (`checkCoreExports`).
 * - Every other package bundles its own modules (shells, shell-common, lib, built-in card types)
 *   and leaves out core and the frameworks: an import that resolves into `src/core` becomes the
 *   matching `@chlorofil-os/core` specifier (`coreExternal`), and a framework import stays bare
 *   (`FRAMEWORK`). So separately built packages and plugins share one core and one copy per
 *   framework, resolved once by the host's bundler or import map.
 * - A package's `externals` (decision 238) name `src` modules another package ships as its entry:
 *   the native wrappers of `react`, `vue`, `svelte`, `solid` and `lit` import `<chlorofil-workspace>` from
 *   `@chlorofil-os/elements` (a dependency of theirs) instead of bundling the Web Components shell
 *   (`packageExternal`, and the same specifier in their declarations). `vue` carries the native
 *   Vue shell (`.vue` files, `@vitejs/plugin-vue`), `svelte` the native Svelte shell and its
 *   wrapper (`.svelte` components and `.svelte.ts` modules, `@sveltejs/vite-plugin-svelte`),
 *   `solid` the native Solid shell (Solid JSX in `.tsx`, `vite-plugin-solid`), `lit` the native Lit
 *   shell (Lit templates in plain `.ts`, no plugin).
 * - `core` also ships `dist/sandbox-proxy.html` (export `./sandbox-proxy.html`), a copy of
 *   `public/sandbox-proxy.html`, the page an app serves at `/sandbox-proxy.html` on its
 *   `sandboxOrigin` (spec 02-card-types §5.3); the dev host serves the `public/` original.
 * - `react`, `vue`, `svelte`, `solid` and `lit` also ship `dist/tailwind.preset.js` (the app's
 *   `chlorofil` preset, its `chlorofilContent` aimed at the package's own `dist/**\/*.js`) and
 *   `dist/theme.css`; `elements` ships `dist/theme.css` (its shadow-root stylesheet is inlined in
 *   the bundle, spec 09-architecture §5).
 * - `vue`, `svelte`, `solid` and `lit` also ship `dist/icons.js` with its declarations (export
 *   `./icons`, decision 282): `src/shell-common/shellIcons.ts` transpiled alone, the SVG markup a
 *   host hands the native shell as `iconResolver`.
 * - Every package ships `.d.ts` (`declarationsOf`): `tsc`'s declarations of the modules it
 *   contains, their `@/` and extensionless imports rewritten to `.js` paths and core specifiers.
 *   The CLI then type-checks every public entry as a consumer would (`checkPackageTypes`).
 *
 * The dev and e2e host entry (`src/main.tsx`, which imports the e2e fixture types) is in no
 * package, nor are its declarations.
 *
 * Every package also gets the repository's `LICENSE` and `THIRD-PARTY-NOTICES.md` copied next to
 * its `package.json` (gitignored), so each tarball ships them; its `README.md` is committed there.
 *
 * A finished build leaves `packages/<name>/.dist-stamp` (gitignored, outside the packed `dist`),
 * dated when it started; `buildStalePackages` rebuilds only a package whose stamp is missing or
 * not newer than every one of its inputs (`packageFresh`), so `npm run size` and
 * packaging-criteria reuse the `npm run build:packages` output and never measure or test a stale
 * `dist`.
 */
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  globSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, posix, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import postcss from "postcss";
import react from "@vitejs/plugin-react";
import vue from "@vitejs/plugin-vue";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import solid from "vite-plugin-solid";
import ts from "typescript";
import { build } from "vite";

const APP = resolve(import.meta.dirname, "..");
const SRC = join(APP, "src");
const SRC_CORE = join(SRC, "core");
const MAIN = join(SRC, "main.tsx");
const PRESET = join(APP, "tailwind.preset.js");
const LICENSE = join(APP, "..", "LICENSE");
const NOTICES = join(APP, "..", "THIRD-PARTY-NOTICES.md");
const INDEX_CSS = join(SRC, "index.css");
const SANDBOX_PROXY = join(APP, "public", "sandbox-proxy.html");
const SHELL_ICONS = join(SRC, "shell-common", "shellIcons.ts");
export const PACKAGES_DIR = join(APP, "packages");
export const CORE = "@chlorofil-os/core";

/** Bare framework (and icon library) imports a package never bundles. */
const FRAMEWORK =
  /^(react|react-dom|lucide-react|vue|@vue\/[^/]+|svelte|solid-js|lit|lit-html|lit-element|@lit\/[^/]+)(\/.*)?$/;

/** The native Solid shell's JSX files, vite-plugin-solid's alone (vite.config.ts, decision 241). */
const SOLID_JSX = /[\\/]src[\\/]shells[\\/]solid[\\/][^?]*\.tsx(\?|$)/;

/** The `preset.js` glob that becomes the package's own files in a package's copy. */
const PRESET_GLOB = '"src/**/*.{ts,tsx}"';
const PACKAGE_GLOB = '"**/*.js"';

/** The Web Components shell as the native wrappers import it (decision 238). */
const ELEMENTS_EXTERNAL = { "elements/workspace": "@chlorofil-os/elements" };

/**
 * Each package but `core`: the `src` modules its entry re-exports, its extra files (`preset`: the
 * Tailwind preset; `icons`: the `./icons` module), and its `externals` (`src` module without
 * extension → the package specifier it is imported from).
 */
const BUNDLED = {
  react: {
    modules: ["mount.tsx", "adapters/react.ts", "bindings/react.ts", "wrappers/react.ts"],
    externals: ELEMENTS_EXTERNAL,
    preset: true,
  },
  elements: { modules: ["elements/workspace.ts", "elements/card.ts", "builtins/index.ts"] },
  vue: {
    modules: ["shells/vue/mount.ts", "bindings/vue.ts", "adapters/vue.ts", "wrappers/vue.ts"],
    externals: ELEMENTS_EXTERNAL,
    preset: true,
    icons: true,
  },
  svelte: {
    modules: [
      "shells/svelte/mount.ts",
      "bindings/svelte.ts",
      "adapters/svelte.ts",
      "wrappers/svelte.ts",
    ],
    externals: ELEMENTS_EXTERNAL,
    preset: true,
    icons: true,
  },
  solid: {
    modules: [
      "shells/solid/mount.ts",
      "bindings/solid.ts",
      "adapters/solid.ts",
      "wrappers/solid.ts",
    ],
    externals: ELEMENTS_EXTERNAL,
    preset: true,
    icons: true,
  },
  lit: {
    modules: ["shells/lit/mount.ts", "bindings/lit.ts", "adapters/lit.ts", "wrappers/lit.ts"],
    externals: ELEMENTS_EXTERNAL,
    preset: true,
    icons: true,
  },
};

export const PACKAGE_NAMES = ["core", ...Object.keys(BUNDLED)];

/** Dev-only `src/core` modules (keys as in `emitDeclarations`) left out of `@chlorofil-os/core`. */
const DEV_ONLY_CORE = new Set(["core/browser/providers/stub"]);

/** The file marking a finished build of a package (see the header). */
const STAMP = ".dist-stamp";

/** What every package build reads besides its sources: this script and the installed toolchain. */
const BUILD_INPUTS = [
  fileURLToPath(import.meta.url),
  join(APP, "package-lock.json"),
  join(APP, "tsconfig.app.json"),
];

/** What a bundled package reads besides `BUILD_INPUTS`: all of `src` and the Tailwind setup. */
const BUNDLED_INPUTS = [
  SRC,
  PRESET,
  join(APP, "tailwind.config.js"),
  join(APP, "postcss.config.js"),
];

/** Packages that ship the optional default `theme.css` (spec 09-architecture §7). */
const THEMED = new Set(["react", "elements", "vue", "svelte", "solid", "lit"]);

const ENTRY = "\0chlorofil-package-entry";

/**
 * Every import that resolves into `src/core` becomes an external `@chlorofil-os/core` specifier:
 * `src/core/index.ts` → `@chlorofil-os/core`, `src/core/<path>.ts` → `@chlorofil-os/core/<path>.js`
 * (one of the package's named deep exports, `checkCoreExports`). Used by every package but `core`
 * and by separately built plugins.
 */
export function coreExternal() {
  return {
    name: "chlorofil-core-external",
    enforce: "pre",
    async resolveId(source, importer, options) {
      if (!importer || FRAMEWORK.test(source) || source.startsWith("\0")) return null;
      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
      const file = resolved?.id.split("?")[0];
      if (!file?.startsWith(SRC_CORE + sep)) return null;
      const path = relative(SRC_CORE, file)
        .replace(/\.tsx?$/, "")
        .split(sep)
        .join("/");
      return { id: path === "index" ? CORE : `${CORE}/${path}.js`, external: true };
    },
  };
}

/**
 * Every import that resolves to a module of `externals` (keys: `src` paths without extension)
 * becomes that external package specifier (decision 238).
 */
function packageExternal(externals) {
  return {
    name: "chlorofil-package-external",
    enforce: "pre",
    async resolveId(source, importer, options) {
      if (!importer || FRAMEWORK.test(source) || source.startsWith("\0")) return null;
      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
      const file = resolved?.id.split("?")[0];
      if (!file?.startsWith(SRC + sep)) return null;
      const key = relative(SRC, file)
        .replace(/\.tsx?$/, "")
        .split(sep)
        .join("/");
      return Object.hasOwn(externals, key) ? { id: externals[key], external: true } : null;
    },
  };
}

/** One virtual entry module that re-exports `modules` (paths under `src`). */
function entryOf(modules) {
  const code = modules.map((m) => `export * from ${JSON.stringify(join(SRC, m))};`).join("\n");
  return {
    name: "chlorofil-package-entry",
    resolveId: (source) => (source === ENTRY ? ENTRY : null),
    load: (id) => (id === ENTRY ? code : null),
  };
}

/** The options every package build shares: es2022 (plan decision 84), unminified, no public dir. */
function shared(outDir) {
  return {
    configFile: false,
    root: APP,
    mode: "production",
    logLevel: "warn",
    resolve: { alias: { "@": SRC } },
    build: {
      target: "es2022",
      outDir,
      emptyOutDir: true,
      copyPublicDir: false,
      minify: false,
      cssMinify: "esbuild",
      reportCompressedSize: false,
    },
  };
}

/**
 * `@chlorofil-os/core`: each `src/core` module but `DEV_ONLY_CORE` its own file, no dependencies. A
 * types-only module is an empty file, kept so a named deep export of it resolves (Rollup's
 * empty-chunk warning is dropped).
 */
async function buildCore(outDir) {
  const files = globSync("**/*.ts", { cwd: SRC_CORE }).filter(
    (f) => !f.endsWith(".d.ts") && !DEV_ONLY_CORE.has(`core/${f.replace(/\.ts$/, "")}`),
  );
  const entry = Object.fromEntries(files.map((f) => [f.replace(/\.ts$/, ""), join(SRC_CORE, f)]));
  const options = shared(outDir);
  await build({
    ...options,
    build: {
      ...options.build,
      lib: { entry, formats: ["es"] },
      rollupOptions: {
        onwarn: (warning, warn) => {
          if (warning.code !== "EMPTY_BUNDLE") warn(warning);
        },
        output: {
          preserveModules: true,
          preserveModulesRoot: SRC_CORE,
          entryFileNames: "[name].js",
        },
      },
    },
  });
}

/**
 * A bundled package: one `dist/index.js` (lazy views in `dist/chunks/`), core and frameworks out.
 */
async function buildBundled(name, outDir) {
  const { modules, externals } = BUNDLED[name];
  const options = shared(outDir);
  await build({
    ...options,
    plugins: [
      coreExternal(),
      ...(externals ? [packageExternal(externals)] : []),
      entryOf(modules),
      ...(modules.some((m) => m.endsWith(".tsx")) ? [react({ exclude: SOLID_JSX })] : []),
      ...(modules.some((m) => m.startsWith("shells/vue/")) ? [vue()] : []),
      ...(name === "svelte" ? [svelte({ include: ["**/*.svelte"] })] : []),
      ...(name === "solid" ? [solid({ include: SOLID_JSX, hot: false })] : []),
    ],
    build: {
      ...options.build,
      lib: { entry: ENTRY, formats: ["es"], fileName: () => "index.js" },
      rollupOptions: {
        input: { index: ENTRY },
        external: (id) => FRAMEWORK.test(id),
        output: { chunkFileNames: "chunks/[name]-[hash].js" },
      },
    },
  });
}

/**
 * The default `:root` / `.dark` token blocks of `src/index.css` alone (spec 05-shell §8,
 * 09-architecture §7).
 */
function themeCss() {
  const blocks = [];
  postcss.parse(readFileSync(INDEX_CSS, "utf8")).walkRules((rule) => {
    if (rule.selector !== ":root" && rule.selector !== ".dark") return;
    const block = rule.clone();
    block.raws.before = "\n\n";
    block.raws.after = "\n";
    block.each((node) => {
      node.raws.before = node.type === "comment" ? "\n\n  " : "\n  ";
    });
    blocks.push(block.toString());
  });
  if (blocks.length !== 2) throw new Error("src/index.css: expected one :root and one .dark block");
  const header =
    "/* ChloroFilOS default theme tokens (spec 05-shell §8), generated from src/index.css. Optional: a\n" +
    "   host that has its own shadcn/ui tokens on :root and .dark does not load this file. */";
  return `${header}${blocks.join("")}\n`;
}

/** The app's preset with its `content` aimed at the package's own built files. */
function packagePreset() {
  const source = readFileSync(PRESET, "utf8");
  if (source.split(PRESET_GLOB).length !== 2)
    throw new Error(`tailwind.preset.js: expected ${PRESET_GLOB} exactly once`);
  return source.replace(PRESET_GLOB, PACKAGE_GLOB);
}

/**
 * Writes `dist/icons.js` and `dist/icons.d.ts` (export `./icons`): `shellIcons.ts`, which imports
 * nothing, transpiled on its own, and its declarations as `emitDeclarations` gives them.
 */
function writeIcons(outDir, declarations) {
  const { outputText } = ts.transpileModule(readFileSync(SHELL_ICONS, "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
    fileName: SHELL_ICONS,
  });
  if (ts.preProcessFile(outputText, true, true).importedFiles.length)
    throw new Error("src/shell-common/shellIcons.ts: expected no imports");
  writeFileSync(join(outDir, "icons.js"), outputText);
  writeFileSync(join(outDir, "icons.d.ts"), declarations.get("shell-common/shellIcons"));
}

/** `diagnostics` as one error, or nothing when there are none. */
function throwDiagnostics(what, diagnostics) {
  if (!diagnostics.length) return;
  const host = {
    getCanonicalFileName: (file) => file,
    getCurrentDirectory: () => APP,
    getNewLine: () => "\n",
  };
  throw new Error(`${what}:\n${ts.formatDiagnostics(diagnostics, host)}`);
}

/**
 * Every `src` module's declaration file (but the host entry `src/main.tsx` and what only it
 * reaches) as `tsc` emits it with the app's `tsconfig.app.json` (in memory, nothing written), keyed
 * by its `src` path without extension (`core/model`). Its imports still use the `@/` alias and
 * extensionless paths; `declarationsOf` rewrites them.
 */
function emitDeclarations() {
  const outDir = join(APP, ".declarations");
  const config = ts.getParsedCommandLineOfConfigFile(
    join(APP, "tsconfig.app.json"),
    { noEmit: false, declaration: true, emitDeclarationOnly: true, rootDir: SRC, outDir },
    {
      ...ts.sys,
      onUnRecoverableConfigFileDiagnostic: (diagnostic) =>
        throwDiagnostics("tsconfig.app.json", [diagnostic]),
    },
  );
  throwDiagnostics("tsconfig.app.json", config.errors);
  const rootNames = config.fileNames.filter((file) => {
    const path = resolve(file);
    return path.startsWith(SRC + sep) && path !== MAIN;
  });
  const program = ts.createProgram({ rootNames, options: config.options });
  const declarations = new Map();
  const write = (file, text) =>
    declarations.set(
      relative(outDir, file)
        .replace(/\.d\.ts$/, "")
        .split(sep)
        .join("/"),
      text,
    );
  const { diagnostics } = program.emit(undefined, write, undefined, true);
  throwDiagnostics("declaration emit", diagnostics);
  return declarations;
}

/**
 * `text` with each module specifier it imports or re-exports (static, `import()` types; comments
 * skipped) replaced by `map(specifier)`.
 */
function rewriteSpecifiers(text, map) {
  const imports = ts.preProcessFile(text, true, true).importedFiles.sort((a, b) => a.pos - b.pos);
  let out = "";
  let last = 0;
  for (const { fileName, pos } of imports) {
    const start = pos + 1;
    if (text.slice(start, start + fileName.length) !== fileName)
      throw new Error(`cannot locate the specifier "${fileName}" at ${pos}`);
    out += text.slice(last, start) + map(fileName);
    last = start + fileName.length;
  }
  return out + text.slice(last);
}

/** A relative `.js` specifier from module `from` to module `to` (both `src` keys). */
function relativeSpecifier(from, to) {
  const path = posix.relative(posix.dirname(from), to);
  return `${path.startsWith(".") ? path : `./${path}`}.js`;
}

/**
 * Package `name`'s declaration files (path under `dist` without `.d.ts` → text) from
 * `emitDeclarations`'s `declarations`, every import resolvable without the `@/` alias:
 * - `core`: each `src/core` module's declarations next to its `.js`; imports are relative `.js`
 *   paths, and one that leaves `src/core` fails the build.
 * - the others: `dist/index.d.ts` re-exports the entry modules, whose declarations and every
 *   non-core module they reach are under `dist/types/` with their `src` paths; an import into
 *   `src/core` becomes the `@chlorofil-os/core` specifier `coreExternal` gives the code, one of the
 *   package's `externals` its package specifier.
 */
function declarationsOf(name, declarations) {
  const target = (from, specifier) => {
    let path;
    if (specifier.startsWith("@/")) path = specifier.slice(2);
    else if (specifier.startsWith(".")) path = posix.join(posix.dirname(from), specifier);
    else return null;
    const key = [path, `${path}/index`].find((candidate) => declarations.has(candidate));
    if (!key) throw new Error(`${name}: ${from}.d.ts imports "${specifier}", not a src module`);
    return key;
  };
  const files = new Map();
  if (name === "core") {
    for (const [key, text] of declarations) {
      if (!key.startsWith("core/") || DEV_ONLY_CORE.has(key)) continue;
      const rewritten = rewriteSpecifiers(text, (specifier) => {
        const to = target(key, specifier);
        if (to === null) return specifier;
        if (!to.startsWith("core/"))
          throw new Error(`core: ${key}.d.ts imports "${specifier}", outside src/core`);
        return relativeSpecifier(key, to);
      });
      files.set(key.slice("core/".length), rewritten);
    }
    return files;
  }
  const externals = BUNDLED[name].externals ?? {};
  const entries = BUNDLED[name].modules.map((module) => module.replace(/\.tsx?$/, ""));
  const queue = [...entries];
  const reached = new Set(entries);
  while (queue.length) {
    const key = queue.shift();
    const rewritten = rewriteSpecifiers(declarations.get(key), (specifier) => {
      const to = target(key, specifier);
      if (to === null) return specifier;
      if (to.startsWith("core/"))
        return to === "core/index" ? CORE : `${CORE}/${to.slice("core/".length)}.js`;
      if (Object.hasOwn(externals, to)) return externals[to];
      if (!reached.has(to)) {
        reached.add(to);
        queue.push(to);
      }
      return relativeSpecifier(key, to);
    });
    files.set(`types/${key}`, rewritten);
  }
  const index = entries.map((key) => `export * from "./types/${key}.js";`).join("\n");
  files.set("index", `${index}\n`);
  return files;
}

/** Writes `declarationsOf(name)` into `outDir`. */
function writeDeclarations(name, outDir, declarations) {
  for (const [path, text] of declarationsOf(name, declarations)) {
    const file = join(outDir, `${path}.d.ts`);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
  }
}

/**
 * The names a built ES module exports: Rollup's `export { … }` lists, and the exported `const` and
 * `function` declarations of a transpiled module (`writeIcons`).
 */
function jsExports(file) {
  const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.ES2022);
  const names = [];
  for (const statement of source.statements) {
    if (ts.isExportDeclaration(statement) && statement.exportClause) {
      if (!ts.isNamedExports(statement.exportClause))
        throw new Error(`${file}: unexpected namespace export`);
      names.push(...statement.exportClause.elements.map((element) => element.name.text));
    } else if (ts.isExportDeclaration(statement) || ts.isExportAssignment(statement)) {
      throw new Error(`${file}: unexpected export form`);
    } else if (
      ts.canHaveModifiers(statement) &&
      ts.getModifiers(statement)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
    ) {
      if (ts.isFunctionDeclaration(statement) && statement.name) names.push(statement.name.text);
      else if (
        ts.isVariableStatement(statement) &&
        statement.declarationList.declarations.every((d) => ts.isIdentifier(d.name))
      )
        names.push(...statement.declarationList.declarations.map((d) => d.name.text));
      else throw new Error(`${file}: unexpected export form`);
    }
  }
  return names;
}

/** A deep core specifier in built code or types; group 1 the path under the package. */
const CORE_DEEP = /@chlorofil-os\/core\/([\w./-]+?\.js)/g;

/**
 * The deep `.js` modules `@chlorofil-os/core` exports by name: `./<path>.js` → `./dist/<path>.js`.
 */
function coreDeepExports() {
  const { exports } = JSON.parse(readFileSync(join(PACKAGES_DIR, "core", "package.json"), "utf8"));
  return Object.entries(exports).filter(([key]) => key.endsWith(".js"));
}

/**
 * Throws when a built package but `core` imports (in its `.js` or `.d.ts`) a deep
 * `@chlorofil-os/core/<path>` module that core's `exports` do not name, or when a named export's
 * file is missing from core's `dist`.
 */
function checkCoreExports(names) {
  const exported = new Map(coreDeepExports());
  for (const [key, target] of exported)
    if (!existsSync(join(PACKAGES_DIR, "core", target)))
      throw new Error(`core: exports "${key}" → "${target}", which the build did not emit`);
  for (const name of names) {
    if (name === "core") continue;
    const dist = join(PACKAGES_DIR, name, "dist");
    for (const file of globSync("**/*.{js,ts}", { cwd: dist }))
      for (const [, path] of readFileSync(join(dist, file), "utf8").matchAll(CORE_DEEP))
        if (!exported.has(`./${path}`))
          throw new Error(`${name}: dist/${file} imports ${CORE}/${path}, not in core's exports`);
  }
}

/**
 * The public entries of the named packages (`@chlorofil-os/<name>`, core's named deep modules and
 * the `./icons` module of the packages that ship one) as a consumer resolves them: `[specifier,
 * built .js file]`.
 */
function publicEntries(names) {
  const entries = [];
  for (const name of names) {
    const dist = join(PACKAGES_DIR, name, "dist");
    entries.push([`@chlorofil-os/${name}`, join(dist, "index.js")]);
    if (BUNDLED[name]?.icons) entries.push([`@chlorofil-os/${name}/icons`, join(dist, "icons.js")]);
    if (name !== "core") continue;
    for (const [key, target] of coreDeepExports())
      entries.push([`${CORE}/${key.slice(2)}`, join(PACKAGES_DIR, name, target)]);
  }
  return entries;
}

/**
 * The public entries Node cannot load: Solid's server build, which Node resolves `solid-js/web`
 * to, throws on the client-only calls a compiled component makes when its module loads.
 */
const BROWSER_ONLY = new Set(["@chlorofil-os/solid"]);

/**
 * Every public entry of the named packages but the `BROWSER_ONLY` ones loads in Node, where there
 * is no DOM (a headless host imports the built-in type definitions from a shell package): one
 * child process imports them all through `node_modules/@chlorofil-os/*`. Throws with that
 * process's error output; returns the number of entries loaded.
 */
export function checkNodeImport(names = PACKAGE_NAMES) {
  const entries = publicEntries(names).filter(([specifier]) => !BROWSER_ONLY.has(specifier));
  const code = entries
    .map(([specifier]) => `await import(${JSON.stringify(specifier)});`)
    .join("\n");
  const run = spawnSync(process.execPath, ["--input-type=module", "-e", code], {
    cwd: APP,
    encoding: "utf8",
  });
  if (run.status !== 0)
    throw new Error(`packages: a public entry does not load in Node\n${run.stderr}`);
  return entries.length;
}

/**
 * The consumer check of the named packages' declarations: an in-memory module in the app
 * directory imports every public entry through `node_modules/@chlorofil-os/*` (the package's
 * `exports`, no `paths`), type-checked with the declarations' own errors (`skipLibCheck` off) under
 * both `bundler` and `nodenext` resolution; then each entry's declared values must be exactly the
 * names its `.js` exports. First `checkCoreExports`. Throws on the first failure; returns the
 * number of entries checked.
 */
export function checkPackageTypes(names = PACKAGE_NAMES) {
  checkCoreExports(names);
  const entries = publicEntries(names);
  const consumer = join(APP, "chlorofil-package-types-check.ts");
  const code = entries
    .map(([specifier], i) => `export * as m${i} from ${JSON.stringify(specifier)};`)
    .join("\n");
  const resolutions = [
    { module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler },
    { module: ts.ModuleKind.NodeNext, moduleResolution: ts.ModuleResolutionKind.NodeNext },
  ];
  for (const resolution of resolutions) {
    const options = {
      ...resolution,
      target: ts.ScriptTarget.ES2022,
      lib: ["lib.es2022.d.ts", "lib.dom.d.ts", "lib.dom.iterable.d.ts"],
      types: [],
      strict: true,
      noEmit: true,
      skipLibCheck: false,
    };
    const host = ts.createCompilerHost(options);
    const { getSourceFile, fileExists, readFile } = host;
    host.getSourceFile = (file, language, ...rest) =>
      file === consumer
        ? ts.createSourceFile(file, code, language)
        : getSourceFile.call(host, file, language, ...rest);
    host.fileExists = (file) => file === consumer || fileExists.call(host, file);
    host.readFile = (file) => (file === consumer ? code : readFile.call(host, file));
    const program = ts.createProgram({ rootNames: [consumer], options, host });
    const ours = (diagnostic) =>
      !diagnostic.file ||
      diagnostic.file.fileName === consumer ||
      diagnostic.file.fileName.startsWith(PACKAGES_DIR + sep);
    const label = `package types (${ts.ModuleResolutionKind[resolution.moduleResolution]})`;
    throwDiagnostics(label, ts.getPreEmitDiagnostics(program).filter(ours));
    const checker = program.getTypeChecker();
    const statements = program.getSourceFile(consumer).statements;
    entries.forEach(([specifier, js], i) => {
      const module = checker.getSymbolAtLocation(statements[i].moduleSpecifier);
      const declared = checker
        .getExportsOfModule(module)
        .filter((symbol) => {
          const resolved =
            symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
          return resolved.flags & ts.SymbolFlags.Value;
        })
        .map((symbol) => symbol.name)
        .sort();
      const exported = jsExports(js).sort();
      if (declared.join() !== exported.join())
        throw new Error(
          `${label}: ${specifier} declares [${declared.join(", ")}], its .js exports [${exported.join(", ")}]`,
        );
    });
  }
  return entries.length;
}

/**
 * The newest modification time under `paths` (files, and directories with everything in them, so
 * a deleted file counts through its directory); 0 when none exists.
 */
function newestMtime(paths) {
  let newest = 0;
  for (const path of paths) {
    if (!existsSync(path)) continue;
    const stat = statSync(path);
    newest = Math.max(newest, stat.mtimeMs);
    if (!stat.isDirectory()) continue;
    for (const entry of readdirSync(path, { recursive: true }))
      newest = Math.max(newest, statSync(join(path, String(entry))).mtimeMs);
  }
  return newest;
}

/**
 * True when `packages/<name>/dist` is a finished build newer than every input: `src/core` and
 * the sandbox proxy page for core, all of `src` and the Tailwind setup for the others, this script
 * and the lockfile for all.
 */
export function packageFresh(name) {
  const stamp = join(PACKAGES_DIR, name, STAMP);
  const dist = join(PACKAGES_DIR, name, "dist");
  if (
    !existsSync(stamp) ||
    !["index.js", "index.d.ts"].every((file) => existsSync(join(dist, file)))
  )
    return false;
  const inputs = [
    ...BUILD_INPUTS,
    ...(name === "core" ? [SRC_CORE, SANDBOX_PROXY] : BUNDLED_INPUTS),
  ];
  return statSync(stamp).mtimeMs > newestMtime(inputs);
}

/** Builds the named packages (default all) that are not `packageFresh`; returns the ones built. */
export async function buildStalePackages(names = PACKAGE_NAMES) {
  const stale = names.filter((name) => !packageFresh(name));
  if (stale.length) await buildPackages(stale);
  return stale;
}

/**
 * Builds the named packages (default all) into `packages/<name>/dist`, then stamps each (see the
 * header). Runs in the app directory:
 * Tailwind resolves the app config's relative `content` globs against the working directory, and
 * `elements` inlines the stylesheet they generate.
 */
export async function buildPackages(names = PACKAGE_NAMES) {
  const unknown = names.filter((name) => !PACKAGE_NAMES.includes(name));
  if (unknown.length)
    throw new Error(`unknown package(s) ${unknown.join(", ")}; known: ${PACKAGE_NAMES.join(", ")}`);
  const cwd = process.cwd();
  process.chdir(APP);
  try {
    const declarations = emitDeclarations();
    for (const name of names) {
      const outDir = join(PACKAGES_DIR, name, "dist");
      const stamp = join(PACKAGES_DIR, name, STAMP);
      const started = new Date();
      rmSync(stamp, { force: true });
      if (name === "core") {
        await buildCore(outDir);
        copyFileSync(SANDBOX_PROXY, join(outDir, "sandbox-proxy.html"));
      } else await buildBundled(name, outDir);
      writeDeclarations(name, outDir, declarations);
      if (BUNDLED[name]?.preset) writeFileSync(join(outDir, "tailwind.preset.js"), packagePreset());
      if (BUNDLED[name]?.icons) writeIcons(outDir, declarations);
      if (THEMED.has(name)) writeFileSync(join(outDir, "theme.css"), themeCss());
      copyFileSync(LICENSE, join(PACKAGES_DIR, name, "LICENSE"));
      copyFileSync(NOTICES, join(PACKAGES_DIR, name, "THIRD-PARTY-NOTICES.md"));
      writeFileSync(stamp, "");
      utimesSync(stamp, started, started);
    }
  } finally {
    process.chdir(cwd);
  }
}

/**
 * A plugin card type built on its own (spec 03-views §2.1, 09-architecture §7): `entry` bundled
 * into `outDir/fileName` with core and the frameworks external, as an app builds its plugin against
 * `@chlorofil-os/core/pluginApi.js`.
 */
export async function buildPlugin(entry, outDir, fileName) {
  const options = shared(outDir);
  await build({
    ...options,
    plugins: [coreExternal()],
    build: {
      ...options.build,
      lib: { entry, formats: ["es"], fileName: () => fileName },
      rollupOptions: { external: (id) => FRAMEWORK.test(id) },
    },
  });
}

if (import.meta.main) {
  const names = process.argv.slice(2);
  const built = names.length ? names : PACKAGE_NAMES;
  await buildPackages(built);
  const checked = checkPackageTypes(built);
  const loaded = checkNodeImport(built);
  console.log(
    `packages: built ${built.join(", ")}; types of ${checked} public entries checked, ${loaded} loaded in Node`,
  );
}
