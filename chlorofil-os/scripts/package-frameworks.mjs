/**
 * Packaging check (decisions 220, 244): each package carries only its own UI framework. Scans the
 * built `packages/<name>/dist/**\/*.js` for an import or dynamic import of any framework module
 * (`FRAMEWORKS`; bundled framework code is always an external import, scripts/packages.mjs) other
 * than the package's own (`OWN`), and each `package.json` for a foreign framework in its
 * dependencies or peer dependencies. `core` and `elements` own none. Run after `build:packages`
 * (part of `npm run check`); exits 1 with every offending file listed.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const PACKAGES = fileURLToPath(new URL("../packages", import.meta.url));

/** Each framework's npm packages; an import of the package or any subpath counts. */
const FRAMEWORKS = {
  react: ["react", "react-dom", "lucide-react"],
  vue: ["vue", "@vue/runtime-dom", "@vue/runtime-core", "@vue/reactivity", "@vue/shared"],
  svelte: ["svelte"],
  solid: ["solid-js"],
  lit: ["lit", "lit-html", "lit-element", "@lit/reactive-element"],
};

/** The framework each package may import; `null` for the framework-neutral ones. */
const OWN = {
  core: null,
  elements: null,
  react: "react",
  vue: "vue",
  svelte: "svelte",
  solid: "solid",
  lit: "lit",
};

const IMPORT = /(?:from\s*|import\s*\(\s*|import\s+)["']((?:@[^/"']+\/)?[^/"']+)(?:\/[^"']*)?["']/g;

/** Every `.js` file under `dir`. */
function jsFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return jsFiles(path);
    return path.endsWith(".js") ? [path] : [];
  });
}

/** The framework an npm package name belongs to, or `undefined`. */
function frameworkOf(dep) {
  return Object.keys(FRAMEWORKS).find((fw) => FRAMEWORKS[fw].includes(dep));
}

const problems = [];
for (const [name, own] of Object.entries(OWN)) {
  const root = join(PACKAGES, name);
  const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  for (const field of ["dependencies", "peerDependencies"]) {
    for (const dep of Object.keys(manifest[field] ?? {})) {
      const fw = frameworkOf(dep);
      if (fw && fw !== own) problems.push(`${name}/package.json: ${field}.${dep} (${fw})`);
    }
  }
  for (const file of jsFiles(join(root, "dist"))) {
    const found = new Set();
    for (const hit of readFileSync(file, "utf8").matchAll(IMPORT)) {
      const fw = frameworkOf(hit[1]);
      if (fw && fw !== own) found.add(`${hit[1]} (${fw})`);
    }
    for (const dep of found) problems.push(`${file.slice(PACKAGES.length + 1)}: imports ${dep}`);
  }
}

if (problems.length > 0) {
  console.error(
    `package-frameworks: a package imports a framework not its own (decision 244):\n  ${problems.join("\n  ")}`,
  );
  process.exit(1);
}
console.log(`package-frameworks: ${Object.keys(OWN).join(", ")} carry only their own framework`);
