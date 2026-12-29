/**
 * The registry of shell host pages the browser suites open (spec 10-shell-conformance §1,
 * decision 228): shell name → its page and mount entry. A suite names a host (`hostPage("wc")`)
 * instead of spelling its path, and `E2E_SHELL=<name>[,<name>…]` picks the hosts a shell-generic
 * suite runs on (`shellHosts`); setup.mjs refuses a name that is not registered. A new shell adds
 * one entry here. No import of lib.mjs, so the config and setup.mjs can load it before BASE_URL exists.
 */

/**
 * The demo page of the `framework` wrapper around the Web Components shell (decision 238): the
 * `wc` shell through `<ChlorofilWorkspace>` (React, Vue, Svelte, Solid) or
 * `<chlorofil-lit-workspace>`.
 */
function wrapperHost(framework) {
  const path = `test/e2e/fixtures/host/wrappers/${framework}`;
  return { page: `${path}.html`, html: `${path}.html`, entry: `${path}.ts` };
}

/**
 * Host pages by shell name (`wc-<framework>`: the Web Components shell on a wrapper's demo page).
 * `page`: the path under the dev server's base URL (`""` is `/`); `html`: the page file and
 * `entry`: the module that mounts the shell, both relative to chlorofil-os/.
 */
export const HOSTS = {
  react: { page: "", html: "index.html", entry: "src/main.tsx" },
  wc: {
    page: "test/e2e/fixtures/host/elements.html",
    html: "test/e2e/fixtures/host/elements.html",
    entry: "test/e2e/fixtures/host/elements.ts",
  },
  vue: {
    page: "test/e2e/fixtures/host/vue.html",
    html: "test/e2e/fixtures/host/vue.html",
    entry: "test/e2e/fixtures/host/vue.ts",
  },
  svelte: {
    page: "test/e2e/fixtures/host/svelte.html",
    html: "test/e2e/fixtures/host/svelte.html",
    entry: "test/e2e/fixtures/host/svelte.ts",
  },
  solid: {
    page: "test/e2e/fixtures/host/solid.html",
    html: "test/e2e/fixtures/host/solid.html",
    entry: "test/e2e/fixtures/host/solid.ts",
  },
  lit: {
    page: "test/e2e/fixtures/host/lit.html",
    html: "test/e2e/fixtures/host/lit.html",
    entry: "test/e2e/fixtures/host/lit.ts",
  },
  "wc-react": wrapperHost("react"),
  "wc-vue": wrapperHost("vue"),
  "wc-svelte": wrapperHost("svelte"),
  "wc-solid": wrapperHost("solid"),
  "wc-lit": wrapperHost("lit"),
};

/** Every registered shell name, in registration order. */
export const HOST_NAMES = Object.keys(HOSTS);

/** The registry entry of shell `name`; throws on a name that is not registered. */
export function host(name) {
  if (!Object.hasOwn(HOSTS, name))
    throw new Error(`unknown shell host "${name}"; registered: ${HOST_NAMES.join(", ")}`);
  return HOSTS[name];
}

/** The page path of shell `name`, to append to BASE_URL. */
export const hostPage = (name) => host(name).page;

/** The shell names `E2E_SHELL` asks for (comma-separated), or null when it is unset or empty. */
export function requestedShells(value = process.env.E2E_SHELL) {
  const names = (value ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return names.length ? [...new Set(names)] : null;
}

/** The names in `E2E_SHELL` that are not registered (setup.mjs fails the run on any). */
export const unknownShells = (value = process.env.E2E_SHELL) =>
  (requestedShells(value) ?? []).filter((name) => !Object.hasOwn(HOSTS, name));

/**
 * The hosts a shell-generic suite runs its checks on, as `{ id, path }`: those `E2E_SHELL` names
 * (any registered shell, also one outside `defaults`), else `defaults`, on CI only the first of
 * them, `react`: its jobs with `E2E_SHELL` run the others. Throws on a name that is not registered.
 */
export function shellHosts(defaults = ["react", "wc"], value = process.env.E2E_SHELL) {
  const unasked = process.env.CI ? defaults.slice(0, 1) : defaults;
  return (requestedShells(value) ?? unasked).map((id) => ({ id, path: hostPage(id) }));
}
