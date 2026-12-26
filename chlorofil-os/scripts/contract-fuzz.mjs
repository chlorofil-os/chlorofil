#!/usr/bin/env node
/**
 * Contract fuzzing (`npm run contract:fuzz`, plan decision 85): Schemathesis, in
 * its official Docker image, against the contract fake at every level it implements (L0–L5,
 * `--features import,importAsync,export,activity,notifications,history,directoryEvents`, the
 * fuzz user the only admin of tenant `acme`: `--tenants acme=fuzz:admin`, decision 312). Needs
 * Docker (host network); not part of `npm run check`.
 *
 * Starts the fake on FUZZ_PORT (default 4011) unless FUZZ_URL names a running one, seeds one
 * workspace owned by `user:fuzz` and points the `ws` path parameter at it
 * (contract/schemathesis.toml), sends `Authorization: Bearer user:fuzz` (L4 needs a user) and
 * skips what the fake does not serve: the SSE streams (they never end) and the operations of the
 * feature it does not advertise (assistant). Extra arguments go to
 * `schemathesis run`. Exit code: Schemathesis's.
 *
 * `FUZZ_RUNNER=uvx` runs Schemathesis without Docker: `uvx schemathesis==<the image's version>`
 * on the host (uv, astral.sh), with the contract files at their host paths.
 */
import { spawn, spawnSync } from "node:child_process";
import { resolve } from "node:path";

const VERSION = "4.31.0";
const IMAGE = `schemathesis/schemathesis:${VERSION}@sha256:58a4ffa68cd690a04eb70fd2d1c790acd54cd73986c777ec2556c901b6b707e4`;
const WS = "5c0ffee0-0000-4000-8000-00000000f022";
const USER = "user:fuzz";
const SKIPPED = ["syncStream", "userStream", "createAssistantTurn"];

const app = resolve(import.meta.dirname, "..");
const contract = resolve(app, "..", "contract");
const port = process.env.FUZZ_PORT ?? "4011";
const url = process.env.FUZZ_URL ?? `http://127.0.0.1:${port}`;
const uvx = process.env.FUZZ_RUNNER === "uvx";
const contractPath = uvx ? contract : "/contract";

/** The fake as a child process; resolves once it listens. */
function startFake() {
  const child = spawn(process.execPath, [
    resolve(contract, "fake", "server.mjs"),
    "--port",
    port,
    "--levels",
    "L0,L1,L2,L3,L4,L5",
    "--features",
    "import,importAsync,export,activity,notifications,history,directoryEvents",
    "--tenants",
    "acme=fuzz:admin",
  ]);
  child.stderr.pipe(process.stderr);
  return new Promise((done, fail) => {
    const timer = setTimeout(() => fail(new Error("the fake did not start")), 10000);
    child.stdout.on("data", (chunk) => {
      if (!String(chunk).includes("listening")) return;
      clearTimeout(timer);
      done(child);
    });
  });
}

/** Creates the fuzzed workspace: a root and one note, owned by `user:fuzz`. */
async function seed() {
  const tree = {
    id: "root",
    title: "Fuzz",
    type: "container",
    autoTitle: false,
    data: {},
    capabilities: { canDelete: false, canMove: false, canResize: false },
    children: [
      {
        id: "7c0e2d0b-1f5e-4a8e-b0c7-2f1d9e6a4b33",
        title: "Note",
        type: "note",
        autoTitle: false,
        data: { text: "hello" },
        capabilities: {},
        children: [],
      },
    ],
  };
  const res = await fetch(`${url}/workspaces/${WS}/document`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      "If-None-Match": "*",
      Authorization: `Bearer ${USER}`,
    },
    body: JSON.stringify({ tree }),
  });
  if (res.status !== 201 && res.status !== 412) throw new Error(`seeding: HTTP ${res.status}`);
}

const fake = process.env.FUZZ_URL ? null : await startFake();
let status = 1;
try {
  await seed();
  const schemathesis = [
    "--config-file",
    `${contractPath}/schemathesis.toml`,
    "--no-color",
    "run",
    `${contractPath}/openapi.yaml`,
    "--url",
    url,
    "--header",
    `Authorization: Bearer ${USER}`,
    ...SKIPPED.flatMap((id) => ["--exclude-operation-id", id]),
    ...process.argv.slice(2),
  ];
  if (uvx) {
    status =
      spawnSync("uvx", [`schemathesis==${VERSION}`, ...schemathesis], { stdio: "inherit" })
        .status ?? 1;
  } else {
    const args = ["run", "--rm", "--network", "host", "-v", `${contract}:/contract:ro`, IMAGE];
    status = spawnSync("docker", [...args, ...schemathesis], { stdio: "inherit" }).status ?? 1;
  }
} finally {
  fake?.kill("SIGTERM");
}
process.exit(status);
