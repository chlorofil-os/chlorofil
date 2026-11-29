/**
 * Phase 13c fixture card types (test/e2e/lifecycle-criteria.mjs), served by the dev server and
 * registered in the page (both shells) through the page's own `@/core`:
 * - `fxlc-project`: `{ closed? }`, an archive bin (`archive: true`) locked with its subtree while
 *   `closed` (`lockSubtree`); actions `close` and `reopen` (`whileLocked`), both exposed to the
 *   project's own frame too; its summary counts its live children (`facts.count`). The full view
 *   mounts the child grid and lists `ctx.bin` (`[data-fxlc-bin]`, Restore / Delete per item).
 * - `fxlc-latch`: `{ shut? }`, locked alone (no `lockSubtree`) while `shut`.
 * - `fxlc-hook`: holds anything; its `onDelete` appends the card's id to `window.__fxlcDeleted`.
 */
import {
  cardAction,
  type CardTypeDef,
  type CardView,
  type FullContext,
  MUTATING,
  type ThumbnailContext,
} from "@/core";

type Bag = Readonly<Record<string, unknown>>;

const isBag = (data: unknown): data is Bag =>
  typeof data === "object" && data !== null && !Array.isArray(data);

const NO_ARGS = { type: "object", properties: {}, additionalProperties: false } as const;
const CALLERS = ["ui", "assistant", "external", "iframe"] as const;

/** A view showing the summary text (`data-fxlc`). */
function textView<C extends ThumbnailContext | FullContext>(): CardView<C> {
  return {
    mount(container, ctx) {
      const p = document.createElement("p");
      p.dataset["fxlc"] = ctx.id;
      p.textContent = ctx.summary.text ?? ctx.meta.title;
      container.append(p);
      return {
        update: (next) => {
          p.textContent = next.summary.text ?? next.meta.title;
        },
        unmount: () => p.remove(),
      };
    },
  };
}

/** The project's full view: its summary, its child grid and its archive (`ctx.bin`). */
const projectFull: CardView<FullContext> = {
  mount(container, ctx) {
    const text = document.createElement("p");
    const grid = document.createElement("div");
    const bin = document.createElement("ul");
    bin.dataset["fxlcBin"] = ctx.id;
    container.append(text, grid, bin);
    const tiles = ctx.mountChildGrid(grid);
    const draw = (next: FullContext) => {
      text.textContent = next.summary.text ?? "";
      bin.replaceChildren(
        ...(next.bin?.items ?? []).map((item) => {
          const li = document.createElement("li");
          li.dataset["fxlcItem"] = item.id;
          li.dataset["purgeAt"] = item.purgeAt;
          li.textContent = item.title;
          const restore = document.createElement("button");
          restore.textContent = "Restore";
          restore.addEventListener("click", () => next.bin?.restore(item.id));
          const remove = document.createElement("button");
          remove.textContent = "Delete";
          remove.addEventListener("click", () => next.bin?.remove(item.id));
          li.append(restore, remove);
          return li;
        }),
      );
    };
    draw(ctx);
    return {
      update: draw,
      unmount: () => {
        tiles.unmount();
        container.replaceChildren();
      },
    };
  },
};

export const projectType: CardTypeDef<Bag> = {
  type: "fxlc-project",
  label: "Project",
  icon: { name: "briefcase" },
  defaultData: () => ({}),
  isValid: isBag,
  acceptsChildren: "any",
  archive: true,
  locked: (data) => data["closed"] === true,
  lockSubtree: true,
  summarize: (data, children) => ({
    text: `${children.length} cards${data["closed"] === true ? " · closed" : ""}`,
    facts: { count: children.length },
  }),
  actions: {
    close: cardAction({
      title: "Close project",
      description: "Closes the project: it and every card inside it become read-only.",
      inputSchema: NO_ARGS,
      annotations: MUTATING,
      exposedTo: CALLERS,
      run: (data: Bag) => ({ data: { ...data, closed: true }, result: null }),
    }),
    reopen: cardAction({
      title: "Reopen project",
      description: "Reopens a closed project.",
      inputSchema: NO_ARGS,
      annotations: MUTATING,
      exposedTo: CALLERS,
      whileLocked: true,
      run: (data: Bag) => ({ data: { ...data, closed: false }, result: null }),
    }),
  },
  views: { thumbnail: textView<ThumbnailContext>(), full: projectFull },
};

export const latchType: CardTypeDef<Bag> = {
  type: "fxlc-latch",
  label: "Latch",
  icon: { name: "lock" },
  defaultData: () => ({}),
  isValid: isBag,
  acceptsChildren: "any",
  locked: (data) => data["shut"] === true,
  summarize: () => ({}),
  views: { thumbnail: textView<ThumbnailContext>(), full: textView<FullContext>() },
};

/** Where the `fxlc-hook` type's `onDelete` records the ids it saw, in order. */
const deleted = window as unknown as { __fxlcDeleted?: string[] };

export const hookType: CardTypeDef<Bag> = {
  type: "fxlc-hook",
  label: "Hook",
  icon: { name: "anchor" },
  defaultData: () => ({}),
  isValid: isBag,
  acceptsChildren: "any",
  summarize: () => ({}),
  onDelete: (_data, info) => {
    (deleted.__fxlcDeleted ??= []).push(info.id);
  },
  views: { thumbnail: textView<ThumbnailContext>(), full: textView<FullContext>() },
};

export const P13C_TYPES: readonly CardTypeDef[] = [
  projectType,
  latchType,
  hookType,
] as readonly CardTypeDef[];
