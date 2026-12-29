/**
 * Architecture checks. F1, F2 and F7 run a scenario module in place of src/main.tsx (`replaceMain`); a
 * mount on storage of its own passes it as `directory: createFixedWorkspaceDirectory(storage)`
 * (decision 250).
 */
import {
  consoleCheck,
  createReporter,
  frames,
  launch,
  J,
  openStage,
  replaceMain,
  call,
} from "./lib.mjs";

const R = createReporter("architecture-fixes-criteria");
const log = [];
const browser = await launch();
const NOTE_MODULE = `
import { createFixedWorkspaceDirectory, mountChlorofil } from "{{MOUNT}}";
import { registerCardType } from "{{CORE}}";
import "{{CSS}}";
const isObj = (d) => typeof d === "object" && d !== null && !Array.isArray(d);
const text = (s) => ({ mount(c) { const p = document.createElement("p"); p.textContent = s; c.append(p); return { update() {}, unmount() { p.remove(); } }; } });
const grid = { mount(c, ctx) { const g = ctx.mountChildGrid(c); return { update() {}, unmount() { g.unmount(); } }; } };
registerCardType({ type: "box", label: "Box", icon: { name: "folder" }, defaultData: () => ({}), isValid: isObj,
  acceptsChildren: "any", defaultChildType: "note", summarize: () => ({}), views: { thumbnail: text("box"), full: grid } });
registerCardType({ type: "note", label: "Memo", icon: { name: "sticky-note" }, defaultData: () => ({ body: "" }), isValid: isObj,
  acceptsChildren: false, summarize: () => ({ text: "memo" }), views: { thumbnail: text("APP NOTE THUMB"), full: text("APP NOTE FULL") } });
const mem = {};
const storage = {
  workspace: { load: async () => mem.ws ?? null, save: async (s) => { mem.ws = s; } },
  audit: { load: () => [], save: () => {}, clear: () => {} },
};
mountChlorofil(document.getElementById("root"), { builtInTypes: false, rootType: "box", directory: createFixedWorkspaceDirectory(storage),
  seed: async (r) => { await r.callTool("workspace.card.create", { parentId: "root", type: "note", title: "M1" }, "ui"); } });
`;

const TWO_MOUNTS = `
import { createFixedWorkspaceDirectory, mountChlorofil } from "{{MOUNT}}";
import { getCardType } from "{{CORE}}";
import "{{CSS}}";
const root = document.getElementById("root");
root.style.display = "grid"; root.style.gridTemplateColumns = "1fr 1fr";
const a = document.createElement("div"); const b = document.createElement("div");
a.style.height = b.style.height = "100vh"; root.append(a, b);
const mem = {};
const storage = {
  workspace: { load: async () => mem.ws ?? null, save: async (s) => { mem.ws = s; } },
  audit: { load: () => [], save: () => {}, clear: () => {} },
};
window.__errors = [];
const mount = (el, opts) => { try { return mountChlorofil(el, opts); } catch (e) { window.__errors.push(String(e && e.message)); return { unmount() {} }; } };
const offA = mount(a);
const offB = mount(b, { directory: createFixedWorkspaceDirectory(storage) });
window.__has = () => ["container", "note", "link"].map((t) => !!getCardType(t));
window.__offA = () => offA.unmount(); window.__offB = () => offB.unmount();
`;

