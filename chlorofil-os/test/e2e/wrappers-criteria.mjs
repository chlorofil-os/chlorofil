/**
 * The native wrappers around the Web Components shell (decision 222, phase F4; decisions 238, 280):
 * each wrapper's demo page (`hostPage("wc-react")`, `wc-vue`, `wc-svelte`, `wc-solid`, `wc-lit`;
 * test/e2e/fixtures/host/wrappers/) mounts `<chlorofil-workspace>` through `<ChlorofilWorkspace>`
 * (React, under `StrictMode`; Vue, Svelte, Solid) or `<chlorofil-lit-workspace>`. Per page, the check ids end in the host name
 * (`W1 wc-vue`): W1 the page boots: one `<chlorofil-workspace>` (for Lit inside the Lit element),
 * its stage `<main data-chlorofil-card="root">` drawn, its `iconResolver` property a function and
 * `commands` there, the page's framework recorded. W2 the attribute inputs reach the element:
 * with `?layout=classic&routing=none&motion=0.5` it carries `layout="classic"`, `routing="none"`
 * and `motion-scale="0.5"`, its frame `data-shell-layout="classic"`, and
 * `--chlorofil-motion-scale: 0.5` on it. W3 the events reach the framework's handlers with their
 * `detail`: `ui.theme.set light` gives a theme change `{ mode: "light" }` (the page then drops
 * `html.dark`) and a tool-called `{ tool: "ui.theme.set" }`. W4 `workspace.nav.focus` on a new card
 * gives a focus change with its id, its path ending in it. W5 the element starts once with its
 * inputs: an init script counts every stage `<main>` added to a shadow root from before the page's
 * scripts run, and one was drawn and is shown (a property set after the first start would restart
 * the shell and draw a second), read before W3/W4 since W4's focus moves the stage to another card
 * (spec 05-shell §1.1). W6 `options.cardStyleSheets` (decision 278, spec 09-architecture §5.4):
 * with `?cardSheet` the element's shadow root and every `<chlorofil-card>`'s adopt the shell sheet,
 * then the page's sheet, the same object in each, and the stage `<main>` reads the custom property
 * it sets. Plus no console errors.
 * Usage: npm run test:e2e -- wrappers-criteria   (env: ONLY="W1 wc-vue,W3 wc-lit,...", DEBUG=1)
 */
import {
  BASE_URL,
  captureConsole,
  consoleCheck,
  createReporter,
  frames,
  J,
  launch,
  registryCall,
  untilWith,
} from "./lib.mjs";
import { hostPage } from "./hosts.mjs";

const R = createReporter("wrappers-criteria");
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const want = (id) => !ONLY || ONLY.has(id);
const until = untilWith({ timeout: 5000 });
const call = registryCall({ registry: 'document.querySelector("chlorofil-workspace").commands' });
const HOSTS = ["wc-react", "wc-vue", "wc-svelte", "wc-solid", "wc-lit"];

const log = [];
const browser = await launch();

/**
 * Counts in `window.__wrapperStages.count` every `<main>` added to a shadow root of the page, from
 * before its scripts run (each shadow root is observed as it is attached).
 */
const COUNT_STAGES = () => {
  const seen = new WeakSet();
  const stages = { count: 0 };
  window.__wrapperStages = stages;
  const note = (node) => {
    if (!(node instanceof Element)) return;
    const mains = node.matches("main") ? [node] : [...node.querySelectorAll("main")];
    for (const main of mains) {
      if (seen.has(main)) continue;
      seen.add(main);
      stages.count += 1;
    }
  };
  const attach = Element.prototype.attachShadow;
  Element.prototype.attachShadow = function (init) {
    const root = attach.call(this, init);
    new MutationObserver((records) => {
      for (const record of records) record.addedNodes.forEach(note);
    }).observe(root, { childList: true, subtree: true });
    return root;
  };
};

/** A fresh context (empty storage) on host `name` with `query`, the stage and commands up. */
async function fresh(name, query = "") {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(() => {
    if (window.name === "__wrappers_cleared__") return;
    localStorage.clear();
    window.name = "__wrappers_cleared__";
  });
  await context.addInitScript(COUNT_STAGES);
  const page = await context.newPage();
  captureConsole(page, log, `[${name}] `);
  if (process.env.DEBUG) page.on("console", (m) => console.log(`[page] ${m.type()} ${m.text()}`));
  await page.goto(new URL(hostPage(name) + query, BASE_URL).href, { waitUntil: "load" });
  await page.locator("main[data-chlorofil-card]").first().waitFor({ timeout: 15000 });
  await page.waitForFunction(
    () => !!document.querySelector("chlorofil-workspace")?.commands,
    null,
    { timeout: 15000 },
  );
  await frames(page, 4);
  return { context, page };
}

/** The events the page's wrapper handed it so far. */
const events = (page) => page.evaluate(() => window.__chlorofilWrapper?.events ?? []);

