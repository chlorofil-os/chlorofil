/** Shared composer controls (decisions 286–291). The L5 case uses the backend-capable WC host. */
import { spawn } from "node:child_process";
import { join } from "node:path";
import {
  appUrl,
  BASE_URL,
  captureConsole,
  consoleCheck,
  createReporter,
  freePort,
  launch,
  REPO,
  registryCall,
  settleStage,
  suiteShell,
} from "./lib.mjs";
import { hostPage } from "./hosts.mjs";

const host = await suiteShell();
const R = createReporter("assistant-composer-criteria");
const browser = await launch();
const log = [];
const call = registryCall({
  registry:
    'window.__chlorofil?.registry ?? document.querySelector("chlorofil-workspace")?.commands',
});
const only = process.env.ONLY?.split(",");
const ws = "6b6b6b6b-6c1d-4e0a-9a51-6d3f0f4f2b10";
const run = async (id, label, body) => {
  if (only && !only.includes(id)) return;
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(8000);
  page.setDefaultNavigationTimeout(60000);
  captureConsole(page, log);
  try {
    await body(page);
    R.record(id + " " + label, true);
  } catch (error) {
    R.record(id + " " + label, false, String(error.stack ?? error).slice(0, 900));
  } finally {
    await page.close();
  }
};
function check(ok, message) {
  if (!ok) throw new Error(message);
}
async function create(page, title, type = "container") {
  const r = await call(page, "workspace.card.create", { parentId: "root", type, title });
  check(!r.isError, r.text);
  return r.data.id;
}
async function open(page, url = appUrl(), stub = true) {
  await page.goto(url);
  await settleStage(page);
  await page.waitForFunction(() => !!window.__chlorofil?.assistant);
  if (stub)
    await page.evaluate(() => {
      window.stub = window.__chlorofil.assistant.useStub([
        { text: "First answer" },
        { end: "error", message: "Try again" },
        { text: "Recovered" },
      ]);
    });
  const target = await create(page, "Orchid");
  const cardId = await create(page, "Helper", "assistant");
  const result = await call(page, "ui.card.dock", { cardId });
  check(!result.isError, result.text);
  const view = page.locator("[data-chlorofil-assistant]");
  const input = view.locator("textarea");
  await view.locator("textarea:enabled").waitFor();
  return { view, input, target };
}
await run("A3", "mentions, scoped context, draft recall and plain history links", async (page) => {
  const { view, input, target } = await open(page);
  await input.fill("**Review** @Orch");
  await view.getByRole("option", { name: "Orchid" }).waitFor();
  await input.press("Enter");
  await view.getByRole("button", { name: "Remove Orchid" }).waitFor();
  await view.locator("summary").click();
  await view
    .locator("details")
    .getByText(/\/ 16384 B/)
    .waitFor()
    .catch(() => check(false, "context budget missing"));
  await input.press("Enter");
  await view.locator("ol").getByText("First answer").waitFor();
  await view.locator('[data-assistant-item="user"] strong').filter({ hasText: "Review" }).waitFor();
  const req = await page.evaluate(() => window.stub.requests[0]);
  check(
    req.context.pinned[0].id === target && req.context.pinned[0].card.untrusted,
    "missing scoped pin",
  );
  await input.press("ArrowUp");
  check((await input.inputValue()).includes("@Orchid"), "recall lost text");
  await view.getByRole("button", { name: "Remove Orchid" }).waitFor();
  await input.press("Escape");
  check(!(await input.inputValue()), "draft not restored");
  await input.fill("Next");
  await input.press("Enter");
  await view.getByText("Try again", { exact: false }).first().waitFor();
  const next = await page.evaluate(() => window.stub.requests[1]);
  check(
    !next.context.pinned && JSON.stringify(next.messages[0]).includes("#/c/"),
    "old card re-resolved",
  );
});
await run("A5", "latest edit replaces one turn and retry repeats failed input", async (page) => {
  const { view, input } = await open(page);
  await input.fill("First");
  await input.press("Enter");
  await view.getByRole("button", { name: "Edit", exact: true }).click();
  check((await input.inputValue()) === "First", "edit text");
  await input.fill("Changed");
  await input.press("Enter");
  await view.getByRole("button", { name: "Retry", exact: true }).click();
  await view.locator("ol").getByText("Recovered").waitFor();
  const requests = await page.evaluate(() => window.stub.requests);
  check(
    requests.slice(1).every((r) => r.messages.length === 1 && r.messages[0].content === "Changed"),
    "turn appended",
  );
  check((await view.locator('[data-assistant-item="user"]').count()) === 1, "duplicate row");
});
await run("A6", "opt-in dictation never auto-sends", async (page) => {
  await page.addInitScript(() => {
    window.SpeechRecognition = class {
      start() {
        this.onresult({ results: [[{ transcript: "draft only" }]] });
      }
      stop() {
        this.onend();
      }
      abort() {}
    };
  });
  const { view, input } = await open(page, appUrl("?assistant=dev&dictation=1"));
  await view.getByRole("button", { name: "Dictate" }).click();
  await view.getByRole("button", { name: "Finish dictation" }).click();
  check(
    (await input.inputValue()) === "draft only" &&
      (await page.evaluate(() => !window.stub.requests.length)),
    "unexpected send",
  );
});
if (host.id === "wc" || host.id === "react")
  await run("A4", "L5 upload, recording, backend validation and transcript", async (page) => {
    const port = await freePort();
    const url = "http://127.0.0.1:" + port;
    const fake = spawn(process.execPath, [
      join(REPO, "contract/fake/server.mjs"),
      "--port",
      String(port),
      "--levels",
      "L0,L5",
      "--features",
      "assistant",
    ]);
    try {
      await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error("fake startup")), 8000);
        fake.stdout.on("data", (data) => {
          if (String(data).includes("listening")) {
            clearTimeout(timeout);
            resolve();
          }
        });
      });
      const seed = {
        tree: {
          id: "root",
          type: "container",
          title: "Workspace",
          data: {},
          autoTitle: false,
          children: [],
          capabilities: { canDelete: false, canResize: false, canMove: false },
        },
        ui: { focusId: "root", expandedRows: ["root"], recent: [], pinned: [], theme: "dark" },
      };
      const res = await fetch(url + "/workspaces/" + ws + "/document", {
        method: "PUT",
        headers: { "Content-Type": "application/json", "If-None-Match": "*" },
        body: JSON.stringify(seed),
      });
      check(res.status === 201, "seed " + res.status);
      await page.addInitScript(() => {
        Object.defineProperty(navigator, "mediaDevices", {
          value: {
            getUserMedia: async () => ({
              getTracks: () => [
                {
                  stop() {
                    window.stopped = true;
                  },
                },
              ],
            }),
          },
        });
        window.MediaRecorder = class {
          static isTypeSupported() {
            return true;
          }
          start() {
            this.state = "recording";
          }
          stop() {
            this.state = "inactive";
            this.ondataavailable({ data: new Blob(["audio"]) });
            this.onstop();
          }
        };
      });
      const { view, input } = await open(
        page,
        BASE_URL + hostPage("wc") + "?backend=" + encodeURIComponent(url) + "&ws=" + ws,
        false,
      );
      await view.getByRole("button", { name: "Attach", exact: true }).waitFor();
      await view
        .locator('input[type="file"]')
        .setInputFiles({ name: "note.txt", mimeType: "text/plain", buffer: Buffer.from("note") });
      await view.getByRole("button", { name: "Remove note.txt" }).waitFor();
      await view.getByRole("button", { name: "Record audio" }).click();
      await view.getByRole("button", { name: "Finish recording" }).click();
      await view.getByRole("button", { name: "Remove audio.webm" }).waitFor();
      check(await page.evaluate(() => window.stopped), "microphone still active");
      const turn = page.waitForRequest(
        (r) => r.method() === "POST" && r.url().endsWith("/assistant/turns"),
      );
      await input.press("Enter");
      const body = (await turn).postDataJSON();
      check(
        body.messages[0].content.every((p) => p.blobId && p.size > 0),
        "wire format",
      );
      await view.locator('[data-assistant-item="assistant"]').waitFor();
      body.messages[0].content[0].mime = "application/zip";
      const invalid = await fetch(url + "/workspaces/" + ws + "/assistant/turns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      check(invalid.status === 422, "unsupported attachment accepted");
    } finally {
      await page.goto("about:blank").catch(() => {});
      fake.kill();
    }
  });
await browser.close();
consoleCheck(R, log, "console: no errors");
R.finish();
