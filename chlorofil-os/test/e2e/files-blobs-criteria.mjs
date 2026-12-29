/**
 * Files (plan phase 13d; decisions 164, 167, 199, 200). Without a blob store: the dev server. With
 * one: the contract fake at L5 with `--max-blob-bytes`, the backend-dev build for React (C1, C2b, C5,
 * D200) and the host page with `?backend=` for Web Components (W1, W5).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  BUILDS,
  consoleCheck,
  createReporter,
  launch,
  J,
  sleep,
  until,
  serveBuild,
  openStage,
  registryReady,
  call,
  create,
  getCard as get,
  check,
} from "./lib.mjs";
import { hostPage } from "./hosts.mjs";
import { cardNode, rootNode } from "./seed.mjs";
import { contractFake } from "./fake.mjs";

const R = createReporter("files-blobs-criteria");
const { want } = R;
const DIST = join(BUILDS, "backend-dev");
const WS = "9a1b2c3d-4e5f-4a6b-8c7d-0e1f2a3b4d13";
const WS_NO_BLOBS = "9a1b2c3d-4e5f-4a6b-8c7d-0e1f2a3b4d14";
const WS_BACKGROUND = "9a1b2c3d-4e5f-4a6b-8c7d-0e1f2a3b4d15";
const WS_MENU = "9a1b2c3d-4e5f-4a6b-8c7d-0e1f2a3b4d16";
const WS_ORPHANS = "9a1b2c3d-4e5f-4a6b-8c7d-0e1f2a3b4d17";
const WS_WC = "9a1b2c3d-4e5f-4a6b-8c7d-0e1f2a3b4d18";
/** `MAX_AUDIT_ENTRIES` (src/core/audit.ts): the undo history's cap. */
const UNDO_CAP = 200;
const MAX_BLOB = 2048;

const log = [];
const browser = await launch();

const uiTools = (page) =>
  page.evaluate(() =>
    window.__e2e
      .registry()
      .listTools("ui")
      .map((t) => t.name),
  );

/** The ids of the `file` cards (outline order). */
const fileIds = async (page) =>
  ((await call(page, "workspace.card.query", { types: ["file"] })).data?.items ?? []).map(
    (i) => i.meta.id,
  );

/** Plus on the stage card (React title bar): its menu items; `pick` one of them, then closes. */
async function plusItems(page, pick) {
  await page
    .locator("main > header")
    .getByRole("button", { name: "Add card", exact: true })
    .click();
  const menu = page.getByRole("menu", { name: "Add card" });
  await menu.waitFor({ timeout: 3000 });
  const items = (await menu.getByRole("menuitem").allInnerTexts()).map((t) => t.trim());
  if (pick) await menu.getByRole("menuitem", { name: pick, exact: true }).click();
  else await page.keyboard.press("Escape");
  return items;
}

/** Saves the next download `run` causes: its suggested name and bytes, or null within `timeout`. */
async function downloadOf(page, run, timeout = 5000) {
  const event = page.waitForEvent("download", { timeout }).catch(() => null);
  await run();
  const download = await event;
  if (!download) return null;
  const path = await download.path();
  return { name: download.suggestedFilename(), bytes: readFileSync(path) };
}

const openShell = (kind) =>
  openStage(browser, {
    hash: hostPage(kind),
    viewport: { width: 1400, height: 900 },
    consoleLog: log,
    tag: kind,
  });

const block = (id, kind, body) => R.block(id, () => openShell(kind), body);