try {
  for (const name of HOSTS) {
    const id = (n) => `W${n} ${name}`;
    const framework = name.slice("wc-".length);

    if ([1, 3, 4, 5].some((n) => want(id(n)))) {
      const { context, page } = await fresh(name);
      try {
        if (want(id(5))) {
          const kept = await page.evaluate(() => {
            const el = document.querySelector("chlorofil-workspace");
            const mains = Array.from(el.shadowRoot.querySelectorAll("chlorofil-card")).flatMap(
              (c) => Array.from(c.shadowRoot?.querySelectorAll("main[data-chlorofil-card]") ?? []),
            );
            return { mains: mains.length, drawn: window.__wrapperStages.count };
          });
          R.record(
            `${id(5)} the element starts once with its inputs: one stage <main> was drawn since before the page's scripts ran, and one is shown`,
            kept.drawn === 1 && kept.mains === 1,
            J(kept),
          );
        }

        if (want(id(1))) {
          const shown = await page.evaluate(() => {
            const all = document.querySelectorAll("chlorofil-workspace");
            const el = all[0];
            const main = el?.shadowRoot
              ? Array.from(el.shadowRoot.querySelectorAll("chlorofil-card")).flatMap((c) =>
                  Array.from(c.shadowRoot?.querySelectorAll("main[data-chlorofil-card]") ?? []),
                )[0]
              : undefined;
            return {
              elements: all.length,
              inLit: !!el?.parentElement?.closest("chlorofil-lit-workspace"),
              stage: main?.getAttribute("data-chlorofil-card") ?? null,
              icons: typeof el?.iconResolver,
              commands: typeof el?.commands?.callTool,
              framework: window.__chlorofilWrapper?.framework ?? null,
            };
          });
          R.record(
            `${id(1)} the page boots: one <chlorofil-workspace>${framework === "lit" ? " inside <chlorofil-lit-workspace>" : ""}, its stage main[data-chlorofil-card=root], iconResolver a function, commands there, framework "${framework}" recorded`,
            shown.elements === 1 &&
              shown.inLit === (framework === "lit") &&
              shown.stage === "root" &&
              shown.icons === "function" &&
              shown.commands === "function" &&
              shown.framework === framework,
            J(shown),
          );
        }

        if (want(id(3))) {
          const r = await call(page, "ui.theme.set", { mode: "light" });
          const got = await until(async () => {
            const all = await events(page);
            const theme = all.find((e) => e.key === "themeChange" && e.detail?.mode === "light");
            const tool = all.find(
              (e) => e.key === "toolCalled" && e.detail?.tool === "ui.theme.set",
            );
            return theme && tool ? { theme, tool } : null;
          });
          const dark = await page.evaluate(() =>
            document.documentElement.classList.contains("dark"),
          );
          R.record(
            `${id(3)} ui.theme.set light reaches the ${framework} handlers: theme change { mode: "light" } (html.dark dropped) and tool called { tool: "ui.theme.set" }`,
            !r.isError && !!got && !dark,
            J({ r, got, dark }),
          );
        }

        if (want(id(4))) {
          const created = await call(page, "workspace.card.create", {
            parentId: "root",
            title: `Wrapped ${framework}`,
          });
          const cardId = created.data?.id;
          await call(page, "workspace.nav.focus", { cardId });
          const got = await until(async () =>
            (await events(page)).find((e) => e.key === "focusChange" && e.detail?.id === cardId),
          );
          R.record(
            `${id(4)} workspace.nav.focus on a new card reaches the ${framework} handler: focus change with its id, its path ending in it`,
            !!cardId && !!got && got.detail.path?.at(-1) === cardId,
            J({ cardId, got }),
          );
        }
      } finally {
        await context.close();
      }
    }

    if (want(id(2))) {
      const { context, page } = await fresh(name, "?layout=classic&routing=none&motion=0.5");
      try {
        const got = await page.evaluate(() => {
          const el = document.querySelector("chlorofil-workspace");
          return {
            layout: el.getAttribute("layout"),
            routing: el.getAttribute("routing"),
            motion: el.getAttribute("motion-scale"),
            frame: el.shadowRoot
              .querySelector("[data-shell-layout]")
              ?.getAttribute("data-shell-layout"),
            scale: el.style.getPropertyValue("--chlorofil-motion-scale").trim(),
          };
        });
        R.record(
          `${id(2)} the attribute inputs reach the element: layout="classic", routing="none", motion-scale="0.5", its frame data-shell-layout="classic", --chlorofil-motion-scale 0.5 on it`,
          got.layout === "classic" &&
            got.routing === "none" &&
            got.motion === "0.5" &&
            got.frame === "classic" &&
            Number(got.scale) === 0.5,
          J(got),
        );
      } finally {
        await context.close();
      }
    }
  }

  for (const name of HOSTS) {
    const id = `W6 ${name}`;
    if (!want(id)) continue;
    const { context, page } = await fresh(name, "?cardSheet");
    try {
      const got = await page.evaluate(() => {
        const sheet = window.__chlorofilWrapper?.cardSheet;
        const el = document.querySelector("chlorofil-workspace");
        const cards = Array.from(el.shadowRoot.querySelectorAll("chlorofil-card"));
        const adopts = (root) =>
          !!root &&
          root.adoptedStyleSheets.length === 2 &&
          root.adoptedStyleSheets[1] === sheet &&
          root.adoptedStyleSheets[0] === el.shadowRoot.adoptedStyleSheets[0];
        const main = cards
          .map((c) => c.shadowRoot?.querySelector("main[data-chlorofil-card]"))
          .find(Boolean);
        return {
          sheet: !!sheet,
          workspace: adopts(el.shadowRoot),
          cards: cards.length,
          cardsAdopting: cards.filter((c) => adopts(c.shadowRoot)).length,
          probe: main
            ? getComputedStyle(main).getPropertyValue("--wrapper-card-sheet").trim()
            : null,
        };
      });
      R.record(
        `${id} options.cardStyleSheets: the workspace's and every card's shadow root adopt the shell sheet then the page's sheet (same objects), the stage main reads its rule`,
        got.sheet &&
          got.workspace &&
          got.cards > 0 &&
          got.cardsAdopting === got.cards &&
          got.probe === "applied",
        J(got),
      );
    } finally {
      await context.close();
    }
  }

  consoleCheck(R, log);
} finally {
  await browser.close();
  R.finish();
}