const READY_MODULE = `
import { createFixedWorkspaceDirectory, mountChlorofil } from "{{MOUNT}}";
import "{{CSS}}";
const mem = { saves: 0 };
const status = (roles) => ({ state: "saved", pending: 0, conflicts: [], access: { roles } });
const storage = {
  workspace: {
    load: async () => mem.ws ?? null,
    save: async (s) => { mem.ws = s; mem.saves += 1; },
    onStatus: (listener) => {
      listener(status({}));
      setTimeout(() => listener(status({ root: "editor" })), 400);
      return () => {};
    },
  },
  audit: { load: () => [], save: () => {}, clear: () => {} },
};
const mount = mountChlorofil(document.getElementById("root"), { directory: createFixedWorkspaceDirectory(storage) });
window.__mem = mem;
window.__ready = null;
const t0 = performance.now();
mount.ready.then(async () => {
  const at = Math.round(performance.now() - t0);
  const role = mount.store?.getState().sync?.access?.roles?.root ?? null;
  const handles = !!mount.store && !!mount.commands;
  const result = await mount.commands.callTool("workspace.card.create", { parentId: "root", title: "After ready" }, "ui");
  window.__ready = { at, role, handles, created: !result.isError };
});
`;

const open = ({ module, viewport }) =>
  openStage(browser, { consoleLog: log, viewport, setup: module && replaceMain(module) });
const block = (id, opts, body) => R.block(id, () => open(opts), body);
const childTitles = async (page, parentId) =>
  (await call(page, "workspace.card.list", { parentId })).data.cards.map((c) => c.meta.title);

await block("F1", { module: NOTE_MODULE }, async ({ page }) => {
  await page.getByText("APP NOTE THUMB").waitFor({ timeout: 5000 });
  const thumb = await page.getByText("APP NOTE THUMB").count();
  const builtIn = await page.locator('textarea, :text("Empty note")').count();
  R.record(
    "F1a app note thumbnail is the app view (no built-in note view)",
    thumb === 1 && builtIn === 0,
    J({ thumb, builtIn }),
  );
  const id = (await call(page, "workspace.search", { query: "M1" })).data.results[0]?.id;
  await call(page, "workspace.nav.focus", { cardId: id });
  await page.getByText("APP NOTE FULL").waitFor({ timeout: 5000 });
  const area = await page.locator("main textarea").count();
  R.record("F1b app note full view is the app view (no textarea)", area === 0, J({ area }));
});

await block("F2", { module: TWO_MOUNTS }, async ({ page }) => {
  await page.waitForFunction(
    () => document.querySelectorAll("[data-chlorofil-workspace]").length === 2,
    null,
    { timeout: 10000 },
  );
  const errors = await page.evaluate(() => window.__errors);
  R.record(
    "F2a second mountChlorofil on the same page: no error, both shells render",
    errors.length === 0,
    J(errors),
  );
  const afterA = await page.evaluate(() => {
    window.__offA();
    return window.__has();
  });
  R.record(
    "F2b unmounting one: built-in types stay registered for the other",
    afterA.every(Boolean),
    J(afterA),
  );
  const afterB = await page.evaluate(() => {
    window.__offB();
    window.__offB();
    return window.__has();
  });
  R.record(
    "F2c unmounting the last (twice): built-in types removed",
    afterB.every((h) => !h),
    J(afterB),
  );
});

await block("F3", {}, async ({ page }) => {
  for (const [label, text] of [
    ["[]", "[]"],
    ["null", "null"],
    ['"x"', '"x"'],
  ]) {
    const chooser = page.waitForEvent("filechooser");
    await call(page, "workspace.import", {});
    await (
      await chooser
    ).setFiles({ name: "w.json", mimeType: "application/json", buffer: Buffer.from(text) });
    const dialog = page.getByRole("dialog", { name: "This file cannot be imported" });
    await dialog.waitFor({ timeout: 5000 });
    const message = await dialog.textContent();
    R.record(
      `F3 import ${label}: "This file cannot be imported" with the invalidImport reason, not invalid arguments`,
      /not a workspace export/.test(message) && !/Invalid arguments/.test(message),
      message,
    );
    await dialog.getByRole("button", { name: "Close" }).click();
    await dialog.waitFor({ state: "hidden" });
  }
  const tool = await call(page, "workspace.import", { file: [] }, "assistant");
  R.record(
    "F3d assistant import of [] refused with code invalidImport",
    tool.isError && tool.data?.code === "invalidImport",
    J(tool.data),
  );
});