for (const [id, kind] of [
  ["C2", "react"],
  ["W2", "wc"],
]) {
  await block(id, kind, async ({ page }) => {
    const offered = await page.evaluate(async () => {
      const { addChoices } = await import("/src/shell-common/controls.ts");
      const registry = window.__e2e.registry();
      const root = await registry.callTool("workspace.card.get", { cardId: "root" }, "ui");
      const type = root.structuredContent?.meta?.type;
      if (!type) return null;
      const node = { id: "root", type, title: "", autoTitle: false, data: {}, children: [] };
      return addChoices(registry, node).types.map((t) => t.type);
    });
    const items = kind === "react" ? await plusItems(page) : null;
    const refused = await call(page, "workspace.card.create", {
      parentId: "root",
      type: "file",
      data: { blob: { id: "x", mime: "text/plain", size: 1 }, name: "a.txt" },
    });
    const tools = await uiTools(page);
    await R.check(
      `${id} without the blob capability (local storage) the file type is not offered: the Plus choices (shell-common addChoices) leave File out${kind === "react" ? ", and so does the Plus menu" : ""}, workspace.card.create of a file is refused blobsUnavailable, ui.file.add is not registered (${kind})`,
      () => ({
        ok:
          Array.isArray(offered) &&
          offered.includes("note") &&
          !offered.includes("file") &&
          (items === null || (items.includes("Note") && !items.includes("File"))) &&
          refused.code === "blobsUnavailable" &&
          !tools.includes("ui.file.add"),
        detail: J({
          offered,
          items,
          refused: refused.code,
          fileAdd: tools.includes("ui.file.add"),
        }),
      }),
    );
  });
}

for (const [id, kind] of [
  ["C3", "react"],
  ["W3", "wc"],
]) {
  await block(id, kind, async ({ page }) => {
    for (const title of ["Alpha", 'Beta, "quoted"', "Gamma"]) {
      await create(page, "root", "note", { title });
    }
    const csv = await downloadOf(page, () =>
      call(page, "workspace.card.query", { types: ["note"], format: "csv" }),
    );
    const text = csv?.bytes.toString("utf8") ?? "";
    const rows = text.trimEnd().split("\r\n");
    const json = await downloadOf(page, () =>
      call(page, "workspace.card.query", { types: ["note"], format: "json" }),
    );
    let body = null;
    try {
      body = JSON.parse(json?.bytes.toString("utf8") ?? "");
    } catch {
      body = null;
    }
    let asAssistant = null;
    const quiet = await downloadOf(
      page,
      async () => {
        asAssistant = await call(
          page,
          "workspace.card.query",
          { types: ["note"], format: "csv" },
          "assistant",
        );
      },
      1200,
    );
    const exported = await downloadOf(page, () => call(page, "workspace.export"));
    let exportBody = null;
    try {
      exportBody = JSON.parse(exported?.bytes.toString("utf8") ?? "");
    } catch {
      exportBody = null;
    }
    const markdown = await downloadOf(page, () => call(page, "workspace.export.markdown"));
    let mdAssistant = null;
    const mdQuiet = await downloadOf(
      page,
      async () => {
        mdAssistant = await call(page, "workspace.export.markdown", {}, "assistant");
      },
      1200,
    );
    await R.check(
      `${id} workspace.export and workspace.export.markdown return files (decision 167) the shell downloads for a ui call through the same path (${kind}): the chlorofil.workspace JSON and the outline; an assistant call gets the Markdown as the result's file, no download`,
      () => ({
        ok:
          /^chlorofil-chlorofilos-workspace-\d{4}-\d{2}-\d{2}\.json$/.test(exported?.name ?? "") &&
          exportBody?.format === "chlorofil.workspace" &&
          /^chlorofil-chlorofilos-workspace-\d{4}-\d{2}-\d{2}\.md$/.test(markdown?.name ?? "") &&
          (markdown?.bytes.toString("utf8") ?? "").startsWith("# ") &&
          mdQuiet === null &&
          mdAssistant?.file?.mime === "text/markdown" &&
          mdAssistant?.data?.file?.text === mdAssistant?.file?.text,
        detail: J({
          json: exported?.name,
          format: exportBody?.format,
          md: markdown?.name,
          quiet: mdQuiet?.name ?? null,
          assistant: mdAssistant?.file?.name ?? null,
        }),
      }),
    );
    await R.check(
      `${id} workspace.card.query format csv and json return a file the shell downloads (${kind}): the CSV has a header and one row per result (3 notes, a title with a comma and quotes quoted), the JSON holds the result; an assistant call gets the file but no download`,
      () => ({
        ok:
          /^chlorofil-workspace-\d{4}-\d{2}-\d{2}\.csv$/.test(csv?.name ?? "") &&
          rows.length === 4 &&
          rows[0].startsWith("id,number,type,title,location") &&
          rows.some((r) => r.includes('"Beta, ""quoted"""')) &&
          /\.json$/.test(json?.name ?? "") &&
          body?.total === 3 &&
          body?.items?.length === 3 &&
          quiet === null &&
          asAssistant?.file?.mime === "text/csv" &&
          (asAssistant?.file?.text ?? "").trimEnd().split("\r\n").length === 4,
        detail: J({
          csv: csv?.name,
          rows,
          json: json?.name,
          total: body?.total,
          quiet: quiet?.name ?? null,
          assistant: asAssistant?.file?.name ?? null,
        }),
      }),
    );
  });
}

