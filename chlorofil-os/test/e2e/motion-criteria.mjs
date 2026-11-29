/**
 * Card motion: card-move motion, spring-loaded crumbs and the drag snap-back (plan decisions 190,
 * 192, 193, 194, 197; spec 05-shell §9, spec 03-views §4, DS §1.7), in each shell (`react` at
 * `/`, `wc` at test/e2e/fixtures/host/elements.html).
 *
 * Card move motion (IDs `MOVE M1`–`MOVE M6`): MOVE M1 a reorder (`workspace.card.move`) plays a
 * translate on every sibling that moved, running right after the move; MOVE M2 an added card's
 * tile enters (fade and scale); MOVE M3 a drag reorder animates the siblings, never the dragged
 * tile; MOVE M4 a zoom (a focus change in and back out) plays no card motion; MOVE M5 under
 * prefers-reduced-motion a move, an add and a move out play none; MOVE M6 a tile moved out of the
 * stage (decision 197) leaves through an inert, `aria-hidden` copy (`[data-card-exit]`) at its
 * last box that fades and scales out, the shifted siblings glide, and the copy is gone after the
 * exit. Card motion is recognised by its keyframes: `element.animate` is wrapped to record the
 * calls (a `translate(…)` first frame is a move, opacity 0 with a scale an entry, opacity 1 to 0
 * an exit). S1–S4 spring-loaded crumbs (decision 192, spec 03-views §4) with real mouse drags
 * (page.mouse down, stepped moves, up: Chromium's HTML5 DnD): S1 resting on an ancestor crumb
 * zooms there mid-drag (not before 700ms, one history entry, no card motion), on the forward-trail
 * crumb back (the dragged tile faded there), and a drop on a tile of the new stage nests into it;
 * S2 a drag released off any target after a spring zoom (its source tile gone) still ends; S3 a
 * quick drop on a crumb appends to its card without a zoom; S4 resting on the current crumb does
 * not zoom; S5 the cancel of S2 returns the stage to the drag's origin (decision 194), nothing left
 * faded; S6 a drag that sprang to an ancestor crumb and is released off any target returns to its
 * origin stage through the history (the entry index as before the drag; `history.length` keeps the
 * spring's entry as a forward entry; Back from there goes where it went before), the source
 * unfaded and a snap-back copy landing on its tile. R1–R3 drag snap-back (decision 193), real
 * mouse drags: R1 released off any target, a copy of the tile (`[data-drag-return]`) starts around
 * the release point and glides back (its animation ending within 400ms), the source faded until
 * then and unfaded at its place after; R2 a valid drop plays no snap-back; R3 under prefers-reduced-motion a cancel
 * plays none and the fade ends at once; R4 Escape pressed mid-drag over a valid target cancels it
 * (no drop, a snap-back). Playwright delivers that Escape (`page.keyboard.press` while its mouse
 * drags) to Chromium as the drag's cancel (`Input.dispatchDragEvent` "dragCancel"), as the OS does
 * for a real Escape: the page gets no keydown, only the `dragend` with `dropEffect` "none" the
 * shells handle.
 *
 * Runs on the dev server (BASE_URL). Tool calls go through the page's registry
 * (`window.__chlorofil.registry`, or the element's `commands`). One browser; every block opens a
 * fresh context with its own seed.
 * Usage: npm run test:e2e -- motion-criteria   (env: ONLY=<block>,... where a block is react, wc,
 * react-reduced, wc-reduced, react-spring, wc-spring, react-return, wc-return;
 * E2E_SHELL=<host name of test/e2e/hosts.mjs>[,<name>…] picks the shells of every block, `react`
 * and `wc` when unset; DEBUG=1)
 */
import {
  BASE_URL,
  captureConsole,
  consoleCheck,
  createReporter,
  frames,
  launch,
  settleAnimations,
  J,
  sleep,
  until,
  registryCall,
  stageOf,
} from "./lib.mjs";
import { hostPage, shellHosts } from "./hosts.mjs";

const R = createReporter("motion-criteria");
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
/**
 * Bound on a cancelled spring drag's return (decision 194, shell-common/dragReturn.ts): the source
 * stays faded until the snap-back copy lands, after the zoom back (220ms), its settle and the
 * copy's glide (220ms), about 600ms; the fallbacks (origin wait 1500ms, tile wait 500ms, copy limit
 * 320ms) end it by ~2.4s.
 */
