/**
 * S4 breadcrumb overflow: 7-deep chain of ~40-char titles below root, deepest card focused via
 * #/c/<uuid>, both shell layouts × 3 viewports. Checks the "Card path" nav against the stage
 * card's type icon, H1, toolbar buttons and the Workspace menu button; controls inside the
 * viewport; no horizontal page scroll; "…" collapse present; crumbs truncate on one line.
 * Screenshots: out/breadcrumb-<layout>-<w>.png. Usage: npm run test:e2e -- breadcrumb-overflow
 * Separators are "Cards in <title>" menu buttons and the "…" is "Show hidden path";
 * crumbs are counted by their own role/name (not every button in a <li>); "one row" compares the
 * vertical centres of the items (separator buttons are taller than the text crumbs). Seed has
 * pinned: [].
 */
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import {
  OUT,
  V3_KEY,
  createReporter,
  consoleCheck,
  frames,
  launch,
  openStage,
  waitStage,
} from "./lib.mjs";

const R = createReporter("breadcrumb-overflow");
const DEPTH = 7;
const ids = Array.from({ length: DEPTH }, () => randomUUID());
let leaf = null;
for (let i = DEPTH - 1; i >= 0; i--) {
  leaf = {
    id: ids[i],
    title: `Quarterly planning workstream for region ${i + 1}`,
    type: "container",
    data: {},
    autoTitle: false,
    capabilities: {},
    children: leaf ? [leaf] : [],
  };
}
const deepest = ids[DEPTH - 1];
const tree = {
  id: "root",
  title: "ChloroFilOS Workspace",
  type: "container",
  data: {},
  autoTitle: false,
  capabilities: {},
  children: [leaf],
};
const seedFor = (shellLayout) =>
  JSON.stringify({
    tree,
    ui: {
      focusId: deepest,
      expandedRows: ["root", ...ids.slice(0, -1)],
      recent: [],
      pinned: [],
      theme: "dark",
      shellLayout,
    },
  });

const VIEWPORTS = [
  { width: 1280, height: 800 },
  { width: 1024, height: 768 },
  { width: 768, height: 1024 },
];
const LAYOUTS = ["cards", "classic"];

/** Everything measured in one pass inside the page. */
const measure = (page) =>
  page.evaluate(() => {
    const box = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return {
        x: +r.left.toFixed(1),
        y: +r.top.toFixed(1),
        r: +r.right.toFixed(1),
        b: +r.bottom.toFixed(1),
        w: +r.width.toFixed(1),
        h: +r.height.toFixed(1),
      };
    };
    const header = document.querySelector("main > header");
    /**
     * CardLeading: the header's direct-child div whose first child is the type-icon svg.
     */
    const leading = [...(header?.children ?? [])].find(
      (c) => c.tagName === "DIV" && c.firstElementChild?.tagName.toLowerCase() === "svg",
    );
    const navs = [...document.querySelectorAll('nav[aria-label="Card path"]')];
    const nav = navs[0];
    const crumbs = nav
      ? [
          ...nav.querySelectorAll(
            'li > button:not([aria-label^="Cards in "]):not([aria-label="Show hidden path"]), li > span[aria-current]',
          ),
        ]
      : [];
    const lis = nav ? [...nav.querySelectorAll("ol > li")] : [];
    const centre = (el) => {
      const r = el.getBoundingClientRect();
      return Math.round(r.top + r.height / 2);
    };
    const tops = [...new Set(lis.flatMap((li) => [...li.children].map(centre)))];
    const se = document.scrollingElement;
    return {
      layout: document
        .querySelector("[data-chlorofil-workspace]")
        ?.getAttribute("data-shell-layout"),
      navCount: navs.length,
      navInHeader: !!(nav && header?.contains(nav)),
      nav: box(nav),
      icon: box(leading?.firstElementChild),
      badge: box(leading?.children[1]),
      h1: box(document.querySelector("main h1")),
      toolbar: [
        ...(header?.querySelectorAll('[role=group][aria-label="Card toolbar"] button') ?? []),
      ].map((b) => ({ name: b.getAttribute("aria-label") ?? b.textContent.trim(), ...box(b) })),
      menu: box(document.querySelector('button[aria-label="Workspace menu"]')),
      vw: innerWidth,
      vh: innerHeight,
      scrollWidth: se.scrollWidth,
      ellipsis: !!nav?.querySelector('button[aria-label="Show hidden path"]'),
      ellipsisText:
        nav?.querySelector('button[aria-label="Show hidden path"]')?.textContent.trim() ?? null,
      liTops: tops,
      crumbs: crumbs.map((el) => {
        const cs = getComputedStyle(el);
        return {
          text: el.textContent,
          tag: el.tagName.toLowerCase(),
          w: el.clientWidth,
          sw: el.scrollWidth,
          h: el.getBoundingClientRect().height,
          lh: cs.lineHeight,
          to: cs.textOverflow,
          ws: cs.whiteSpace,
          ov: cs.overflowX,
        };
      }),
    };
  });

