/**
 * Vitest for the browser suites (`npm run test:e2e [-- suite ...]`): the runner only. A suite
 * is plain Node ESM on the Playwright library (test/e2e/<name>.mjs); `nativeSuites` gives Vitest
 * a stub in its place that loads worker.mjs and then the suite with Node's own loader (again per
 * further shell host of a suite that runs once per host, lib.mjs `suiteShell`), and the suite's
 * reporter turns every recorded check into a test (lib.mjs `createReporter`). The global
 * setup builds, starts the dev server and writes the run folder (test/e2e/setup.mjs).
 *
 * Projects: `e2e` runs `E2E_JOBS` suites at a time, each in a process and a browser of its own,
 * then `e2e-serial` the `SERIAL` ones alone (timing, performance, packaging). When E2E_SHELL
 * names several hosts each gets its own pair, one after another: the first runs every selected
 * suite, the others the shell-generic ones. The selection is suites.mjs `selectedSuites`.
 */
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { defineConfig } from "vitest/config";
import { requestedShells } from "./test/e2e/hosts.mjs";
import { JOBS, SERIAL, SHELL_SUITES, selectedSuites, suiteFile } from "./test/e2e/suites.mjs";

const NATIVE = resolve("test/e2e/native.mjs");
const WORKER = resolve("test/e2e/worker.mjs");

/** The absolute paths of the selected suites' files. */
const FILES = new Set(selectedSuites().map((name) => resolve(suiteFile(name))));

/** A Vite plugin that serves a suite's file as a stub loading it with Node's loader. */
function nativeSuites() {
  const url = (file) => JSON.stringify(pathToFileURL(file).href);
  return {
    name: "e2e-native-suites",
    enforce: "pre",
    load(id) {
      const file = id.split("?")[0];
      if (!FILES.has(file)) return null;
      return [
        `import { load } from ${JSON.stringify(NATIVE)};`,
        `const { PASS } = await load(${url(WORKER)});`,
        `await load(${url(file)});`,
        "while (PASS.pending.length) {",
        "  PASS.shell = PASS.pending.shift();",
        "  process.env.E2E_SHELL = PASS.shell;",
        `  await load(${url(file)} + "?shell=" + PASS.shell);`,
        "}",
        "",
      ].join("\n");
    },
  };
}

/** The projects of the run: per shell of E2E_SHELL (one when it names at most one), two. */
function projects() {
  const suites = selectedSuites();
  const shells = requestedShells() ?? [];
  const runs = shells.length > 1 ? shells : [null];
  return runs.flatMap((shell, at) => {
    const mine = at === 0 ? suites : suites.filter((name) => SHELL_SUITES.includes(name));
    const env = shell ? { E2E_SHELL: shell, E2E_SHELL_RUN: shell } : {};
    const label = shell ? `:${shell}` : "";
    const groups = [
      { name: `e2e${label}`, serial: false, order: at * 2 },
      { name: `e2e-serial${label}`, serial: true, order: at * 2 + 1 },
    ];
    return groups
      .map((group) => ({
        ...group,
        files: mine.filter((name) => SERIAL.has(name) === group.serial).map(suiteFile),
      }))
      .filter((group) => group.files.length)
      .map((group) => ({
        extends: true,
        test: {
          name: group.name,
          include: group.files,
          env,
          fileParallelism: !group.serial,
          maxWorkers: group.serial ? 1 : JOBS,
          sequence: { groupOrder: group.order },
        },
      }));
  });
}

export default defineConfig({
  plugins: [nativeSuites()],
  test: {
    globalSetup: ["test/e2e/setup.mjs"],
    pool: "forks",
    teardownTimeout: 10 * 60 * 1000,
    server: { deps: { external: [/\/test\/e2e\/native\.mjs$/] } },
    projects: projects(),
  },
});