const RETURN_MS = 3000;
/**
 * Longer than the motion's settle window after a scope change (300ms) and its longest animation.
 */
const QUIET = 500;

const log = [];
const browser = await launch();

/**
 * In-page helpers (`window.__motion`): either shell's registry, queries through shadow roots, the
 * recorded `element.animate` calls, and whether card `id`'s tracked element runs an animation.
 * A call on a `::view-transition-*` pseudo-element is the zoom view transition's morph (its group
 * placed by `translate`), not card motion: it is recorded as kind "zoom".
 */
const PAGE_HELPERS = () => {
  const registry = () =>
    window.__chlorofil?.registry ?? document.querySelector("chlorofil-workspace")?.commands;
  const all = (selector, root = document) => {
    const out = [...root.querySelectorAll(selector)];
    for (const el of root.querySelectorAll("*")) {
      if (el.shadowRoot) out.push(...all(selector, el.shadowRoot));
    }
    return out;
  };
  const calls = [];
  const animate = Element.prototype.animate;
  Element.prototype.animate = function (keyframes, options) {
    const first = (Array.isArray(keyframes) ? keyframes[0] : null) ?? {};
    const last = (Array.isArray(keyframes) ? keyframes[keyframes.length - 1] : null) ?? {};
    const transform = typeof first.transform === "string" ? first.transform : "";
    const kind = options?.pseudoElement?.startsWith("::view-transition")
      ? "zoom"
      : transform.startsWith("translate(")
        ? "move"
        : first.opacity === 0 && transform.startsWith("scale(")
          ? "enter"
          : first.opacity === 1 && last.opacity === 0 && this.hasAttribute("data-card-exit")
            ? "exit"
            : "other";
    const ret = this.hasAttribute("data-drag-return");
    let box = null;
    let end = null;
    if (ret) {
      const r = this.getBoundingClientRect();
      const m = /translate\((-?[\d.]+)px, (-?[\d.]+)px\)/.exec(transform);
      box = m && {
        left: r.left + Number(m[1]),
        top: r.top + Number(m[2]),
        width: r.width,
        height: r.height,
      };
      end = { left: r.left, top: r.top };
    }
    calls.push({
      kind,
      ret,
      box,
      end,
      id:
        this.getAttribute("data-chlorofil-card") ??
        this.getAttribute("card-id") ??
        this.getAttribute("data-tree-id") ??
        this.getAttribute("data-card-exit"),
      tree: this.hasAttribute("data-tree-id"),
    });
    return animate.call(this, keyframes, options);
  };
  const tracked = (id) => [
    ...all(`[data-chlorofil-card="${id}"]:not([data-size])`),
    ...all(`chlorofil-card[card-id="${id}"][size="thumbnail"]`),
  ];
  const running = (id) =>
    tracked(id).some((el) => el.getAnimations().some((a) => a.playState === "running"));
  const stage = () =>
    calls.filter(
      (c) => !c.tree && !c.ret && (c.kind === "move" || c.kind === "enter" || c.kind === "exit"),
    );
  const returns = () => calls.filter((c) => c.ret);
  window.__motion = { registry, all, calls, running, stage, returns };
};

const call = registryCall({ registry: "window.__motion.registry()", raw: true });

async function create(page, parentId, title) {
  const r = await call(page, "workspace.card.create", { parentId, type: "container", title });
  if (r.isError) throw new Error(`create ${title}: ${r.text}`);
  return r.data.id;
}

async function focus(page, id) {
  await call(page, "workspace.nav.focus", { cardId: id });
  await until(async () => (await stageOf(page)) === id);
  await frames(page, 3);
}

/** Clears the recorded calls. */
const reset = (page) => page.evaluate(() => window.__motion.calls.splice(0));

/** The stage's card-motion calls since the last reset, and which of `ids` run an animation now. */
const observe = (page, ids) =>
  page.evaluate(
    (ids) => ({
      calls: window.__motion.stage(),
      running: ids.filter((id) => window.__motion.running(id)),
    }),
    ids,
  );

/** Runs tool `name` and observes on the next frame (the motion has started, not ended). */
const callAndObserve = (page, name, args, ids) =>
  page.evaluate(
    async ([n, a, ids]) => {
      const r = await window.__motion.registry().callTool(n, a, "ui");
      await new Promise((done) => requestAnimationFrame(() => done(null)));
      return {
        isError: !!r.isError,
        data: r.structuredContent,
        calls: window.__motion.stage(),
        running: ids.filter((id) => window.__motion.running(id)),
      };
    },
    [name, args, ids],
  );

