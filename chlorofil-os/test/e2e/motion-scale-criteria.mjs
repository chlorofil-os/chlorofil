/**
 * The motion scale (plan decision 207) and the zoom chrome swap (decision 226), in each shell
 * (`react` at `/`, `wc` at test/e2e/fixtures/host/elements.html).
 *
 * Motion scale (IDs `SCALE M1`–`SCALE M4`; `?motion=<n>` the React `motionScale` mount option,
 * the Web Components `motion-scale` attribute): SCALE M1 at scale 2 an Escape zoom runs as a view
 * transition whose animations last 440ms (220ms `transition-state` doubled), and the CSS tokens
 * compute doubled (`animate-zoom-in` 0.44s, `duration-enter` 0.3s); SCALE M2 at scale 2 without
 * `startViewTransition` the stage body's zoom keyframes last 440ms; SCALE M3 at scale 0 an Escape
 * zoom runs no view transition and no stage keyframes, and the tokens compute 0s; SCALE M4 the
 * property set from page CSS on `<html>` (no option) doubles the zoom's view transition.
 *
 * Zoom chrome swap (ID `SWAP Z1`, decision 226): at the motion scale 10 a zoom in opened from a
 * tile carries the stage title bar as its own layer (`chlorofil-swap-stage-bar`), old card shown
 * at 5% and the new one at 50% (pseudo-element opacities with the animations set to that time),
 * and the transition is neither aborted nor cut short (ready to finished at least 90% of 3200ms, `ZOOM_IN_MS` 320ms times 10, decision 292).
 *
 * Runs on the dev server (BASE_URL). Tool calls go through the page's registry
 * (`window.__chlorofil.registry`, or the element's `commands`). One browser; every block opens a
 * fresh context with its own seed.
 * Usage: npm run test:e2e -- motion-scale-criteria   (env: ONLY=<block>,... where a block is "SCALE M1" … "SCALE M4" or
 * "SWAP Z1";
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
  J,
  sleep,
  untilWith,
  registryCall,
  stageOf,
} from "./lib.mjs";
import { shellHosts } from "./hosts.mjs";

const R = createReporter("motion-scale-criteria");
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;

const log = [];
const browser = await launch();

const SHELLS = shellHosts();

/**
 * In-page helpers (`window.__ms`): either shell's registry, queries through shadow roots, the
 * element the CSS probes go in (inside the mount), a recorder of view transitions and their
 * animations' durations, and a sampler of the stage body's animations.
 */
