/**
 * `dev-probe`: a dev-only card type written against the DOM-level view contract
 * with no framework at all, so the contract is exercised as any non-React type would use it:
 * `mount` / `update` / `unmount`, `ctx.signal` for listeners, `ctx.setData`, `ctx.callAction`,
 * `ctx.path` (listed with ids, numbers, types and contexts), `facts` for rollups, key ownership
 * through the container (a box that consumes Escape, spec 05-shell §2.4 rule 2), its own icon view
 * (`views.icon`, `data-probe="icon"`) and a recommended action whose `ctx.addChild` is refused
 * (the probe holds no cards), so the shell's refusal line shows (DS §3.9), and the shell prompts
 * (`ctx.confirm`, `ctx.pick`, also from inside a modal `<dialog>`, `ctx.holdPage`, a
 * `data-chlorofil-tip` button; spec 03-views §1.7, decision 195) with their answers in
 * `data-probe="prompt-result"`. Its tile sizes from 1×2 to 2×2 (`tileSpans`, the bento resize
 * checks). Styled with the theme tokens directly (`hsl(var(--…))`, spec 05-shell §8). An e2e
 * fixture (plan decision 147), registered by the host pages in dev builds only (`types.ts`).
 */
import {
  cardAction,
  type CardTypeDef,
  type CardView,
  type FullContext,
  type IconContext,
  isPlainObject,
  isRefusal,
  MUTATING,
  type PageHold,
  type PathEntry,
  type ThumbnailContext,
  TIP_ATTR,
} from "@/core";

export interface ProbeData {
  readonly count: number;
}

function isProbeData(data: unknown): data is ProbeData {
  return isPlainObject(data) && Number.isInteger(data["count"]);
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  style: string,
  text = "",
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.style.cssText = style;
  node.textContent = text;
  return node;
}

/** One `ctx.path` entry: number, title, type, id and the ancestor's context, if any. */
function pathLine(entry: PathEntry): string {
  const context = entry.context === undefined ? "" : ` ${JSON.stringify(entry.context)}`;
  return `${entry.number || "root"} "${entry.title}" ${entry.type} ${entry.id}${context}`;
}

const BUTTON =
  "padding:6px 12px;border-radius:8px;border:1px solid hsl(var(--border));background:hsl(var(--secondary));color:hsl(var(--secondary-foreground));font:inherit;cursor:pointer";

const probeFull: CardView<FullContext<ProbeData>> = {
  mount(container, ctx) {
    let current = ctx;
    const root = el(
      "div",
      "display:flex;flex-direction:column;gap:12px;padding:16px;border-radius:12px;border:1px solid hsl(var(--border));background:hsl(var(--card));color:hsl(var(--card-foreground));font-size:14px",
    );
    const heading = el("h2", "margin:0;font-size:16px;font-weight:600", "dev-probe (vanilla view)");
    const data = el(
      "pre",
      "margin:0;font-family:ui-monospace,monospace;color:hsl(var(--muted-foreground))",
    );
    const pathLabel = el("p", "margin:0;color:hsl(var(--muted-foreground))", "ctx.path");
    const path = el(
      "ol",
      "margin:0;padding-left:20px;font-family:ui-monospace,monospace;font-size:12px;color:hsl(var(--muted-foreground))",
    );
    path.setAttribute("data-probe", "path");
    const row = el("div", "display:flex;gap:8px;flex-wrap:wrap");
    const increment = el("button", BUTTON, "Increment");
    increment.type = "button";
    const viaAction = el("button", BUTTON, "Increment via action");
    viaAction.type = "button";
    const consume = el(
      "div",
      "padding:12px;border-radius:8px;border:1px dashed hsl(var(--input));color:hsl(var(--muted-foreground))",
      "Consume Escape: while this box has focus, Escape stays here.",
    );
    consume.tabIndex = 0;
    consume.setAttribute("data-probe", "consume-escape");
    row.append(increment, viaAction);
    const prompts = el("div", "display:flex;gap:8px;flex-wrap:wrap;align-items:center");
    const button = (probe: string, text: string) => {
      const made = el("button", BUTTON, text);
      made.type = "button";
      made.setAttribute("data-probe", probe);
      prompts.append(made);
      return made;
    };
    const ask = button("confirm", "Confirm…");
    const choose = button("pick", "Pick…");
    const inDialog = button("pick-dialog", "Pick in a dialog…");
    const dialog = el(
      "dialog",
      "padding:16px;border-radius:12px;border:1px solid hsl(var(--border));background:hsl(var(--card));color:hsl(var(--card-foreground))",
    );
    const dialogPick = el("button", BUTTON, "Pick…");
    dialogPick.type = "button";
    dialogPick.setAttribute("data-probe", "pick-in-dialog");
    dialog.append(dialogPick);
    const holdButton = button("hold", "Hold page");
    const tipped = button("tip", "Tipped");
    tipped.setAttribute(TIP_ATTR, "Probe tooltip text");
    const result = el("output", "font-family:ui-monospace,monospace");
    result.setAttribute("data-probe", "prompt-result");
    prompts.append(result);
    root.append(heading, data, pathLabel, path, row, consume, prompts, dialog);
    container.append(root);

    const render = () => {
      data.textContent = `ctx.data = ${JSON.stringify(current.data)}`;
      path.replaceChildren(
        ...current.path.map((entry) => {
          const item = el("li", "", pathLine(entry));
          item.setAttribute("data-id", entry.id);
          return item;
        }),
      );
      if (current.path.length === 0) path.append(el("li", "", "(none: this is the root)"));
    };
    render();

    const { signal } = ctx;
    increment.addEventListener(
      "click",
      () => current.setData((prev) => ({ count: prev.count + 1 })),
      { signal },
    );
    viaAction.addEventListener("click", () => current.callAction("increment", {}), { signal });
    ask.addEventListener(
      "click",
      () => {
        result.textContent = "confirm: pending";
        void current
          .confirm({
            title: "Reset the probe?",
            message: "The count goes back to 0.",
            confirmLabel: "Reset",
            destructive: true,
          })
          .then((yes) => {
            result.textContent = `confirm: ${yes}`;
          });
      },
      { signal },
    );
    const pickFrom = (anchor: HTMLElement) => {
      result.textContent = "pick: pending";
      void current
        .pick(anchor, {
          label: "Probe size",
          selected: "m",
          items: [
            { value: "s", label: "Small" },
            { value: "m", label: "Medium", description: "The default" },
            { value: "l", label: "Large" },
            { value: "x", label: "Huge", disabled: true },
          ],
        })
        .then((value) => {
          result.textContent = `pick: ${JSON.stringify(value)}`;
        });
    };
    choose.addEventListener("click", () => pickFrom(choose), { signal });
    inDialog.addEventListener("click", () => dialog.showModal(), { signal });
    dialogPick.addEventListener("click", () => pickFrom(dialogPick), { signal });
    let hold: PageHold | null = null;
    holdButton.addEventListener(
      "click",
      () => {
        if (hold) {
          hold.release();
          hold = null;
          holdButton.textContent = "Hold page";
        } else {
          hold = current.holdPage("Probe upload running — keep this tab open");
          holdButton.textContent = "Release page";
        }
      },
      { signal },
    );
    container.addEventListener(
      "keydown",
      (event) => {
        if (event.key === "Escape" && event.target === consume) event.preventDefault();
      },
      { signal },
    );

    return {
      update(next) {
        current = next;
        render();
      },
      unmount() {
        root.remove();
      },
    };
  },
};