/**
 * Drags tile `src` onto the left quarter of tile `dst` (a reorder before it) with DOM drag events.
 */
const dragBefore = (page, src, dst, ids) =>
  page.evaluate(
    async ([src, dst, ids]) => {
      const frame = (id) => window.__motion.all(`article[data-chlorofil-card="${id}"]`)[0];
      const s = frame(src);
      const d = frame(dst);
      if (!s || !d) return { error: `missing ${!s ? src : dst}` };
      const dt = new DataTransfer();
      const rect = d.getBoundingClientRect();
      const opts = {
        bubbles: true,
        cancelable: true,
        composed: true,
        dataTransfer: dt,
        clientX: rect.left + rect.width * 0.1,
        clientY: rect.top + 40,
      };
      s.dispatchEvent(new DragEvent("dragstart", opts));
      await new Promise((done) => requestAnimationFrame(() => done(null)));
      const over = new DragEvent("dragover", opts);
      d.dispatchEvent(over);
      d.dispatchEvent(new DragEvent("drop", opts));
      s.dispatchEvent(new DragEvent("dragend", opts));
      await new Promise((done) => requestAnimationFrame(() => done(null)));
      return {
        accepted: over.defaultPrevented,
        calls: window.__motion.stage(),
        running: ids.filter((id) => window.__motion.running(id)),
      };
    },
    [src, dst, ids],
  );

const childIds = (page, id) =>
  page.evaluate(async (id) => {
    const r = await window.__motion
      .registry()
      .callTool("workspace.card.list", { parentId: id }, "ui");
    return (r.structuredContent?.cards ?? []).map((c) => c.meta.id);
  }, id);

let pageN = 0;

/** A fresh context on `kind` with empty storage. */
async function openShell(kind, extra = {}) {
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 }, ...extra });
  await context.addInitScript(() => {
    if (window.name === "__motion_cleared__") return;
    localStorage.clear();
    window.name = "__motion_cleared__";
  });
  await context.addInitScript(PAGE_HELPERS);
  const page = await context.newPage();
  captureConsole(page, log, `[${kind}${++pageN}] `);
  await page.goto(`${BASE_URL}${hostPage(kind)}`, { waitUntil: "load" });
  await page.waitForFunction(() => !!window.__motion?.registry(), null, { timeout: 15000 });
  await page.locator("main[data-chlorofil-card]").first().waitFor({ timeout: 15000 });
  await frames(page, 2);
  return { context, page };
}

/** Root's children "A" … "F", then "Big" with 24 children (more than the first render's tiles). */
async function seed(page) {
  const ids = {};
  for (const title of ["A", "B", "C", "D", "E", "F"])
    ids[title] = await create(page, "root", title);
  ids.Big = await create(page, "root", "Big");
  for (let i = 1; i <= 24; i++) await create(page, ids.Big, `Inner ${i}`);
  return ids;
}

const movedOf = (calls) => [...new Set(calls.filter((c) => c.kind === "move").map((c) => c.id))];
const enteredOf = (calls) => [...new Set(calls.filter((c) => c.kind === "enter").map((c) => c.id))];
const exitedOf = (calls) => [...new Set(calls.filter((c) => c.kind === "exit").map((c) => c.id))];

/** The exit copies in the page now (decision 197): card id, box, and how they take input. */
const exitCopies = (page) =>
  page.evaluate(() =>
    window.__motion.all("[data-card-exit]").map((el) => {
      const r = el.getBoundingClientRect();
      return {
        id: el.getAttribute("data-card-exit"),
        box: { left: r.left, top: r.top, width: r.width, height: r.height },
        hidden: el.getAttribute("aria-hidden") === "true",
        inert: el.inert,
        pointer: getComputedStyle(el).pointerEvents,
        cards: el.querySelectorAll("[data-chlorofil-card], [card-id]").length,
        text: el.textContent.length,
      };
    }),
  );

/** The box of card `id`'s tracked tile element (React's article, the Web Components host). */
const trackedBox = (page, id) =>
  page.evaluate((id) => {
    const el =
      window.__motion.all(`chlorofil-card[card-id="${id}"][size="thumbnail"]`)[0] ??
      window.__motion.all(`main article[data-chlorofil-card="${id}"]`)[0];
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, width: r.width, height: r.height };
  }, id);

