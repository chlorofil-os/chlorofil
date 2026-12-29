/**
 * The reorder line (decision 210; spec 03-views §4, DS §3.3). Every check also asserts that at most
 * one line is open. The drag is this suite's own (drag.mjs has the shared one): it reads the lines
 * between the events.
 */
import {
  V3_KEY,
  consoleCheck,
  createReporter,
  frames,
  launch,
  openStage,
  settleAnimations,
  J,
  call,
} from "./lib.mjs";
import { shellHosts } from "./hosts.mjs";
import { cards, seedOf } from "./seed.mjs";

/* ------------------------------------------------------------------ seed */

const { card } = cards();
const A1 = card("A1");
const A2 = card("A2");
const A = card("A", [A1, A2]);
const B = card("B");
const C = card("C");
const F1 = card("F1");
const F2 = card("F2");
const F = card("F", [F1, F2], { data: { preview: "list" } });
const S = card("Stage", [A, B, C, F]);
const SEED = seedOf([S], { focusId: S.id });

const R = createReporter("drag-drop-criteria");
const log = [];
const browser = await launch();

/**
 * In-page helpers (`window.__rl`): an element by its spec (`{ kind, id }`), its box, and the open
 * reorder lines.
 */
const HELPERS = () => {
  const { all } = window.__e2e;
  const el = (spec) => {
    if (spec.kind === "tile")
      return all(`article[data-chlorofil-card="${spec.id}"]`).find((a) => !a.closest("aside"));
    if (spec.kind === "icon")
      return (
        all(`button[data-chlorofil-card="${spec.id}"]`).find((b) => b.closest("article"))
          ?.parentElement ?? null
      );
    if (spec.kind === "row")
      return (
        all(`[data-child-preview] button[data-chlorofil-card="${spec.id}"]`)[0]?.parentElement ??
        null
      );
    if (spec.kind === "stageBody") return all("main > div.relative > div.bg-chlorofil-desktop")[0];
    return null;
  };
  const box = (e) => {
    const r = e.getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: r.width, h: r.height };
  };
  /** The open reorder lines: their card, side, orientation and box. */
  const lines = () =>
    all("[data-reorder-line]")
      .filter((e) => e.matches(":popover-open"))
      .map((e) => ({
        card: e.getAttribute("data-card"),
        side: e.getAttribute("data-side"),
        orientation: e.getAttribute("data-orientation"),
        pointer: getComputedStyle(e).pointerEvents,
        ...box(e),
      }));
  window.__rl = { el, box, lines };
};

/**
 * A synthetic drag of `src` over `dst` (element specs for `__rl.el`) at `xFrac` / `yFrac` of its
 * box: dragstart, two frames, dragover, a frame; reads the open lines, the target's ring classes,
 * the boxes of the target and its neighbours (`near`: element specs). Then `end`: "drop" drops when
 * accepted, "leave" sends a dragleave to the stage body first, "cancel" only ends; the lines are
 * read again after. Returns everything read.
 */
async function drag(page, src, dst, { xFrac = 0.5, yFrac = 0.5, alt = false, end, near = [] }) {
  await settleAnimations(page);
  const r = await page.evaluate(
    async ([src, dst, xFrac, yFrac, alt, end, near]) => {
      const raf = () => new Promise((f) => requestAnimationFrame(f));
      const s = window.__rl.el(src);
      const d = window.__rl.el(dst);
      if (!s || !d) return { error: `missing ${JSON.stringify(!s ? src : dst)}` };
      const dt = new DataTransfer();
      const effects = { dropEffect: "none", effectAllowed: "none" };
      for (const key of Object.keys(effects)) {
        Object.defineProperty(dt, key, {
          get: () => effects[key],
          set: (v) => {
            effects[key] = v;
          },
        });
      }
      const base = {
        bubbles: true,
        cancelable: true,
        composed: true,
        dataTransfer: dt,
        altKey: alt,
      };
      s.dispatchEvent(new DragEvent("dragstart", { ...base, clientX: 0, clientY: 0 }));
      await raf();
      await raf();
      effects.dropEffect = "none";
      const rect = d.getBoundingClientRect();
      const opts = {
        ...base,
        clientX: rect.left + rect.width * xFrac,
        clientY: rect.top + rect.height * yFrac,
      };
      const ev = new DragEvent("dragover", opts);
      d.dispatchEvent(ev);
      await raf();
      const out = {
        prevented: ev.defaultPrevented,
        dropEffect: effects.dropEffect,
        lines: window.__rl.lines(),
        ring: d.className.split(/\s+/).filter((c) => c.startsWith("ring-")),
        target: window.__rl.box(d),
        near: near.map((n) => {
          const e = window.__rl.el(n);
          return e ? window.__rl.box(e) : null;
        }),
      };
      if (end === "leave") {
        const body = window.__rl.el({ kind: "stageBody" });
        d.dispatchEvent(new DragEvent("dragleave", { ...opts, relatedTarget: body }));
        await raf();
        out.afterLeave = window.__rl.lines();
      }
      if (end === "drop" && ev.defaultPrevented) d.dispatchEvent(new DragEvent("drop", opts));
      s.dispatchEvent(
        new DragEvent("dragend", {
          ...opts,
          ...(end === "drop" ? {} : { clientX: 0, clientY: 0 }),
        }),
      );
      await raf();
      out.afterEnd = window.__rl.lines();
      return out;
    },
    [src, dst, xFrac, yFrac, alt, end, near],
  );
  await frames(page, 3);
  return r;
}