const overlaps = (a, b) => a && b && a.x < b.r && b.x < a.r && a.y < b.b && b.y < a.b;
const inside = (b, vw, vh) => b && b.x >= 0 && b.y >= 0 && b.r <= vw && b.b <= vh;

const log = [];
const browser = await launch();
for (const layout of LAYOUTS) {
  for (const viewport of VIEWPORTS) {
    const tag = `${layout}@${viewport.width}x${viewport.height}`;
    let c;
    try {
      c = await openStage(browser, {
        seeds: { [V3_KEY]: seedFor(layout) },
        consoleLog: log,
        hash: `#/c/${deepest}`,
        viewport,
      });
      const { page } = c;
      const shown = await waitStage(page, deepest);
      await frames(page, 3);
      const m = await measure(page);
      await page.screenshot({ path: join(OUT, `breadcrumb-${layout}-${viewport.width}.png`) });

      R.record(
        `${tag} setup: layout=${layout}, stage = deepest card, one nav, nav in ${layout === "cards" ? "stage header" : "top bar"}`,
        m.layout === layout &&
          shown === deepest &&
          m.navCount === 1 &&
          m.navInHeader === (layout === "cards"),
        `layout=${m.layout} stageDeepest=${shown === deepest} navs=${m.navCount} navInHeader=${m.navInHeader}`,
      );

      const hits = [];
      if (overlaps(m.nav, m.icon)) hits.push(`icon ${JSON.stringify(m.icon)}`);
      if (overlaps(m.nav, m.h1)) hits.push(`h1 ${JSON.stringify(m.h1)}`);
      for (const t of m.toolbar) if (overlaps(m.nav, t)) hits.push(`toolbar ${JSON.stringify(t)}`);
      if (overlaps(m.nav, m.menu)) hits.push(`menu ${JSON.stringify(m.menu)}`);
      R.record(
        `${tag} nav does not intersect type icon / H1 / toolbar buttons / Workspace menu`,
        hits.length === 0 && !!m.nav && !!m.icon && !!m.h1 && m.toolbar.length > 0 && !!m.menu,
        hits.length || !m.nav || !m.icon || !m.h1 || !m.menu || !m.toolbar.length
          ? `nav=${JSON.stringify(m.nav)} hits=[${hits.join("; ")}] found icon=${!!m.icon} h1=${!!m.h1} toolbar=${m.toolbar.length} menu=${!!m.menu}`
          : `nav=${JSON.stringify(m.nav)}`,
      );

      const out = [
        ...m.toolbar
          .filter((t) => !inside(t, m.vw, m.vh))
          .map((t) => `${t.name} ${JSON.stringify(t)}`),
        ...(inside(m.menu, m.vw, m.vh) ? [] : [`menu ${JSON.stringify(m.menu)}`]),
      ];
      R.record(
        `${tag} toolbar buttons + Workspace menu fully inside viewport`,
        out.length === 0,
        out.length
          ? `viewport ${m.vw}x${m.vh}; outside: ${out.join("; ")}`
          : `${m.toolbar.length} toolbar buttons`,
      );

      R.record(
        `${tag} no horizontal page scroll (scrollWidth ≤ innerWidth)`,
        m.scrollWidth <= m.vw,
        `scrollWidth=${m.scrollWidth} innerWidth=${m.vw}`,
      );

      R.record(
        `${tag} collapsed: "…" item present (8 path items > 5), 4 crumbs shown`,
        m.ellipsis && m.ellipsisText === "…" && m.crumbs.length === 4,
        `ellipsis=${m.ellipsis} text=${JSON.stringify(m.ellipsisText)} crumbs=${JSON.stringify(m.crumbs.map((c) => c.text))}`,
      );

      const bad = m.crumbs.filter(
        (c) =>
          c.to !== "ellipsis" ||
          c.ws !== "nowrap" ||
          c.ov !== "hidden" ||
          c.h > parseFloat(c.lh) + 1,
      );
      const truncated = m.crumbs.filter((c) => c.sw > c.w).length;
      R.record(
        `${tag} crumbs truncate (text-overflow: ellipsis, nowrap, single line, all items' vertical centres within 1px)`,
        bad.length === 0 && truncated >= 1 && Math.max(...m.liTops) - Math.min(...m.liTops) <= 1,
        `itemCentres=${JSON.stringify(m.liTops)} truncated=${truncated}/${m.crumbs.length}` +
          (bad.length ? ` bad=${JSON.stringify(bad)}` : "") +
          ` widths=${m.crumbs.map((c) => `${c.w}/${c.sw}`).join(",")}`,
      );
    } catch (e) {
      R.record(`${tag} flow`, false, `threw: ${String(e?.message ?? e).split("\n")[0]}`);
    } finally {
      await c?.context.close().catch(() => {});
    }
  }
}
await browser.close();
consoleCheck(R, log);
R.finish();