/** Whether box `a` is `b` within `px` (an exit's first frame is already slightly scaled). */
const near = (a, b, px = 6) =>
  !!a && !!b && ["left", "top", "width", "height"].every((k) => Math.abs(a[k] - b[k]) <= px);

async function motionCheck(tag, page, t) {
  await focus(page, "root");
  await sleep(QUIET);
  await reset(page);
  const shifted = ["A", "B", "C", "D", "E"].map((k) => t[k]);
  const m1 = await callAndObserve(
    page,
    "workspace.card.move",
    { cardId: t.F, newParentId: "root", index: 0 },
    shifted,
  );
  const moved = movedOf(m1.calls);
  R.record(
    `${tag} MOVE M1 a reorder (F to the front) plays a translate on each sibling it shifted (A … E), running on the next frame`,
    !m1.isError &&
      shifted.every((id) => moved.includes(id)) &&
      m1.running.length === shifted.length,
    J({ moved: moved.length, running: m1.running.length, isError: m1.isError }),
  );

  await sleep(QUIET);
  await reset(page);
  const m2 = await page.evaluate(async () => {
    const r = await window.__motion
      .registry()
      .callTool("workspace.card.create", { parentId: "root", type: "container", title: "G" }, "ui");
    await new Promise((done) => requestAnimationFrame(() => done(null)));
    const id = r.structuredContent?.id;
    return { id, calls: window.__motion.stage(), running: window.__motion.running(id) };
  });
  R.record(
    `${tag} MOVE M2 an added card's tile enters (opacity 0 and scale 0.96 to 1), running on the next frame; nothing else moves`,
    !!m2.id && enteredOf(m2.calls).includes(m2.id) && m2.running && movedOf(m2.calls).length === 0,
    J({ entered: enteredOf(m2.calls), moved: movedOf(m2.calls), running: m2.running }),
  );

  await sleep(QUIET);
  await reset(page);
  const m3 = await dragBefore(page, t.C, t.A, [t.A, t.B]);
  const order = await childIds(page, "root");
  const dragMoved = movedOf(m3.calls ?? []);
  R.record(
    `${tag} MOVE M3 a drag reorder (C before A) animates the shifted siblings (A, B), not the dragged tile`,
    !m3.error &&
      order.indexOf(t.C) === order.indexOf(t.A) - 1 &&
      dragMoved.includes(t.A) &&
      dragMoved.includes(t.B) &&
      !dragMoved.includes(t.C) &&
      !enteredOf(m3.calls).includes(t.C),
    J({ ...m3, calls: undefined, moved: dragMoved, draggedId: t.C, order }),
  );

  await sleep(QUIET);
  await reset(page);
  await focus(page, t.Big);
  await sleep(QUIET * 2);
  const zin = await observe(page, []);
  await reset(page);
  await focus(page, "root");
  await sleep(QUIET * 2);
  const zout = await observe(page, []);
  R.record(
    `${tag} MOVE M4 a zoom in (to a card with 24 children) and back out plays no card motion, also while the rest of the first render's tiles arrive`,
    zin.calls.length === 0 && zout.calls.length === 0,
    J({ in: zin.calls.slice(0, 5), out: zout.calls.slice(0, 5) }),
  );

  await sleep(QUIET);
  await settleAnimations(page);
  await reset(page);
  const before = await trackedBox(page, t.D);
  const m6 = await callAndObserve(
    page,
    "workspace.card.move",
    { cardId: t.D, newParentId: t.Big },
    [t.E],
  );
  const copies = await exitCopies(page);
  const copy = copies.find((c) => c.id === t.D);
  await sleep(QUIET);
  const after = await exitCopies(page);
  R.record(
    `${tag} MOVE M6 a tile moved out (D into Big) leaves through an exit (opacity 1 to 0, scale to 0.96): an inert, aria-hidden copy without card ids at its last box, no pointer input; the siblings after it glide; the copy is gone ${QUIET}ms later`,
    !m6.isError &&
      J(exitedOf(m6.calls)) === J([t.D]) &&
      movedOf(m6.calls).includes(t.E) &&
      !!copy &&
      copy.hidden &&
      copy.inert &&
      copy.pointer === "none" &&
      copy.cards === 0 &&
      copy.text > 0 &&
      near(copy.box, before) &&
      after.length === 0,
    J({ exited: exitedOf(m6.calls), moved: movedOf(m6.calls), before, copy, after: after.length }),
  );
}

