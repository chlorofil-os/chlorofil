/**
 * Core performance: consistency checks in the development build seeded with the skewed workspace
 * (`gen:workspace --profile skewed`): every auto-titled link follows the rename; the windowed
 * trash list: set size, scroll, a deep highlight and Shift+Tab, on the shell host page of
 * `suiteShell` (`react` unless E2E_SHELL names one). Timings are `npm run bench:core`'s, not
 * checked here.
 * Usage: npm run test:e2e -- core-performance-criteria   (env: ONLY=B1,B2, E2E_SHELL=<host>)
 */
import { V3_KEY, createReporter, launch, openStage, settleStage, suiteShell } from "./lib.mjs";
import { buildWorkspace } from "../../scripts/bench/workspace-shapes.mjs";

await suiteShell();
const R = createReporter("core-performance-criteria");
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const want = (id) => !ONLY || ONLY.has(id);
if (want("B1") || want("B2")) {
  const shapes = { profile: "skewed", seed: 1, wide: 2000, deep: 300, hot: 500, trashed: 500 };
  const { root, ids } = buildWorkspace(shapes);
  const links = [];
  (function walk(node) {
    if (node.type === "link" && node.data.target?.ref === ids.hotTarget && node.autoTitle) {
      links.push(node.id);
    }
    node.children.forEach(walk);
  })(root);
  const ui = { focusId: "root", expandedRows: ["root"], recent: [], pinned: [], theme: "dark" };
  const browser = await launch();
  const { page } = await openStage(browser, {
    seeds: { [V3_KEY]: JSON.stringify({ tree: root, ui }) },
  });
  await page.waitForFunction(() => window.__chlorofil?.registry, null, { timeout: 15000 });
  if (want("B1")) {
    const title = `Hot target renamed ${Date.now()}`;
    const renamed = await page.evaluate(
      async ({ cardId, title }) => {
        const r = await window.__chlorofil.registry.callTool(
          "workspace.card.rename",
          { cardId, title },
          "ui",
        );
        await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
        return !r.isError;
      },
      { cardId: ids.hotTarget, title },
    );
    await R.check(
      `B1 all ${links.length} auto-titled links to the target take its new title`,
      async () => {
        const titles = await page.evaluate(
          (ids) =>
            ids.map(
              (cardId) =>
                window.__chlorofil.registry.callToolSync("workspace.card.get", { cardId }, "ui")
                  .structuredContent?.meta?.title,
            ),
          links,
        );
        const stale = titles.filter((t) => t !== title).length;
        return {
          ok: renamed && links.length >= 500 && stale === 0,
          detail: `${stale} stale of ${links.length}`,
        };
      },
    );
  }
  if (want("B2")) {
    await page.evaluate(async (cardId) => {
      window.__chlorofil.registry.callToolSync("workspace.nav.focus", { cardId }, "ui");
      while (document.querySelector("main")?.getAttribute("data-chlorofil-card") !== cardId) {
        await new Promise((res) => requestAnimationFrame(res));
      }
    }, ids.trash);
    await settleStage(page);
    const size = await page.evaluate(
      (parentId) =>
        window.__chlorofil.registry.callToolSync("workspace.card.list", { parentId }, "ui")
          .structuredContent.cards.length,
      ids.trash,
    );
    /**
     * Scrolls the stage to `fraction` of its range; the rendered rows' positions after 4 frames.
     */
    const scrolledTo = (fraction) =>
      page.evaluate(async (fraction) => {
        const ul = document.querySelector("main [data-trash-item]").parentElement;
        let p = ul.parentElement;
        while (p && !/(auto|scroll)/.test(getComputedStyle(p).overflowY)) p = p.parentElement;
        p.scrollTop = (p.scrollHeight - p.clientHeight) * fraction;
        for (let i = 0; i < 4; i++) await new Promise((r) => requestAnimationFrame(r));
        const box = p.getBoundingClientRect();
        const center = document
          .elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
          ?.closest("[data-trash-item]");
        return {
          positions: [...document.querySelectorAll("main [data-trash-item]")].map((el) =>
            Number(el.getAttribute("aria-posinset")),
          ),
          center: Number(center?.getAttribute("aria-posinset")),
        };
      }, fraction);
    /** Whether `list` is consecutive. */
    const consecutive = (list) => list.every((p, i) => i === 0 || p === list[i - 1] + 1);
    await R.check(
      `B2 the trash view is a window of its items: every row says set size = the store's trash item count, the oldest is rendered, far fewer rows are in the DOM`,
      async () => {
        const rows = await page.$$eval("main [data-trash-item]", (els) =>
          els.map((el) => [
            Number(el.getAttribute("aria-posinset")),
            el.getAttribute("aria-setsize"),
          ]),
        );
        const sizes = new Set(rows.map(([, s]) => s));
        const ok =
          size === 503 &&
          rows.length > 0 &&
          rows.length < 100 &&
          sizes.size === 1 &&
          sizes.has(String(size)) &&
          rows.some(([p]) => p === size);
        return {
          ok,
          detail: `store ${size} items; ${rows.length} rows rendered, set sizes ${[...sizes].join(",")}`,
        };
      },
    );
    await R.check(
      "B2 scrolled to the middle, the window follows: the first and last rows stay, between them a run of rows around the one at the viewport's centre",
      async () => {
        const { positions, center } = await scrolledTo(0.5);
        const mid = positions.slice(1, -1);
        return {
          ok:
            positions[0] === 1 &&
            positions.at(-1) === size &&
            mid.length > 5 &&
            consecutive(mid) &&
            mid[0] > 150 &&
            mid.at(-1) < size - 150 &&
            center > mid[0] &&
            center < mid.at(-1),
          detail: `positions 1, ${mid[0]}…${mid.at(-1)}, ${positions.at(-1)}; centre row ${center}`,
        };
      },
    );
    await R.check(
      "B2 scrolled to the end, the window follows: the rows rendered are a run ending at the oldest item, positions in order",
      async () => {
        const { positions } = await scrolledTo(1);
        const tail = positions.slice(1);
        return {
          ok: positions[0] === 1 && tail.length > 5 && tail.at(-1) === size && consecutive(tail),
          detail: `positions ${positions[0]}, ${tail[0]}…${tail.at(-1)} (${positions.length} rows)`,
        };
      },
    );
    await R.check(
      "B2 keyboard: with no highlight, Tab from the first row's Restore walks rows 1–41 in order (Restore, Delete each), the window following focus",
      async () => {
        await scrolledTo(0);
        await page.locator('main [data-trash-item] button:has-text("Restore")').first().focus();
        const seen = [];
        for (let i = 0; i < 81; i++) {
          const at = await page.evaluate(() => {
            const el = document.activeElement;
            return {
              position: Number(el?.closest("[data-trash-item]")?.getAttribute("aria-posinset")),
              text: el?.textContent,
            };
          });
          if (at.text === "Restore") seen.push(at.position);
          if (i < 80) await page.keyboard.press("Tab");
        }
        return {
          ok: seen.length === 41 && seen[0] === 1 && consecutive(seen),
          detail: `Restore reached on rows ${seen[0]}…${seen.at(-1)} (${seen.length}, ${consecutive(seen) ? "in order" : `out of order: ${seen.join(",")}`})`,
        };
      },
    );
    const find = (node) => (node.id === ids.trash ? node : node.children.map(find).find(Boolean));
    const items = find(root).children;
    const newer = (item) => items.filter((o) => o.binned.at > item.binned.at).length;
    const pick = items.reduce((best, item) =>
      Math.abs(newer(item) - 250) < Math.abs(newer(best) - 250) ? item : best,
    );
    const deep = pick.id;
    await R.check(
      "B2 focusing an item deep in the list highlights it, focuses its row and Shift+Tab reaches the previous row's Delete (`binDelete`)",
      async () => {
        await page.evaluate((cardId) => {
          window.__chlorofil.registry.callToolSync("workspace.nav.focus", { cardId: "root" }, "ui");
        }, deep);
        await settleStage(page);
        await page.evaluate((cardId) => {
          window.__chlorofil.registry.callToolSync("workspace.nav.focus", { cardId }, "ui");
        }, deep);
        await page.waitForFunction(
          (id) => document.activeElement?.getAttribute("data-trash-item") === id,
          deep,
          { timeout: 5000 },
        );
        const row = page.locator(`main [data-trash-item="${deep}"]`);
        const position = Number(await row.getAttribute("aria-posinset"));
        const highlighted = (await row.getAttribute("class")).includes("bg-muted");
        await page.evaluate(
          () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
        );
        await page.keyboard.press("Shift+Tab");
        const prev = await page.evaluate(() => {
          const el = document.activeElement;
          return {
            position: Number(el?.closest("[data-trash-item]")?.getAttribute("aria-posinset")),
            text: el?.textContent,
          };
        });
        return {
          ok:
            highlighted &&
            position > newer(pick) &&
            position > 100 &&
            prev.position === position - 1 &&
            prev.text === "Delete",
          detail: `row ${position}${highlighted ? " highlighted" : ""}; Shift+Tab → row ${prev.position} "${prev.text}"`,
        };
      },
    );
  }
  await browser.close();
}

R.finish();
