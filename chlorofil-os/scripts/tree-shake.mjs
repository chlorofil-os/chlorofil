/**
 * Tree-shaking check of the shell packages (decision 328), part of `npm run check` after
 * `build:packages`: for each package with a native shell, an app entry that imports only its
 * mount function (`mountChlorofil`, `mountChlorofilVue`, …) is bundled as an app's bundler would (Vite, production, through
 * `node_modules/@chlorofil-os/*`, frameworks and core external) and must not contain the Web
 * Components shell of `@chlorofil-os/elements`, which only the package's `<ChlorofilWorkspace>`
 * wrapper needs. Exits 1 naming each package whose bundle keeps it. No browser, no network.
 */
import { resolve } from "node:path";
import { build } from "vite";

const APP = resolve(import.meta.dirname, "..");
/** Each package with a native shell and its mount function. */
const SHELLS = {
  react: "mountChlorofil",
  vue: "mountChlorofilVue",
  svelte: "mountChlorofilSvelte",
  solid: "mountChlorofilSolid",
  lit: "mountChlorofilLit",
};
const ENTRY = "\0tree-shake-entry";
const EXTERNAL =
  /^(react|react-dom|lucide-react|vue|@vue\/[^/]+|svelte|solid-js|lit|lit-html|lit-element|@lit\/[^/]+|@chlorofil-os\/core)(\/.*)?$/;
/** A definition only the Web Components shell's module has (minify is off, names stay). */
const ELEMENTS_MARK = /function defineChlorofilElements\b/;

/** The bundled code of an app whose only import is `mount` from `@chlorofil-os/<name>`. */
async function bundleMountOnly(name, mount) {
  const result = await build({
    configFile: false,
    root: APP,
    mode: "production",
    logLevel: "silent",
    plugins: [
      {
        name: "tree-shake-entry",
        resolveId: (id) => (id === ENTRY ? ENTRY : null),
        load: (id) =>
          id === ENTRY
            ? `import { ${mount} } from "@chlorofil-os/${name}";\n${mount}(document.body);\n`
            : null,
      },
    ],
    build: {
      write: false,
      minify: false,
      target: "es2022",
      copyPublicDir: false,
      reportCompressedSize: false,
      rollupOptions: { input: ENTRY, external: (id) => EXTERNAL.test(id) },
    },
  });
  const outputs = (Array.isArray(result) ? result : [result]).flatMap((r) => r.output);
  return outputs
    .filter((o) => o.type === "chunk")
    .map((o) => o.code)
    .join("\n");
}

const kept = [];
for (const [name, mount] of Object.entries(SHELLS)) {
  const code = await bundleMountOnly(name, mount);
  const has = ELEMENTS_MARK.test(code);
  console.log(
    `tree-shake: ${name.padEnd(7)} ${(code.length / 1024).toFixed(0).padStart(6)} KiB${has ? "  keeps @chlorofil-os/elements" : ""}`,
  );
  if (has) kept.push(name);
}
if (kept.length > 0) {
  console.error(
    `tree-shake: the mount function alone bundles the Web Components shell: ${kept.join(", ")}`,
  );
  process.exit(1);
}