async function reducedCheck(tag, page, t) {
  await focus(page, "root");
  await sleep(QUIET);
  await reset(page);
  await call(page, "workspace.card.move", { cardId: t.F, newParentId: "root", index: 0 });
  await create(page, "root", "G");
  await call(page, "workspace.card.move", { cardId: t.D, newParentId: t.Big });
  await frames(page, 1);
  const copies = await exitCopies(page);
  await sleep(QUIET);
  const seen = await observe(page, []);
  const any = await page.evaluate(() => window.__motion.calls.filter((c) => c.kind !== "other"));
  R.record(
    `${tag} MOVE M5 under prefers-reduced-motion a reorder, an add and a move out play no card motion (stage or tree) and leave no exit copy`,
    seen.calls.length === 0 && any.length === 0 && copies.length === 0,
    J({ any: any.slice(0, 5), copies }),
  );

  await sleep(QUIET);
  await reset(page);
  const r3 = await cancelDrag(page, t.A);
  await frames(page, 2);
  const r3Faded = await faded(page);
  const r3Layers = await returnLayers(page);
  R.record(
    `${tag} R3 under prefers-reduced-motion a drag released off any target plays no snap-back copy and the source's fade ends at once`,
    r3.layers === 0 && r3.returns === 0 && r3Layers === 0 && r3Faded.length === 0,
    J({ ...r3, r3Faded, r3Layers }),
  );
}

/** The visible crumb of card title `title` (ancestor, current or forward trail). */
const crumbOf = (page, title) =>
  page.locator(`nav[aria-label="Card path"] :is(button, span)[title="${title}"]:visible`).first();

/** The stage tile of card `id`. */
const tileOf = (page, id) => page.locator(`main article[data-chlorofil-card="${id}"]`).first();

/** Presses on tile `id`'s header and starts a real drag (a few small moves). */
async function pick(page, id) {
  await settleAnimations(page);
  const b = await tileOf(page, id).locator("header").first().boundingBox();
  await page.mouse.move(b.x + 18, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + 40, b.y + 20, { steps: 5 });
}

/** Moves the dragging pointer to the middle of `locator`'s box (fraction `fx` across). */
async function hover(locator, page, fx = 0.5) {
  const b = await locator.boundingBox();
  if (!b) throw new Error("no box to hover");
  await page.mouse.move(b.x + b.width * fx, b.y + b.height / 2, { steps: 12 });
  await page.mouse.move(b.x + b.width * fx + 1, b.y + b.height / 2, { steps: 1 });
}

/** How many snap-back layers (`[data-drag-return]`) are in the page now. */
const returnLayers = (page) =>
  page.evaluate(() => window.__motion.all("[data-drag-return]").length);

/** The stage tile of card `id`'s viewport box (after any running finite animation). */
async function tileBox(page, id) {
  await settleAnimations(page);
  return tileOf(page, id).boundingBox();
}

/**
 * Drags tile `id` to the top bar's "Workspace menu" button (no drop target) and releases it; reads
 * at once whether a snap-back layer shows and animates, which cards are faded, and the recorded
 * snap-back calls; `at` is the release point, `endsIn` the end time (ms) of the layers' longest
 * animation by its own timing (null without one).
 */
async function cancelDrag(page, id) {
  await pick(page, id);
  const menu = page.getByRole("button", { name: "Workspace menu" }).first();
  await hover(menu, page);
  const b = await menu.boundingBox();
  const at = { x: b.x + b.width / 2 + 1, y: b.y + b.height / 2 };
  await page.mouse.up();
  const now = await page.evaluate(() => {
    const layers = window.__motion.all("[data-drag-return]");
    const ends = layers.flatMap((l) =>
      l.getAnimations().map((a) => Number(a.effect?.getComputedTiming().endTime)),
    );
    return {
      layers: layers.length,
      animating: layers.some((l) => l.getAnimations().some((a) => a.playState === "running")),
      endsIn: ends.length > 0 ? Math.max(...ends) : null,
      faded: window.__motion
        .all('[data-dragging="true"]')
        .map((el) => el.getAttribute("data-chlorofil-card") ?? el.getAttribute("card-id")),
      returns: window.__motion.returns().length,
      box: window.__motion.returns()[0]?.box ?? null,
    };
  });
  return { ...now, at };
}

