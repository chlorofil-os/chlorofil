/**
 * Computed-contrast helpers (WCAG 2.x relative luminance) for ChloroFilOS Playwright checks.
 * auditText(page): every visible text run in the page (one entry per element that directly owns
 * non-whitespace text), its effective colour (alpha and ancestor opacity composited) and its
 * effective background (ancestor backgrounds composited until opaque). Elements under
 * [aria-disabled=true] / :disabled are reported with `disabled: true` (WCAG exempts them); a card
 * number is `number: true`; a run in a tile toolbar hidden at rest (shown on demand, decision 181)
 * is `onDemand: true`, to be measured in its revealed state instead.
 * auditText(page, true): the same for every visible <svg> (non-text, need 3:1).
 * tokenPairs(page, pairs): ratios of hsl(var(--a)) on hsl(var(--b)) in the current theme.
 */

export const auditText = (page, icons = false) =>
  page.evaluate((icons) => {
    const parse = (s) => {
      const m = /rgba?\(([^)]+)\)/.exec(s);
      if (!m) return null;
      const p = m[1]
        .split(/[\s,/]+/)
        .filter(Boolean)
        .map(Number);
      return [p[0], p[1], p[2], p[3] ?? 1];
    };
    const over = (top, under) => {
      const a = top[3] + under[3] * (1 - top[3]);
      if (a === 0) return [0, 0, 0, 0];
      return [0, 1, 2]
        .map((i) => (top[i] * top[3] + under[i] * under[3] * (1 - top[3])) / a)
        .concat(a);
    };
    const lum = ([r, g, b]) => {
      const f = (c) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const ratio = (a, b) => {
      const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
      return (x + 0.05) / (y + 0.05);
    };
    const bgOf = (el) => {
      const layers = [];
      for (let e = el; e; e = e.parentElement) {
        const c = parse(getComputedStyle(e).backgroundColor);
        if (c && c[3] > 0) {
          layers.push(c);
          if (c[3] >= 1) break;
        }
      }
      let acc = [255, 255, 255, 1];
      for (const l of layers.reverse()) acc = over(l, acc);
      return acc;
    };
    const opacityOf = (el) => {
      let o = 1;
      for (let e = el; e; e = e.parentElement) o *= Number(getComputedStyle(e).opacity);
      return o;
    };
    const out = [];
    for (const el of document.querySelectorAll(icons ? "body svg" : "body *")) {
      const own = icons
        ? `[icon in ${el.closest("button, [role=button], [role=treeitem], [role=menuitem], a")?.getAttribute("aria-label") ?? el.parentElement?.tagName.toLowerCase()}]`
        : [...el.childNodes]
            .filter((n) => n.nodeType === 3 && n.textContent.trim())
            .map((n) => n.textContent.trim())
            .join(" ");
      if (!own) continue;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || cs.visibility === "hidden") continue;
      if (el.closest('.sr-only, [aria-hidden="true"] .sr-only')) continue;
      const clip = cs.clip === "rect(0px, 0px, 0px, 0px)" || (r.width <= 1 && r.height <= 1);
      if (clip) continue;
      const bg = bgOf(el);
      const c = parse(cs.color);
      const fg = over([c[0], c[1], c[2], c[3] * opacityOf(el)], bg);
      const px = parseFloat(cs.fontSize);
      const bold = Number(cs.fontWeight) >= 700;
      const large = px >= 24 || (bold && px >= 18.66);
      out.push({
        text: own.slice(0, 40),
        tag: el.tagName.toLowerCase(),
        cls: String(el.getAttribute("class") ?? "").slice(0, 90),
        fg: fg.slice(0, 3).map(Math.round),
        bg: bg.slice(0, 3).map(Math.round),
        ratio: Math.round(ratio(fg, bg) * 100) / 100,
        px,
        need: icons || large ? 3 : 4.5,
        disabled: !!el.closest('[aria-disabled="true"], :disabled'),
        number: el.hasAttribute("data-card-number"),
        onDemand: !!el.closest('article [role="group"]') && opacityOf(el) === 0,
      });
    }
    return out;
  }, icons);

export const tokenPairs = (page, pairs) =>
  page.evaluate((pairs) => {
    const rgb = (expr) => {
      const el = document.createElement("div");
      el.style.color = expr;
      document.body.append(el);
      const m = /rgba?\(([^)]+)\)/.exec(getComputedStyle(el).color);
      el.remove();
      return m[1]
        .split(/[\s,/]+/)
        .filter(Boolean)
        .map(Number);
    };
    const lum = ([r, g, b]) => {
      const f = (c) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    return pairs.map(([fg, bg, need]) => {
      const a = rgb(fg.startsWith("hsl") ? fg : `hsl(var(--${fg}))`);
      const b = rgb(bg.startsWith("hsl") ? bg : `hsl(var(--${bg}))`);
      const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
      return { fg, bg, need, ratio: Math.round(((x + 0.05) / (y + 0.05)) * 100) / 100 };
    });
  }, pairs);