const HELPERS = () => {
  const registry = () =>
    document.querySelector("chlorofil-workspace")?.commands ?? window.__chlorofil?.registry;
  const all = (selector, root = document) => {
    const out = [...root.querySelectorAll(selector)];
    for (const el of root.querySelectorAll("*")) {
      if (el.shadowRoot) out.push(...all(selector, el.shadowRoot));
    }
    return out;
  };
  const probeHost = () =>
    document
      .querySelector("chlorofil-workspace")
      ?.shadowRoot?.querySelector("[data-chlorofil-workspace]") ?? document.getElementById("root");
  const probe = (className) => {
    const el = document.createElement("div");
    el.className = className;
    probeHost().append(el);
    const s = getComputedStyle(el);
    const out = { animation: s.animationDuration, transition: s.transitionDuration };
    el.remove();
    return out;
  };
  const vt = { calls: 0, durations: [], pseudo: [] };
  const record = (owner) => {
    const animations =
      owner instanceof Element ? owner.getAnimations({ subtree: true }) : document.getAnimations();
    for (const a of animations) {
      const pseudo = a.effect?.pseudoElement;
      if (!pseudo?.startsWith("::view-transition")) continue;
      vt.pseudo.push(pseudo);
      vt.durations.push(a.effect.getTiming().duration);
    }
  };
  const runs = [];
  for (const proto of [Document.prototype, Element.prototype]) {
    const start = proto.startViewTransition;
    if (typeof start !== "function") continue;
    proto.startViewTransition = function (...args) {
      vt.calls += 1;
      const t = start.apply(this, args);
      const run = { owner: this, started: performance.now(), ready: null, finished: null };
      runs.push(run);
      t.ready
        .then(() => {
          run.ready = performance.now();
          setTimeout(() => record(this), 0);
        })
        .catch((e) => {
          run.error = String(e?.message ?? e);
        });
      t.finished.then(
        () => (run.finished = performance.now()),
        (e) => {
          run.finished = performance.now();
          run.error = String(e?.message ?? e);
        },
      );
      return t;
    };
  }
  const swapName = "chlorofil-swap-stage-bar";
  const swapAt = (fraction) => {
    const run = runs[runs.length - 1];
    if (!run) return null;
    const owner = run.owner;
    const host = owner instanceof Document ? owner.documentElement : owner;
    const animations = (
      owner instanceof Element ? owner.getAnimations({ subtree: true }) : document.getAnimations()
    ).filter((a) => a.effect?.pseudoElement?.startsWith("::view-transition"));
    const duration = Math.max(0, ...animations.map((a) => a.effect.getTiming().duration || 0));
    const saved = animations.map((a) => a.currentTime);
    for (const a of animations) a.currentTime = duration * fraction;
    const opacity = (kind) =>
      Number(getComputedStyle(host, `::view-transition-${kind}(${swapName})`).opacity);
    const out = {
      layers: animations.some((a) => a.effect.pseudoElement.includes(swapName)),
      old: opacity("old"),
      new: opacity("new"),
    };
    animations.forEach((a, i) => (a.currentTime = saved[i]));
    return out;
  };
  const lastRun = () => {
    const run = runs[runs.length - 1];
    return run && { ...run, owner: run.owner instanceof Element ? run.owner.tagName : "document" };
  };
  const stage = [];
  const watch = () => {
    vt.calls = 0;
    vt.durations = [];
    vt.pseudo = [];
    stage.length = 0;
    let n = 0;
    const step = () => {
      for (const body of all("[data-stage-body]")) {
        for (const a of body.getAnimations()) {
          const duration = a.effect?.getComputedTiming().duration ?? 0;
          if (a.animationName && duration > 0) stage.push({ name: a.animationName, duration });
        }
      }
      if (++n < 30) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };
  const active = () => {
    let a = document.activeElement;
    while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement;
    return a;
  };
  window.__ms = { registry, all, probe, vt, stage, watch, active, swapAt, lastRun };
};

/** Removes `startViewTransition` (document and element): the keyframe fallback. */
const NO_VIEW_TRANSITIONS = () => {
  delete Document.prototype.startViewTransition;
  delete Element.prototype.startViewTransition;
};

const untilScale = untilWith({ timeout: 5000 });

const scaleCall = registryCall({ registry: "window.__ms.registry()", raw: true });

/** A fresh context on `shell` with empty storage; `query` adds URL parameters, `init` scripts. */
async function openScale(shell, { query = "", init = [] } = {}) {
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  await context.addInitScript(() => {
    if (window.name === "__ms_cleared__") return;
    localStorage.clear();
    window.name = "__ms_cleared__";
  });
  for (const script of init) await context.addInitScript(script);
  await context.addInitScript(HELPERS);
  const page = await context.newPage();
  captureConsole(page, log, `[${shell.id}] `);
  await page.goto(`${BASE_URL}${shell.path}${query ? `?${query}` : ""}`, { waitUntil: "load" });
  await page.waitForFunction(() => !!window.__ms?.registry(), null, { timeout: 15000 });
  await page.locator("main[data-chlorofil-card]").first().waitFor({ timeout: 15000 });
  await frames(page, 2);
  return { context, page };
}

/** A container "Motion" under root with one child "Inner"; returns both ids. */
async function seedScale(page) {
  const create = async (parentId, title) => {
    const r = await scaleCall(page, "workspace.card.create", {
      parentId,
      type: "container",
      title,
    });
    if (r.isError) throw new Error(`create ${title}: ${r.text}`);
    return r.data.id;
  };
  const outer = await create("root", "Motion");
  const inner = await create(outer, "Inner");
  return { outer, inner };
}

/**
 * Focuses `inner`, then presses Escape (a zoom out to `outer` through the zoom transition) and
 * returns what the recorder and the stage sampler saw.
 */
async function escapeZoom(page, { outer, inner }) {
  await scaleCall(page, "workspace.nav.focus", { cardId: inner });
  await untilScale(async () => (await stageOf(page)) === inner);
  await page.mouse.move(700, 885);
  await page.evaluate(() => window.__ms.active()?.blur());
  await sleep(600);
  await page.evaluate(() => window.__ms.watch());
  await page.keyboard.press("Escape");
  const arrived = await untilScale(async () => (await stageOf(page)) === outer, 3000);
  await sleep(900);
  return page.evaluate((ok) => {
    const { vt, stage } = window.__ms;
    return {
      arrived: !!ok,
      calls: vt.calls,
      durations: [...new Set(vt.durations)],
      zoomPseudo: vt.pseudo.some((p) => p.includes("chlorofil-zoom")),
      stage: stage.map((s) => `${s.name}:${s.duration}`).filter((v, i, a) => a.indexOf(v) === i),
    };
  }, arrived);
}

/** The CSS tokens as computed on probes inside the mount. */
const scaleTokens = (page) =>
  page.evaluate(() => ({
    state: window.__ms.probe("motion-safe:animate-zoom-in").animation,
    enter: window.__ms.probe("motion-safe:duration-enter").transition,
  }));

/** Runs `body` on a fresh page of `shell`; a throw is a failed `<id> setup/flow`. */
async function scaleBlock(id, shell, options, body) {
  if (ONLY && !ONLY.has(id)) return;
  let c;
  try {
    c = await openScale(shell, options);
    await body(c.page, await seedScale(c.page));
  } catch (e) {
    R.record(
      `${shell.id} ${id} setup/flow`,
      false,
      `threw: ${String(e?.message ?? e).split("\n")[0]}`,
    );
    if (process.env.DEBUG) console.log(e);
  } finally {
    await c?.context.close().catch(() => {});
  }
}

for (const shell of SHELLS) {
  const tag = shell.id;
  await scaleBlock("SCALE M1", shell, { query: "motion=2" }, async (page, ids) => {
    const z = await escapeZoom(page, ids);
    const t = await scaleTokens(page);
    R.record(
      `${tag} SCALE M1 scale 2: the Escape zoom is a view transition whose animations all last 440ms (220ms doubled); animate-zoom-in computes 0.44s, duration-enter 0.3s`,
      z.arrived &&
        z.calls === 1 &&
        z.zoomPseudo &&
        z.durations.length === 1 &&
        z.durations[0] === 440 &&
        t.state === "0.44s" &&
        t.enter === "0.3s",
      J({ z, t }),
    );
  });

  await scaleBlock(
    "SCALE M2",
    shell,
    { query: "motion=2", init: [NO_VIEW_TRANSITIONS] },
    async (page, ids) => {
      const z = await escapeZoom(page, ids);
      R.record(
        `${tag} SCALE M2 scale 2 without startViewTransition: the stage body plays chlorofil-zoom-out over 440ms`,
        z.arrived && z.calls === 0 && z.stage.includes("chlorofil-zoom-out:440"),
        J(z),
      );
    },
  );

  await scaleBlock("SCALE M3", shell, { query: "motion=0" }, async (page, ids) => {
    const z = await escapeZoom(page, ids);
    const t = await scaleTokens(page);
    R.record(
      `${tag} SCALE M3 scale 0: the Escape zoom runs no view transition and no stage keyframes; animate-zoom-in and duration-enter compute 0s`,
      z.arrived && z.calls === 0 && z.stage.length === 0 && t.state === "0s" && t.enter === "0s",
      J({ z, t }),
    );
  });

  await scaleBlock("SCALE M4", shell, {}, async (page, ids) => {
    await page.evaluate(() => {
      const style = document.createElement("style");
      style.textContent = "html { --chlorofil-motion-scale: 2; }";
      document.head.append(style);
    });
    const z = await escapeZoom(page, ids);
    R.record(
      `${tag} SCALE M4 page CSS on <html> (no option) sets scale 2: the Escape zoom's view-transition animations last 440ms`,
      z.arrived && z.calls === 1 && z.durations.length === 1 && z.durations[0] === 440,
      J(z),
    );
  });
}

/**
 * Opens `inner` from its tile on `outer`'s stage (a zoom in at the motion scale 10, 3200ms) and
 * samples the stage title bar's layer at 5% and 50% of the transition, then waits for its end.
 */
async function zoomInSwap(page, { outer, inner }) {
  await scaleCall(page, "workspace.nav.focus", { cardId: outer });
  await untilScale(async () => (await stageOf(page)) === outer);
  await sleep(600);
  const clicked = await page.evaluate((id) => {
    const open = window.__ms
      .all(`article[data-chlorofil-card="${id}"] button[aria-label="Open"]`)
      .at(0);
    open?.click();
    return !!open;
  }, inner);
  const ready = await untilScale(() =>
    page.evaluate(() => window.__ms.lastRun()?.ready != null || !!window.__ms.lastRun()?.error),
  );
  const early = await page.evaluate(() => window.__ms.swapAt(0.05));
  const mid = await page.evaluate(() => window.__ms.swapAt(0.5));
  await untilScale(() => page.evaluate(() => window.__ms.lastRun()?.finished != null), 5000);
  const run = await page.evaluate(() => window.__ms.lastRun());
  return {
    clicked,
    ready: !!ready,
    early,
    mid,
    error: run?.error ?? null,
    played: run && run.finished != null && run.ready != null ? run.finished - run.ready : null,
    arrived: (await stageOf(page)) === inner,
  };
}

for (const shell of SHELLS) {
  await scaleBlock("SWAP Z1", shell, { query: "motion=10" }, async (page, ids) => {
    const z = await zoomInSwap(page, ids);
    R.record(
      `${shell.id} SWAP Z1 a zoom in (decisions 226, 292): the stage title bar is its own transition layer showing the old card at 5% and the new one at 50% (old image hidden), and the transition plays its full 3200ms`,
      z.clicked &&
        z.ready &&
        z.arrived &&
        !z.error &&
        z.early?.layers === true &&
        z.early.old === 1 &&
        z.early.new === 0 &&
        z.mid?.old === 0 &&
        z.mid.new === 1 &&
        z.played !== null &&
        z.played >= 3200 * 0.9,
      J(z),
    );
  });
}

consoleCheck(
  R,
  log.filter((l) => !/Failed to load resource/.test(l.text)),
);
await browser.close();
R.finish();