async function returnCheck(tag, page, t) {
  await focus(page, "root");
  await sleep(QUIET);
  await reset(page);
  const before = await tileBox(page, t.A);
  const r1 = await cancelDrag(page, t.A);
  const gone = await until(async () => (await returnLayers(page)) === 0, 2000, 10);
  await sleep(QUIET);
  const after = await tileBox(page, t.A);
  const afterFaded = await faded(page);
  const opacity = await tileOf(page, t.A).evaluate((el) => Number(getComputedStyle(el).opacity));
  const stayed = await parentOf(page, t.A);
  const startsAt =
    !!r1.box &&
    r1.at.x >= r1.box.left - 2 &&
    r1.at.x <= r1.box.left + r1.box.width + 2 &&
    r1.at.y >= r1.box.top - 2 &&
    r1.at.y <= r1.box.top + r1.box.height + 2;
  const same =
    !!before &&
    !!after &&
    Math.abs(before.x - after.x) <= 1 &&
    Math.abs(before.y - after.y) <= 1 &&
    Math.abs(before.width - after.width) <= 1;
  R.record(
    `${tag} R1 a real drag released off any target (the top bar's Workspace menu) shows one snap-back copy starting around the release point and animating back, the source faded meanwhile; the copy's animation ends within 400ms by its own timing, the copy goes and the source tile ends unfaded (opacity 1) at its place, the card unmoved`,
    r1.layers === 1 &&
      r1.animating &&
      r1.returns === 1 &&
      r1.faded.includes(t.A) &&
      startsAt &&
      !!gone &&
      r1.endsIn !== null &&
      r1.endsIn <= 400 &&
      afterFaded.length === 0 &&
      opacity === 1 &&
      same &&
      stayed === "root",
    J({ ...r1, gone, before, after, afterFaded, opacity, stayed, startsAt }),
  );

  await sleep(QUIET);
  await reset(page);
  await pick(page, t.A);
  await hover(tileOf(page, t.B), page, 0.5);
  await page.mouse.up();
  const r2Now = await returnLayers(page);
  await sleep(QUIET);
  const r2 = {
    now: r2Now,
    later: await returnLayers(page),
    returns: await page.evaluate(() => window.__motion.returns().length),
    faded: await faded(page),
    parent: await parentOf(page, t.A),
  };
  R.record(
    `${tag} R2 a valid drop (A onto tile B's centre: nests) plays no snap-back copy and ends the fade`,
    r2.now === 0 &&
      r2.later === 0 &&
      r2.returns === 0 &&
      r2.faded.length === 0 &&
      r2.parent === t.B,
    J(r2),
  );

  await sleep(QUIET);
  await reset(page);
  await page.evaluate(() => {
    window.__dragEnds = [];
    document.addEventListener(
      "dragend",
      (e) => window.__dragEnds.push(e.dataTransfer?.dropEffect ?? null),
      true,
    );
  });
  const beforeC = await tileBox(page, t.C);
  await pick(page, t.C);
  await hover(tileOf(page, t.D), page, 0.5);
  await page.keyboard.press("Escape");
  const ends = await until(
    () => page.evaluate(() => (window.__dragEnds.length > 0 ? [...window.__dragEnds] : null)),
    2000,
    10,
  );
  const r4Now = {
    layers: await returnLayers(page),
    returns: await page.evaluate(() => window.__motion.returns().length),
  };
  await page.mouse.up();
  const r4Gone = await until(async () => (await returnLayers(page)) === 0, 2000, 10);
  await sleep(QUIET);
  const r4 = {
    ends,
    ...r4Now,
    gone: r4Gone,
    faded: await faded(page),
    parent: await parentOf(page, t.C),
    dChildren: await childIds(page, t.D),
    before: beforeC,
    after: await tileBox(page, t.C),
  };
  const r4Same =
    !!r4.before &&
    !!r4.after &&
    Math.abs(r4.before.x - r4.after.x) <= 1 &&
    Math.abs(r4.before.y - r4.after.y) <= 1;
  R.record(
    `${tag} R4 Escape mid-drag over a valid target (C over tile D's centre; a real Escape key press, which Playwright delivers to Chromium as the drag's cancel) ends the drag with a dragend whose dropEffect is "none": no drop (C stays under root, D has no children), one snap-back copy plays and goes, nothing stays faded, C's tile at its place`,
    Array.isArray(r4.ends) &&
      r4.ends.length === 1 &&
      r4.ends[0] === "none" &&
      r4.layers === 1 &&
      r4.returns === 1 &&
      !!r4.gone &&
      r4.faded.length === 0 &&
      r4.parent === "root" &&
      r4.dChildren.length === 0 &&
      r4Same,
    J(r4),
  );
}