const probeThumbnail: CardView<ThumbnailContext> = {
  mount(container, ctx) {
    const text = el("p", "margin:0;font-size:14px;color:hsl(var(--card-foreground))");
    const render = (next: ThumbnailContext) => {
      text.textContent = next.summary.text ?? "";
    };
    render(ctx);
    container.append(text);
    return { update: render, unmount: () => text.remove() };
  },
};

/**
 * The probe's own icon (spec 02-card-types §2.1 `views.icon`, spec 02-card-types §1.1): a flask
 * glyph, the number and the title, from `ctx.meta` alone.
 */
const probeIcon: CardView<IconContext> = {
  mount(container, ctx) {
    const glyph = el(
      "span",
      "display:flex;width:40px;height:40px;align-items:center;justify-content:center;border-radius:8px;border:1px dashed hsl(var(--primary));color:hsl(var(--primary));font-size:20px",
      "⚗",
    );
    glyph.setAttribute("aria-hidden", "true");
    const caption = el(
      "span",
      "display:block;width:100%;text-align:center;font-size:11px;line-height:1.25;color:hsl(var(--foreground));overflow:hidden;text-overflow:ellipsis;white-space:nowrap",
    );
    caption.setAttribute("data-probe", "icon");
    const render = (next: IconContext) => {
      caption.textContent = [next.meta.number, next.meta.title].filter(Boolean).join(" ");
    };
    render(ctx);
    container.append(glyph, caption);
    return {
      update: render,
      unmount: () => {
        glyph.remove();
        caption.remove();
      },
    };
  },
};

/** The `dev-probe` type definition, built on call (`types.ts`, dev builds only). */
export function probeType(): CardTypeDef<ProbeData> {
  return {
    type: "dev-probe",
    label: "Probe",
    icon: { name: "flask-conical" },
    defaultData: () => ({ count: 0 }),
    isValid: isProbeData,
    acceptsChildren: false,
    tileSpans: { min: { cols: 1, rows: 2 }, max: { cols: 2, rows: 2 } },
    summarize: (data) => ({ text: `Count: ${data.count}`, facts: { "probe.count": data.count } }),
    describe: (data) => `Probe count ${data.count}`,
    recommendedActions: () => [
      {
        label: "Add a note inside",
        icon: { name: "sticky-note" },
        onClick: (ctx) => {
          const added = ctx.addChild("note");
          return isRefusal(added) ? added : undefined;
        },
      },
    ],
    actions: {
      increment: cardAction({
        title: "Increment probe",
        description: "Adds by (default 1) to the probe's count and returns the new count.",
        inputSchema: {
          type: "object",
          properties: { by: { type: "integer", minimum: -1000, maximum: 1000 } },
          additionalProperties: false,
        },
        annotations: MUTATING,
        run: (data: ProbeData, { by = 1 }) => {
          const count = data.count + by;
          return { data: { count }, result: { count } };
        },
      }),
    },
    views: { icon: probeIcon, thumbnail: probeThumbnail, full: probeFull },
  };
}
