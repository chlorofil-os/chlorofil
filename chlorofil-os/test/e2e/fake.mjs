/** The contract fake (contract/fake/server.mjs) as the backend of a suite. */
import { spawn } from "node:child_process";
import { join } from "node:path";
import { REPO } from "./lib.mjs";
import { freePort } from "./ports.mjs";

const FAKE = join(REPO, "contract", "fake", "server.mjs");

/**
 * A contract fake on a port it keeps across restarts, not started yet; `log` holds the lines it printed
 * since its last start, one per request. Requests are made as bearer
 * `defaultUser` unless they name a user; `null` sends no Authorization. Every suite must `stop` it: a
 * running fake keeps the suite's process alive.
 */
export async function contractFake(defaultUser = null) {
  const port = await freePort();
  const url = `http://127.0.0.1:${port}`;
  let child = null;

  /** A `fetch` of `path`; `body` is sent as JSON. */
  const api = (method, path, user = defaultUser, body, headers = {}) =>
    fetch(`${url}${path}`, {
      method,
      headers: {
        ...(user ? { Authorization: `Bearer user:${user}` } : {}),
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...headers,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });

  const fake = {
    url,
    log: [],
    api,
    /** The response body of `api`. */
    json: async (...args) => (await api(...args)).json(),

    /** Starts it empty at `levels` ("L0,L1") with more flags `args`, after stopping a running one. */
    async start(levels, args = []) {
      await fake.stop();
      const log = [];
      fake.log = log;
      child = spawn(process.execPath, [
        ...[FAKE, "--port", String(port), "--levels", levels],
        ...args,
      ]);
      child.stderr.on("data", (chunk) => log.push(`stderr: ${chunk}`));
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("fake did not start")), 10000);
        child.stdout.on("data", (chunk) => {
          for (const line of String(chunk).split("\n").filter(Boolean)) {
            log.push(line);
            if (process.env.DEBUG) console.log(`fake: ${line}`);
            if (!line.startsWith("listening")) continue;
            clearTimeout(timer);
            resolve();
          }
        });
      });
    },

    /** Resolves once the process has ended; does nothing when none runs. */
    stop() {
      const running = child;
      child = null;
      if (!running || running.exitCode !== null) return Promise.resolve();
      return new Promise((resolve) => {
        running.once("exit", () => resolve());
        running.kill("SIGTERM");
      });
    },

    /** Creates workspace `ws` holding `document` (`{ tree, ui? }`), owned by `user`. */
    async seed(ws, document, user) {
      const path = `/workspaces/${ws}/document`;
      const res = await api("PUT", path, user, document, { "If-None-Match": "*" });
      if (res.status !== 201) throw new Error(`seeding the fake: ${res.status}`);
    },

    /**
     * The requests `context` makes to the fake from now on, preflights left out:
     * `{ at, method, path, query, type, headers, status? }`.
     */
    record(context) {
      const requests = [];
      context.on("request", (req) => {
        if (!req.url().startsWith(url) || req.method() === "OPTIONS") return;
        const { pathname: path, search: query } = new URL(req.url());
        const [method, type, headers] = [req.method(), req.resourceType(), req.headers()];
        requests.push({ at: Date.now(), method, path, query, type, headers, req });
      });
      context.on("response", (res) => {
        const entry = requests.find((r) => r.req === res.request());
        if (entry) entry.status = res.status();
      });
      return requests;
    },

    /** The page query that opens workspace `ws` of this fake (setup.mjs `BACKEND_MOUNT`). */
    query: (ws, { poll = 2, user = "" } = {}) =>
      `?backend=${encodeURIComponent(url)}&ws=${ws}&poll=${poll}${user ? `&token=user:${user}` : ""}`,
  };
  return fake;
}