/* ============================================================ C1, D200, C2b against the fake */

const fake = await contractFake();

/** Starts the fake at `levels` with the blob limit. */
const startFake = (levels) => fake.start(levels, ["--max-blob-bytes", String(MAX_BLOB)]);

/**
 * Seeds workspace `ws` on the fake: a root and a trash (retention 1 day) holding `items`, then
 * `rootItems` under the root; `replace` overwrites an existing one.
 */
async function seed(ws, items = [], replace = false, rootItems = []) {
  const trash = cardNode("00000000-0000-4000-8000-00000013d0b1", "Trash", items, {
    type: "trash",
    data: { retentionDays: 1 },
    autoTitle: true,
  });
  const document = { tree: rootNode([trash, ...rootItems]) };
  if (!replace) return fake.seed(ws, document);
  const path = `/workspaces/${ws}/document`;
  const res = await fake.api("PUT", path, null, document, { "If-Match": "*" });
  if (res.status !== 200) throw new Error(`seeding the fake: ${res.status}`);
}

/** A profile on the backend-dev build for workspace `ws` (`extra`: more URL parameters). */
const profile = (app, ws, extra = "") =>
  openStage(browser, {
    url: app.url + fake.query(ws, { poll: 1 }) + extra,
    viewport: { width: 1280, height: 900 },
    consoleLog: log,
    tag: "fake",
  });

/** The Web Components shell on workspace `ws` of the fake. */
const openElement = (ws) =>
  openStage(browser, {
    hash: hostPage("wc") + fake.query(ws, { poll: 1 }),
    viewport: { width: 1400, height: 900 },
    consoleLog: log,
    tag: "wc",
  });

/** Bytes `n` long: "hello file " repeated. */
const bytesOf = (n) => Buffer.from("hello file ".repeat(Math.ceil(n / 11)).slice(0, n));

/** Plus → File with `file` chosen in the picker. */
async function addFile(page, name, buffer) {
  const chooser = page.waitForEvent("filechooser", { timeout: 5000 });
  await plusItems(page, "File");
  await (await chooser).setFiles({ name, mimeType: "text/plain", buffer });
}

const blobPosts = () =>
  fake.log.filter((l) => /^POST \/workspaces\/[^/]+\/blobs 201/.test(l)).length;

/** The card menu either shell opens (`Actions for <title>`). */
const cardMenu = (page) => page.getByRole("menu", { name: /^Actions for / });

/**
 * Opens card `cardId`'s menu (`ui.cardMenu.open`), reads its items and saves the download its
 * Download item makes: `{ items, saved }` (`saved` null without one).
 */
async function menuDownload(page, cardId) {
  await call(page, "ui.cardMenu.open", { cardId });
  const menu = cardMenu(page);
  await menu.waitFor({ timeout: 5000 });
  const items = (await menu.getByRole("menuitem").allInnerTexts()).map((t) => t.trim());
  const item = menu.getByRole("menuitem", { name: "Download", exact: true });
  const saved = items.includes("Download") ? await downloadOf(page, () => item.click()) : null;
  return { items, saved };
}

