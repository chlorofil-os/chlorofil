/**
 * Synthetic HTML5 drags: DragEvents with a constructed DataTransfer, so a suite reads the cursor a shell
 * sets: `dropEffect` and `effectAllowed` are redefined, as a script-made DataTransfer ignores writes to
 * them. On any shell; a selector's part after `main` must sit in one shadow root.
 */
import { frames, settleAnimations } from "./lib.mjs";

/**
 * Drags `src` over `dst` (CSS selectors) at `xFrac` of its width and half its height, and leaves the drag
 * pending for `dragEnd`. `srcIcon` / `dstIcon`: the selector names an icon button, whose draggable
 * wrapper is meant. Returns whether the dragover was `prevented` (accepted), its `dropEffect`, the
 * drag's `types` and `effectAllowed` and the source's `draggable`.
 */
export async function dragOver(
  page,
  src,
  dst,
  { xFrac = 0.5, alt = false, srcIcon = false, dstIcon = false } = {},
) {
  await settleAnimations(page);
  const seen = await page.evaluate(
    async ([src, dst, xFrac, alt, srcIcon, dstIcon]) => {
      const pick = (selector, icon) => {
        const el = document.querySelector(selector) ?? window.__e2e.all(selector)[0];
        return icon ? el?.parentElement : el;
      };
      const s = pick(src, srcIcon);
      const d = pick(dst, dstIcon);
      if (!s || !d) return { error: `missing ${!s ? src : dst}` };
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
      const draggable = s.draggable;
      s.dispatchEvent(new DragEvent("dragstart", { ...base, clientX: 0, clientY: 0 }));
      const { effectAllowed } = effects;
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      effects.dropEffect = "none";
      const box = d.getBoundingClientRect();
      const at = {
        ...base,
        clientX: box.left + box.width * xFrac,
        clientY: box.top + box.height / 2,
      };
      const over = new DragEvent("dragover", at);
      d.dispatchEvent(over);
      const prevented = over.defaultPrevented;
      window.__drag = { s, d, at, prevented };
      return {
        prevented,
        dropEffect: effects.dropEffect,
        types: [...dt.types],
        effectAllowed,
        draggable,
      };
    },
    [src, dst, xFrac, alt, srcIcon, dstIcon],
  );
  await frames(page, 2);
  return seen;
}

/** Ends the pending drag: a drop when the dragover was accepted (or `force`), then dragend. */
export async function dragEnd(page, { drop = true, force = false } = {}) {
  await page.evaluate(
    ([drop, force]) => {
      const { s, d, at, prevented } = window.__drag;
      if (drop && (prevented || force)) d.dispatchEvent(new DragEvent("drop", at));
      s.dispatchEvent(new DragEvent("dragend", at));
    },
    [drop, force],
  );
  await frames(page, 3);
}

/** `dragOver` then `dragEnd`; `options` those of both. */
export async function drag(page, src, dst, options = {}) {
  const seen = await dragOver(page, src, dst, options);
  if (!seen.error) await dragEnd(page, options);
  return seen;
}

/** Drops the tab of card `from` at `xFrac` of the tab of card `to`; adds the tool `calls` it made. */
export async function dropTab(page, strip, from, to, xFrac) {
  await page.evaluate(() => {
    window.__dropCalls = [];
    document.addEventListener("chlorofil-tool-called", (e) => window.__dropCalls.push(e.detail));
  });
  const tab = (id) => `${strip} [role="tab"][data-card-id="${id}"]`;
  const seen = await drag(page, tab(from), tab(to), { xFrac });
  return { ...seen, calls: await page.evaluate(() => window.__dropCalls) };
}