/** Ids of the cards whose elements carry `data-dragging="true"`, with their computed opacity. */
const faded = (page) =>
  page.evaluate(() =>
    window.__motion.all('[data-dragging="true"]').map((el) => ({
      id: el.getAttribute("data-chlorofil-card") ?? el.getAttribute("card-id"),
      opacity: Number(getComputedStyle(el).opacity),
    })),
  );

const parentOf = async (page, id) => {
  const r = await call(page, "workspace.card.get", { cardId: id });
  return r.data?.path?.at(-1)?.id ?? null;
};

async function springCheck(tag, page) {
  const P = await create(page, "root", "Pa");
  const Q = await create(page, P, "Qu");
  const R2 = await create(page, P, "Ro");
  const X = await create(page, Q, "Xi");
  const Y = await create(page, Q, "Ye");
  const Z = await create(page, Q, "Ze");
  await focus(page, Q);
  await sleep(QUIET);
  await reset(page);
  const h0 = await page.evaluate(() => history.length);

  await pick(page, X);
  await hover(crumbOf(page, "Pa"), page);
  const t0 = Date.now();
  await sleep(400);
  const early = await stageOf(page);
  const sprungP = await until(async () => (await stageOf(page)) === P, 2500, 25);
  const tookP = Date.now() - t0;
  const h1 = await page.evaluate(() => history.length);
  await sleep(QUIET);
  await settleAnimations(page);
  const sourceGone = (await tileOf(page, X).count()) === 0;
  await hover(crumbOf(page, "Qu"), page);
  const sprungQ = await until(async () => (await stageOf(page)) === Q, 2500, 25);
  await sleep(QUIET);
  await settleAnimations(page);
  const fadedOnQ = await faded(page);
  await hover(crumbOf(page, "Pa"), page);
  const sprungBack = await until(async () => (await stageOf(page)) === P, 2500, 25);
  await sleep(QUIET);
  await settleAnimations(page);
  const motion = await observe(page, []);
  await hover(tileOf(page, R2), page, 0.5);
  await page.mouse.up();
  await frames(page, 3);
  const landed = await parentOf(page, X);
  const afterDrop = await faded(page);
  R.record(
    `${tag} S1 a real drag resting on ancestor crumb "Pa" zooms there mid-drag (not before 700ms, one history entry, the source tile gone), on the forward-trail crumb "Qu" back (the dragged tile faded there), on "Pa" again, and the drop on tile "Ro"'s centre nests the card there; the spring zooms play no card motion`,
    early === Q &&
      sprungP &&
      tookP >= 700 &&
      h1 === h0 + 1 &&
      sourceGone &&
      sprungQ &&
      fadedOnQ.some((f) => f.id === X && f.opacity < 0.5) &&
      sprungBack &&
      motion.calls.length === 0 &&
      landed === R2 &&
      afterDrop.length === 0,
    J({
      early,
      sprungP,
      tookP,
      h0,
      h1,
      sourceGone,
      sprungQ,
      fadedOnQ,
      sprungBack,
      motion: motion.calls.slice(0, 4),
      landed,
      afterDrop,
    }),
  );

  await focus(page, Q);
  await sleep(QUIET);
  await reset(page);
  await pick(page, Y);
  await hover(crumbOf(page, "Pa"), page);
  const sprung2 = await until(async () => (await stageOf(page)) === P, 2500, 25);
  await sleep(QUIET);
  await hover(page.getByRole("button", { name: "Workspace menu" }).first(), page);
  await page.mouse.up();
  await frames(page, 3);
  const s5Back = await until(async () => (await stageOf(page)) === Q, 2500, 25);
  const stayed = await parentOf(page, Y);
  const landed2 = await until(
    async () => (await tileOf(page, Y).count()) > 0 && (await faded(page)).length === 0,
    RETURN_MS,
    25,
  );
  await focus(page, Q);
  await sleep(QUIET);
  const fadedAfter = await faded(page);
  R.record(
    `${tag} S2 a drag that sprang to "Pa" (its source tile gone) and was released off any drop target ends: nothing moves and the card's tile is not faded once its return has landed`,
    sprung2 && stayed === Q && !!landed2 && fadedAfter.length === 0,
    J({ sprung2, stayed, landed2, fadedAfter }),
  );
  R.record(
    `${tag} S5 that cancel after a spring zoom takes the stage back to the drag's origin "Qu" (decision 194) and nothing stays faded`,
    sprung2 && !!s5Back && fadedAfter.length === 0,
    J({ sprung2, s5Back, fadedAfter }),
  );

  await pick(page, Y);
  await hover(crumbOf(page, "Pa"), page);
  await page.mouse.up();
  await frames(page, 3);
  const quickParent = await parentOf(page, Y);
  await sleep(1000);
  const quickStage = await stageOf(page);
  R.record(
    `${tag} S3 a drop on ancestor crumb "Pa" before 700ms appends the card to "Pa"; no zoom`,
    quickParent === P && quickStage === Q,
    J({ quickParent, quickStage }),
  );

  await pick(page, Z);
  await hover(crumbOf(page, "Qu"), page);
  await sleep(1200);
  const currentStage = await stageOf(page);
  await page.mouse.up();
  await frames(page, 3);
  R.record(
    `${tag} S4 resting 1200ms on the current crumb "Qu" does not zoom`,
    currentStage === Q,
    J({ currentStage }),
  );

  await focus(page, P);
  await focus(page, Q);
  await sleep(QUIET);
  const histBefore = await historyAt(page);
  await pick(page, Z);
  await hover(crumbOf(page, "Pa"), page);
  const sprung6 = await until(async () => (await stageOf(page)) === P, 2500, 25);
  await sleep(QUIET);
  await reset(page);
  await hover(page.getByRole("button", { name: "Workspace menu" }).first(), page);
  await page.mouse.up();
  const backOnQ = await until(async () => (await stageOf(page)) === Q, 2500, 20);
  const snapped = await until(
    () => page.evaluate(() => window.__motion.returns().length > 0),
    2000,
    20,
  );
  await until(async () => (await returnLayers(page)) === 0, 2000, 20);
  await sleep(QUIET);
  const histAfter = await historyAt(page);
  const fadedS6 = await faded(page);
  const box = await tileBox(page, Z);
  const ret = await page.evaluate(() => window.__motion.returns()[0] ?? null);
  const zParent = await parentOf(page, Z);
  await page.evaluate(() => history.back());
  const backTo = await until(async () => (await stageOf(page)) === P, 2500, 25);
  const onto =
    !!ret?.end &&
    !!box &&
    Math.abs(ret.end.left - box.x) <= 2 &&
    Math.abs(ret.end.top - box.y) <= 2;
  R.record(
    `${tag} S6 a drag that sprang to ancestor crumb "Pa" and is released off any target returns to its origin "Qu" through the history (the entry index as before the drag, the spring's entry left only as a forward entry, Back then goes to "Pa" as before), the card unmoved, its tile unfaded, a snap-back copy animating onto it`,
    sprung6 &&
      !!backOnQ &&
      !!snapped &&
      histAfter.index === histBefore.index &&
      histAfter.length <= histBefore.length + 1 &&
      fadedS6.length === 0 &&
      zParent === Q &&
      onto &&
      !!backTo,
    J({ sprung6, backOnQ, snapped, histBefore, histAfter, fadedS6, zParent, ret, box, backTo }),
  );
}