const tile = (id) => ({ kind: "tile", id });
const icon = (id) => ({ kind: "icon", id });
const row = (id) => ({ kind: "row", id });
const near = (a, b, tol = 1.5) => Math.abs(a - b) <= tol;
/** A line's horizontal centre. */
const centreX = (l) => l.left + l.w / 2;
/** The titles of card `id`'s children. */
const kids = async (page, id) =>
  (await call(page, "workspace.card.list", { parentId: id })).data.cards.map((c) => c.meta.title);

for (const { id: name, path } of shellHosts()) {
  const open = () =>
    openStage(browser, {
      seeds: { [V3_KEY]: SEED },
      consoleLog: log,
      hash: path,
      initScripts: [HELPERS],
    });
  await R.block(name, open, async ({ page }) => {
    await page.waitForFunction(
      (ids) => ids.every((id) => window.__rl?.el({ kind: "tile", id })),
      [A.id, B.id, C.id, F.id],
      { timeout: 15000 },
    );
    await frames(page, 3);

    const l1 = await drag(page, tile(C.id), tile(B.id), {
      xFrac: 0.1,
      end: "cancel",
      near: [tile(A.id)],
    });
    const [a1] = l1.near ?? [];
    const one1 = l1.lines?.[0];
    R.record(
      `RL1 [${name}] C over B's left edge: one vertical 2px line before B, centred in the A|B gap, as tall as B, pointer-events none; gone on cancel`,
      l1.prevented &&
        l1.lines.length === 1 &&
        one1.card === B.id &&
        one1.side === "before" &&
        one1.orientation === "vertical" &&
        near(one1.w, 2, 0.5) &&
        !!a1 &&
        near(centreX(one1), (a1.right + l1.target.left) / 2) &&
        near(one1.top, l1.target.top) &&
        near(one1.h, l1.target.h) &&
        one1.pointer === "none" &&
        l1.afterEnd.length === 0,
      J({ l1 }),
    );

    const l2 = await drag(page, tile(A.id), tile(B.id), {
      xFrac: 0.9,
      end: "cancel",
      near: [tile(C.id)],
    });
    const [c2] = l2.near ?? [];
    const one2 = l2.lines?.[0];
    R.record(
      `RL2 [${name}] A over B's right edge: one vertical line after B, centred in the B|C gap`,
      l2.prevented &&
        l2.lines.length === 1 &&
        one2.card === B.id &&
        one2.side === "after" &&
        one2.orientation === "vertical" &&
        !!c2 &&
        near(centreX(one2), (l2.target.right + c2.left) / 2) &&
        l2.afterEnd.length === 0,
      J({ l2 }),
    );

    const l3 = await drag(page, tile(A.id), tile(B.id), { xFrac: 0.9, alt: true, end: "cancel" });
    const one3 = l3.lines?.[0];
    R.record(
      `RL3 [${name}] Alt-copy over B's right edge: dropEffect copy, the same line after B`,
      l3.prevented &&
        l3.dropEffect === "copy" &&
        l3.lines.length === 1 &&
        one3.card === B.id &&
        one3.side === "after" &&
        !!one2 &&
        near(one3.left, one2.left) &&
        near(one3.top, one2.top),
      J({ l3 }),
    );

    const l4 = await drag(page, tile(C.id), tile(B.id), { xFrac: 0.5, end: "cancel" });
    R.record(
      `RL4 [${name}] C over B's centre: nest ring on B, no line`,
      l4.prevented &&
        l4.ring.includes("ring-primary") &&
        l4.ring.includes("ring-2") &&
        l4.lines.length === 0,
      J({ l4 }),
    );

    const l5a = await drag(page, tile(A.id), icon(A1.id), { xFrac: 0.1, end: "cancel" });
    const l5b = await drag(page, tile(A.id), tile(B.id), { xFrac: 0.1, end: "cancel" });
    R.record(
      `RL5 [${name}] invalid drops show no line: A beside its own child A1 (no-drop), A before B (already there)`,
      !l5a.error &&
        !l5a.prevented &&
        l5a.lines.length === 0 &&
        !l5b.prevented &&
        l5b.lines.length === 0,
      J({ l5a, l5b }),
    );

    const l6a = await drag(page, tile(C.id), tile(B.id), { xFrac: 0.1, end: "leave" });
    const l6b = await drag(page, tile(C.id), tile(A.id), { xFrac: 0.1, end: "drop" });
    const order = await kids(page, S.id);
    R.record(
      `RL6 [${name}] leaving B takes the line away; a drop takes it away and lands where it showed (C before A)`,
      l6a.lines.length === 1 &&
        l6a.afterLeave.length === 0 &&
        l6b.lines.length === 1 &&
        l6b.lines[0].card === A.id &&
        l6b.lines[0].side === "before" &&
        l6b.afterEnd.length === 0 &&
        J(order) === J(["C", "A", "B", "F"]),
      J({ l6a, l6b, order }),
    );

    const l7 = await drag(page, icon(A2.id), icon(A1.id), {
      xFrac: 0.1,
      end: "cancel",
    });
    const one7 = l7.lines?.[0];
    R.record(
      `RL7 [${name}] icon cell A2 over A1's left edge: one vertical line before A1, as tall as the cell, left of it`,
      l7.prevented &&
        l7.lines.length === 1 &&
        one7.card === A1.id &&
        one7.side === "before" &&
        one7.orientation === "vertical" &&
        near(one7.h, l7.target.h) &&
        one7.right <= l7.target.left + 0.5,
      J({ l7 }),
    );

    const l8a = await drag(page, row(F1.id), row(F2.id), {
      yFrac: 0.9,
      end: "cancel",
    });
    const l8b = await drag(page, row(F2.id), row(F1.id), {
      yFrac: 0.1,
      end: "cancel",
    });
    const l8c = await drag(page, row(F2.id), row(F1.id), { yFrac: 0.9, end: "cancel" });
    const [a, b] = [l8a.lines?.[0], l8b.lines?.[0]];
    R.record(
      `RL8 [${name}] list preview rows: bottom quarter → horizontal 2px line after, top quarter → before, as wide as the row; F2 below F1 (already there) shows none`,
      l8a.prevented &&
        l8a.lines.length === 1 &&
        a.card === F2.id &&
        a.side === "after" &&
        a.orientation === "horizontal" &&
        near(a.h, 2, 0.5) &&
        near(a.w, l8a.target.w) &&
        a.top >= l8a.target.bottom - 1.5 &&
        l8b.lines.length === 1 &&
        b.card === F1.id &&
        b.side === "before" &&
        b.orientation === "horizontal" &&
        b.bottom <= l8b.target.top + 1.5 &&
        !l8c.prevented &&
        l8c.lines.length === 0,
      J({ l8a, l8b, l8c }),
    );

    const draggable = await page.evaluate(
      (spec) => window.__rl.el(spec).getAttribute("draggable"),
      row(F1.id),
    );
    const l9 = await drag(page, tile(C.id), row(F1.id), { end: "drop" });
    const nested = await kids(page, F1.id);
    R.record(
      `RL9 [${name}] a list preview row is draggable; a tile dropped on its middle nests into that child, no line`,
      draggable === "true" && l9.prevented && l9.lines.length === 0 && J(nested) === J(["C"]),
      J({ draggable, l9, nested }),
    );
  });
}

consoleCheck(R, log);
await browser.close();
R.finish();