await R.run(["C1", "D200", "C2b", "C5", "W5"], async () => {
  const app = await serveBuild(DIST);
  try {
    if (want("C1")) {
      await startFake("L0,L1,L2,L3,L5");
      await seed(WS);
      const A = await profile(app, WS);
      const { page } = A;
      const ready = await until(() => check(page, "ui.file.add", { parentId: "root" }), 8000);
      const items = await plusItems(page);
      const original = bytesOf(1500);
      await addFile(page, "hello.txt", original);
      const ids = await until(async () => {
        const found = await fileIds(page);
        return found.length === 1 ? found : null;
      }, 8000);
      const id = ids?.[0];
      const made = id ? await get(page, id) : null;
      const blobId = made?.data?.blob?.id;
      const synced = await until(async () => {
        const res = await fetch(`${fake.url}/workspaces/${WS}/cards/${id}`);
        return res.ok;
      }, 8000);
      await page.reload({ waitUntil: "load" });
      await registryReady(page);
      const reloaded = await until(async () => {
        const card = id ? await get(page, id) : null;
        return card?.data?.blob?.id === blobId ? card : null;
      }, 8000);
      await until(() => check(page, "ui.file.add", { parentId: "root" }), 8000);
      await call(page, "ui.settings.open", { cardId: id });
      const button = page.locator("[data-file-download]").first();
      await button.waitFor({ timeout: 5000 });
      const saved = await downloadOf(page, () => button.click());
      await page.keyboard.press("Escape");
      const rest = await fetch(`${fake.url}/workspaces/${WS}/blobs/${blobId}`);
      const restBytes = Buffer.from(await rest.arrayBuffer());
      await R.check(
        "C1 against a fake advertising blobs (L5): Plus offers File; picking a file uploads it and adds a file card named after it holding { blob, name }; after a reload the card is there and Download (its full view, in Settings) saves the same bytes",
        () => ({
          ok:
            ready === true &&
            items.includes("File") &&
            !!id &&
            made?.meta?.title === "hello.txt" &&
            made?.data?.name === "hello.txt" &&
            made?.data?.blob?.size === original.length &&
            made?.data?.blob?.mime === "text/plain" &&
            blobPosts() === 1 &&
            !!synced &&
            !!reloaded &&
            saved?.name === "hello.txt" &&
            !!saved?.bytes.equals(original) &&
            rest.status === 200 &&
            restBytes.equals(original),
          detail: J({
            ready,
            items,
            id,
            title: made?.meta?.title,
            data: made?.data,
            posts: blobPosts(),
            synced,
            reloaded: !!reloaded,
            saved: saved?.name,
            same: saved?.bytes.equals(original),
            rest: rest.status,
          }),
        }),
      );

      const posts = blobPosts();
      await addFile(page, "big.txt", bytesOf(MAX_BLOB + 1000));
      const toast = await until(async () => {
        const t = (await page.locator("[data-toast-stack]").first().textContent()) ?? "";
        return t.includes("Files may be at most 2 KB") ? t : null;
      }, 5000);
      const after = await fileIds(page);
      const tooLarge = await fetch(`${fake.url}/workspaces/${WS}/blobs`, {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body: bytesOf(MAX_BLOB + 1),
      });
      const problem = await tooLarge.json().catch(() => null);
      await R.check(
        'C1 a file over the advertised limit (maxBlobBytes 2048) is refused with the limit worded (a warning toast "Files may be at most 2 KB"), nothing uploaded or added; the fake answers such an upload 413 payload-too-large',
        () => ({
          ok:
            !!toast &&
            after.length === 1 &&
            blobPosts() === posts &&
            tooLarge.status === 413 &&
            problem?.type === "urn:chlorofil:problem:payload-too-large",
          detail: J({ toast, files: after.length, posts: blobPosts(), status: tooLarge.status }),
        }),
      );

      const trashed = await call(page, "workspace.card.trash", { cardId: id });
      const kept = await fetch(`${fake.url}/workspaces/${WS}/blobs/${blobId}`);
      const purged = await call(page, "workspace.card.delete", { cardId: id });
      const deleted = await until(
        () =>
          fake.log.some((l) => l === `DELETE /workspaces/${WS}/blobs/${blobId} 204`) ? true : null,
        5000,
      );
      const gone = await fetch(`${fake.url}/workspaces/${WS}/blobs/${blobId}`);
      await R.check(
        "C1 purge deletes the blob: moving the card to the trash keeps it, deleting it from the trash for good sends DELETE …/blobs/{id} (then 404)",
        () => ({
          ok:
            !trashed.isError &&
            kept.status === 200 &&
            !purged.isError &&
            deleted === true &&
            gone.status === 404,
          detail: J({
            trashed: trashed.code,
            kept: kept.status,
            purged: purged.code,
            deleted,
            gone: gone.status,
          }),
        }),
      );
      await A.context.close();

      await seed(WS_BACKGROUND);
      const up = await fetch(`${fake.url}/workspaces/${WS_BACKGROUND}/blobs`, {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body: bytesOf(100),
      }).catch(() => null);
      const info = up?.ok ? await up.json() : null;
      await seed(
        WS_BACKGROUND,
        [
          {
            id: "00000000-0000-4000-8000-00000013d0f1",
            title: "old.txt",
            type: "file",
            data: { blob: info, name: "old.txt" },
            autoTitle: true,
            capabilities: {},
            binned: { bin: "trash", from: "root", index: 0, at: "2020-01-01T00:00:00.000Z" },
            children: [],
          },
        ],
        true,
      );
      const M = await profile(app, WS, "&workspaces");
      const opened = await call(M.page, "workspace.directory.open", {
        workspaceId: WS_BACKGROUND,
      });
      const removed = await until(
        () =>
          fake.log.some((l) => l === `DELETE /workspaces/${WS_BACKGROUND}/blobs/${info?.id} 204`)
            ? true
            : null,
        8000,
      );
      const gone2 = await fetch(`${fake.url}/workspaces/${WS_BACKGROUND}/blobs/${info?.id}`);
      await R.check(
        "C1 with more than one workspace, the purge when another workspace loads removes the blob of its expired trash item (DELETE …/blobs/{id}, then 404), as the active workspace's purge does",
        () => ({
          ok: !!info?.id && !opened.isError && removed === true && gone2.status === 404,
          detail: J({ info, opened: opened.code, removed, gone: gone2.status }),
        }),
      );
      await M.context.close();
      await fake.stop();
    }

    if (want("D200")) {
      await startFake("L0,L1,L2,L3,L5");
      await seed(WS_ORPHANS);
      const O = await profile(app, WS_ORPHANS);
      const { page } = O;
      await until(() => check(page, "ui.file.add", { parentId: "root" }), 8000);
      await addFile(page, "first.txt", bytesOf(100));
      const ids = await until(async () => {
        const found = await fileIds(page);
        return found.length === 1 ? found : null;
      }, 8000);
      const id = ids?.[0];
      const oldBlob = id ? (await get(page, id))?.data?.blob?.id : undefined;
      await call(page, "ui.settings.open", { cardId: id });
      const replace = page.locator("[data-file-replace]").first();
      await replace.waitFor({ timeout: 5000 });
      const chooser = page.waitForEvent("filechooser", { timeout: 5000 });
      await replace.click();
      await (
        await chooser
      ).setFiles({ name: "second.txt", mimeType: "text/plain", buffer: bytesOf(200) });
      const newBlob = await until(async () => {
        const current = id ? (await get(page, id))?.data?.blob?.id : undefined;
        return current && current !== oldBlob ? current : null;
      }, 8000);
      await page.keyboard.press("Escape");
      const blobStatus = async (blobId) =>
        (await fetch(`${fake.url}/workspaces/${WS_ORPHANS}/blobs/${blobId}`)).status;
      const keptOld = await blobStatus(oldBlob);
      const failed = await page.evaluate(
        async ([cardId, n]) => {
          let errors = 0;
          for (let i = 0; i < n; i += 1) {
            const r = await window.__e2e
              .registry()
              .callTool("workspace.card.rename", { cardId, title: `Renamed ${i}` }, "ui");
            if (r.isError) errors += 1;
          }
          return errors;
        },
        [id, UNDO_CAP],
      );
      const removed = await until(
        () =>
          fake.log.some((l) => l === `DELETE /workspaces/${WS_ORPHANS}/blobs/${oldBlob} 204`)
            ? true
            : null,
        8000,
      );
      const goneOld = await blobStatus(oldBlob);
      const keptNew = await blobStatus(newBlob);
      const newDeletes = fake.log.filter((l) =>
        l.startsWith(`DELETE /workspaces/${WS_ORPHANS}/blobs/${newBlob}`),
      );
      await R.check(
        `D200 Replace keeps the old upload's blob while its undo entry is in the history; once ${UNDO_CAP} more changes push the upload's and the Replace's entries out, the old blob is deleted (DELETE …/blobs/{id}, then 404) and the card's new blob stays (200)`,
        () => ({
          ok:
            !!oldBlob &&
            !!newBlob &&
            keptOld === 200 &&
            failed === 0 &&
            removed === true &&
            goneOld === 404 &&
            keptNew === 200 &&
            newDeletes.length === 0,
          detail: J({ oldBlob, newBlob, keptOld, failed, removed, goneOld, keptNew, newDeletes }),
        }),
      );
      await O.context.close();
      await fake.stop();
    }

    if (want("C2b")) {
      await startFake("L0,L1,L2,L3");
      await seed(WS_NO_BLOBS);
      const B = await profile(app, WS_NO_BLOBS);
      const { page } = B;
      await until(
        async () => (await check(page, "workspace.card.create", { parentId: "root" })) === true,
        8000,
      );
      await sleep(500);
      const items = await plusItems(page);
      const fileAdd = await check(page, "ui.file.add", { parentId: "root" });
      const refused = await call(page, "workspace.card.create", {
        parentId: "root",
        type: "file",
        data: { blob: { id: "x", mime: "text/plain", size: 1 }, name: "a.txt" },
      });
      const caps = await (await fetch(`${fake.url}/capabilities`)).json();
      await R.check(
        "C2b against a backend without L5 the file type is not offered: Plus has no File, ui.file.add refuses blobsUnavailable, workspace.card.create of a file is refused blobsUnavailable; the fake advertises no L5 and no maxBlobBytes",
        () => ({
          ok:
            items.includes("Note") &&
            !items.includes("File") &&
            fileAdd === "blobsUnavailable" &&
            refused.code === "blobsUnavailable" &&
            !caps.levels.includes("L5") &&
            caps.limits.maxBlobBytes === undefined,
          detail: J({ items, fileAdd, refused: refused.code, levels: caps.levels }),
        }),
      );
      await B.context.close();
    }

    if (want("C5", "W5")) {
      await startFake("L0,L1,L2,L3,L5");
      await seed(WS_MENU);
      const original = bytesOf(700);
      const up = await fetch(`${fake.url}/workspaces/${WS_MENU}/blobs`, {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body: original,
      });
      const info = up.ok ? await up.json() : null;
      const fileId = "00000000-0000-4000-8000-00000013d0e1";
      await seed(WS_MENU, [], true, [
        cardNode(fileId, "report.txt", [], {
          type: "file",
          data: { blob: info, name: "report.txt" },
          autoTitle: true,
        }),
      ]);
      const ready = (page) =>
        until(() => check(page, "ui.file.download", { cardId: fileId }), 10000);
      if (want("C5")) {
        const P = await profile(app, WS_MENU);
        const can = await ready(P.page);
        const { items, saved } = await menuDownload(P.page, fileId);
        const asAssistant = await call(P.page, "ui.file.download", { cardId: fileId }, "assistant");
        await R.check(
          "C5 a file row's card menu has Download (the file type's menu entry, ui.file.download bound to that card's id, decision 199); choosing it downloads the card's stored file named after the card with the same bytes; the tool is ui-only (react)",
          () => ({
            ok:
              can === true &&
              items.includes("Download") &&
              saved?.name === "report.txt" &&
              !!saved?.bytes.equals(original) &&
              asAssistant.isError,
            detail: J({
              can,
              items,
              saved: saved?.name ?? null,
              same: saved?.bytes.equals(original) ?? null,
              assistant: asAssistant.code,
            }),
          }),
        );
        await P.context.close();
      }
      if (want("W5")) {
        const { context, page } = await openElement(WS_MENU);
        const can = await ready(page);
        const { items, saved } = await menuDownload(page, fileId);
        await R.check(
          "W5 a file row's card menu has Download, choosing it downloads the card's stored file named after the card with the same bytes (wc, elements.html with ?backend= against the fake at L5)",
          () => ({
            ok:
              can === true &&
              items.includes("Download") &&
              saved?.name === "report.txt" &&
              !!saved?.bytes.equals(original),
            detail: J({
              can,
              items,
              saved: saved?.name ?? null,
              same: saved?.bytes.equals(original) ?? null,
            }),
          }),
        );
        await context.close();
      }
      await fake.stop();
    }
  } finally {
    await fake.stop();
    app.close();
  }
});