await block("F5", {}, async ({ page }) => {
  const zebra = (
    await call(page, "workspace.card.create", {
      parentId: "root",
      type: "note",
      title: "Zebra note",
    })
  ).data.id;
  const other = (await call(page, "workspace.card.create", { parentId: "root", title: "Other" }))
    .data.id;
  await page.locator(`main article[data-chlorofil-card="${zebra}"]`).focus();
  await page.keyboard.press("Control+d");
  await frames(page, 2);
  await page.locator(`main article[data-chlorofil-card="${zebra}"]`).focus();
  await page.keyboard.press("Control+d");
  await frames(page, 2);
  const root = await childTitles(page, "root");
  R.record(
    'F5a Ctrl+D twice: "Zebra note (copy)" then "Zebra note (copy 2)"',
    root.filter((t) => t === "Zebra note (copy)").length === 1 &&
      root.includes("Zebra note (copy 2)"),
    J(root),
  );
  await call(page, "workspace.card.copy", { cardId: zebra, newParentId: other });
  await call(page, "workspace.card.copy", { cardId: zebra, newParentId: other });
  const inner = await childTitles(page, other);
  R.record(
    'F5b into another parent: the title kept, then "(copy)" when it collides',
    J(inner) === J(["Zebra note", "Zebra note (copy)"]),
    J(inner),
  );
});

await block("F6", { viewport: { width: 1280, height: 600 } }, async ({ page }) => {
  await page.evaluate(async () => {
    for (let i = 0; i < 60; i++)
      await window.__chlorofil.registry.callTool(
        "workspace.card.create",
        { parentId: "root", title: `Card ${i}` },
        "ui",
      );
  });
  const first = (await call(page, "workspace.card.list", { parentId: "root" })).data.cards[0].meta
    .id;
  for (const [label, tool, args] of [
    ["move", "ui.movePicker.open", { cardId: first }],
    ["link", "ui.linkPicker.open", { parentId: first }],
  ]) {
    await call(page, tool, args);
    const dialog = page.getByRole("dialog");
    await dialog.waitFor();
    const m = await dialog.evaluate((d) => {
      const h = d.querySelector("h2").getBoundingClientRect();
      const list = d.querySelector('[role="listbox"]');
      return {
        h2: Math.round(h.height),
        lineHeight: parseFloat(getComputedStyle(d.querySelector("h2")).lineHeight),
        scrolls: list.scrollHeight > list.clientHeight,
      };
    });
    R.record(
      `F6 ${label} picker: heading at full line height, list scrolls`,
      m.h2 >= m.lineHeight - 1 && m.scrolls,
      J(m),
    );
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
  }
});

await block("F7", { module: READY_MODULE }, async ({ page }) => {
  await page.waitForFunction(() => window.__ready !== null, null, { timeout: 10000 });
  const ready = await page.evaluate(() => window.__ready);
  R.record(
    "F7a ChlorofilMount.ready (decision 267) resolves with store and commands set, only once the root's role is answered",
    ready.handles && ready.role === "editor" && ready.at >= 350 && ready.created,
    J(ready),
  );
  await page
    .waitForFunction(
      () => (window.__mem.ws?.tree.children ?? []).some((c) => c.title === "After ready"),
      null,
      { timeout: 4000 },
    )
    .catch(() => {});
  const saved = await page.evaluate(() => ({
    titles: (window.__mem.ws?.tree.children ?? []).map((c) => c.title),
    saves: window.__mem.saves,
  }));
  R.record(
    "F7b a card created as soon as ready resolved is saved by the boot's loop, no other change",
    saved.titles.includes("After ready"),
    J(saved),
  );
});

consoleCheck(
  R,
  log.filter((l) => !/Download the React DevTools/.test(l.text)),
);
await browser.close();
R.finish();