/** `history.length` and the Navigation API's current index. */
const historyAt = (page) =>
  page.evaluate(() => ({
    length: history.length,
    index: window.navigation?.currentEntry?.index ?? null,
  }));

/** A fresh context per block; `body` gets the page and the seed. */
async function block(tag, kind, extra, body) {
  if (ONLY && !ONLY.has(tag)) return;
  let c;
  try {
    c = await openShell(kind, extra);
    const t = await seed(c.page);
    await body(tag, c.page, t);
  } catch (e) {
    R.record(`${tag} setup/flow`, false, `threw: ${String(e?.message ?? e).split("\n")[0]}`);
    if (process.env.DEBUG) console.log(e);
  } finally {
    await c?.context.close().catch(() => {});
  }
}

/** The shells of every block: E2E_SHELL, else `react` and `wc` (test/e2e/hosts.mjs). */
const SHELLS = shellHosts();

for (const { id: kind } of SHELLS) {
  await block(kind, kind, {}, motionCheck);
  await block(`${kind}-reduced`, kind, { reducedMotion: "reduce" }, reducedCheck);
  await block(`${kind}-spring`, kind, {}, springCheck);
  await block(`${kind}-return`, kind, {}, returnCheck);
}

consoleCheck(
  R,
  log.filter((l) => !/Failed to load resource/.test(l.text)),
);
await browser.close();
R.finish();