/** The Web Components shell on a fresh fake with blobs. */
async function openW1() {
  await startFake("L0,L1,L2,L3,L5");
  await seed(WS_WC);
  return openElement(WS_WC);
}

await R.block("W1", openW1, async ({ page }) => {
  const wcReady = async () => {
    await registryReady(page);
    await page.locator("main[data-chlorofil-card]").first().waitFor({ timeout: 15000 });
    return until(() => check(page, "ui.file.add", { parentId: "root" }), 10000);
  };
  const ready = await wcReady();
  const items = await plusItems(page);
  const original = bytesOf(1500);
  await addFile(page, "hello.txt", original);
  const ids = await until(async () => {
    const found = await fileIds(page);
    return found.length === 1 ? found : null;
  }, 8000);
  const id = ids?.[0];
  const made = id ? await get(page, id) : null;
  const blobId = made?.data?.blob?.id;
  const synced = await until(async () => {
    const res = await fetch(`${fake.url}/workspaces/${WS_WC}/cards/${id}`);
    return res.ok;
  }, 8000);
  await page.reload({ waitUntil: "load" });
  await wcReady();
  const reloaded = await until(async () => {
    const card = id ? await get(page, id) : null;
    return card?.data?.blob?.id === blobId ? card : null;
  }, 8000);
  await call(page, "ui.settings.open", { cardId: id });
  const button = page.locator("[data-file-download]").first();
  await button.waitFor({ timeout: 5000 });
  const saved = await downloadOf(page, () => button.click());
  await R.check(
    "W1 against a fake advertising blobs (L5), the Web Components shell (elements.html with ?backend=): Plus offers File; picking a file uploads it and adds a file card named after it holding { blob, name }; after a reload the card is there and Download in its full view (Settings; ctx.blobs.read) saves the same bytes",
    () => ({
      ok:
        ready === true &&
        items.includes("File") &&
        !!id &&
        made?.meta?.title === "hello.txt" &&
        made?.data?.name === "hello.txt" &&
        made?.data?.blob?.size === original.length &&
        made?.data?.blob?.mime === "text/plain" &&
        blobPosts() === 1 &&
        !!synced &&
        !!reloaded &&
        saved?.name === "hello.txt" &&
        !!saved?.bytes.equals(original),
      detail: J({
        ready,
        items,
        id,
        title: made?.meta?.title,
        data: made?.data,
        posts: blobPosts(),
        synced,
        reloaded: !!reloaded,
        saved: saved?.name,
        same: saved?.bytes.equals(original),
      }),
    }),
  );

  const replacement = bytesOf(900).reverse();
  const chooser = page.waitForEvent("filechooser", { timeout: 5000 });
  await page.locator("[data-file-replace]").first().click();
  await (await chooser).setFiles({ name: "v2.txt", mimeType: "text/plain", buffer: replacement });
  const replaced = await until(async () => {
    const card = await get(page, id);
    return card?.data?.blob?.id && card.data.blob.id !== blobId ? card : null;
  }, 8000);
  const resaved = await downloadOf(page, () =>
    page.locator("[data-file-download]").first().click(),
  );
  const stored = replaced
    ? await fetch(`${fake.url}/workspaces/${WS_WC}/blobs/${replaced.data.blob.id}`)
    : null;
  const storedBytes = stored?.ok ? Buffer.from(await stored.arrayBuffer()) : null;
  await page.keyboard.press("Escape");
  await R.check(
    "W1 Replace in the full view (ctx.blobs.upload) uploads the new file and writes { blob, name } into the card: a second upload, a new blob id holding the new bytes on the fake, and Download then saves v2.txt with them (wc)",
    () => ({
      ok:
        !!replaced &&
        replaced.data.name === "v2.txt" &&
        blobPosts() === 2 &&
        !!storedBytes?.equals(replacement) &&
        resaved?.name === "v2.txt" &&
        !!resaved?.bytes.equals(replacement),
      detail: J({
        data: replaced?.data ?? null,
        posts: blobPosts(),
        stored: stored?.status ?? null,
        resaved: resaved?.name ?? null,
      }),
    }),
  );

  const posts = blobPosts();
  await addFile(page, "big.txt", bytesOf(MAX_BLOB + 1000));
  const toast = await until(async () => {
    const t = (await page.locator("[data-toast-stack]").first().textContent()) ?? "";
    return t.includes("Files may be at most 2 KB") ? t : null;
  }, 5000);
  const after = await fileIds(page);
  await R.check(
    'W1 a file over the advertised limit (maxBlobBytes 2048) is refused with the limit worded (a warning toast "Files may be at most 2 KB"), nothing uploaded or added (wc)',
    () => ({
      ok: !!toast && after.length === 1 && blobPosts() === posts,
      detail: J({ toast, files: after.length, posts: blobPosts() }),
    }),
  );

  const current = replaced?.data?.blob?.id;
  const trashed = await call(page, "workspace.card.trash", { cardId: id });
  const kept = await fetch(`${fake.url}/workspaces/${WS_WC}/blobs/${current}`);
  const purged = await call(page, "workspace.card.delete", { cardId: id });
  const deleted = await until(
    () =>
      fake.log.some((l) => l === `DELETE /workspaces/${WS_WC}/blobs/${current} 204`) ? true : null,
    5000,
  );
  const gone = await fetch(`${fake.url}/workspaces/${WS_WC}/blobs/${current}`);
  await R.check(
    "W1 purge deletes the blob (wc): the trash keeps it, deleting the card from the trash for good sends DELETE …/blobs/{id} (then 404)",
    () => ({
      ok:
        !trashed.isError &&
        kept.status === 200 &&
        !purged.isError &&
        deleted === true &&
        gone.status === 404,
      detail: J({
        trashed: trashed.code,
        kept: kept.status,
        purged: purged.code,
        deleted,
        gone: gone.status,
      }),
    }),
  );
});
await fake.stop();

consoleCheck(
  R,
  log.filter(
    (l) =>
      !/Failed to load resource|ERR_CONNECTION_REFUSED|EventSource|status of 4(01|03|04|09|10|12|13)/.test(
        l.text,
      ),
  ),
);
await browser.close();
R.finish();
