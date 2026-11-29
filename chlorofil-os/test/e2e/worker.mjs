/**
 * What every suite's process does before the suite loads (vitest.config.e2e.mjs imports this
 * first, in the suite's own worker): names the run by its file, sends `console` output to the
 * run folder's `<suite>.log` (also to the terminal with DEBUG=1), turns recording on
 * (record.mjs) when the run records, and ends a suite that has no result after ten minutes. It
 * also holds what a suite that runs once per shell host shares between its runs (`PASS`).
 */
import { appendFileSync } from "node:fs";
import { basename, join } from "node:path";
import { format } from "node:util";
import { expect } from "vitest";

delete process.env.NODE_ENV;

/** The suite of this process: its file's name. */
export const SUITE = basename(expect.getState().testPath ?? "", ".mjs");

/** The suite's name in the run folder: with `@<shell>` when the run has one project per shell. */
export const RUN_KEY = process.env.E2E_SHELL_RUN ? `${SUITE}@${process.env.E2E_SHELL_RUN}` : SUITE;

/** The run folder (setup.mjs), or undefined. */
export const RUN_DIR = process.env.E2E_RUN_DIR;

/** When this suite's process started (ms). */
export const STARTED = Date.now();

/**
 * The suite's runs in this process: `shell` the host of the current run when the suite runs once
 * per host (lib.mjs `suiteShell`), `pending` the hosts still to run (the config's stub loads the
 * suite again for each), `rows` the result of every finished run.
 */
export const PASS = { shell: "", pending: [], rows: [] };

const print = console.log.bind(console);

/** Prints `line` on the terminal, whatever `console` is sent to. */
export const say = (line) => {
  print(line);
};

if (RUN_DIR) {
  const log = join(RUN_DIR, `${RUN_KEY}.log`);
  const write = (...args) => {
    appendFileSync(log, `${format(...args)}\n`);
    if (process.env.DEBUG) print(...args);
  };
  for (const level of ["log", "info", "warn", "error"]) console[level] = write;
}

if (RUN_DIR && process.env.E2E_RECORDING) {
  process.env.E2E_RECORD_DIR = join(RUN_DIR, RUN_KEY);
  await import("./record.mjs");
}

setTimeout(
  () => {
    say(`${RUN_KEY}: no result after 10 minutes`);
    process.kill(process.pid, "SIGKILL");
  },
  10 * 60 * 1000,
).unref();
