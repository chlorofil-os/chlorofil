/**
 * Phase 5c fixture card types (plan phase 5c, exit criteria): `board`
 * (accepts `column`, at most 3 children), `column` (accepts `task` and `note`, lives only on a
 * board, with its own `cannotLiveIn` text), `task` (no children, lives only in a column), `cover`
 * (at most one per parent) and `prefs` (one per workspace outside the trash). Plain data and
 * DOM views with no run-time imports: test/e2e/placement-rules-criteria.mjs bundles this file with
 * esbuild (global `__placement`) and registers the types with the page's own `registerCardType`.
 */
import type {
  CardTypeDef,
  CardView,
  FullContext,
  ThumbnailContext,
} from "../../../../src/core/pluginApi";

type Empty = Readonly<Record<string, never>>;

const isEmpty = (data: unknown): data is Empty =>
  typeof data === "object" && data !== null && !Array.isArray(data);

/** A thumbnail with the summary text and, for a type with children, the child icons. */
function thumbnail(icons: boolean): CardView<ThumbnailContext> {
  return {
    mount(container, ctx) {
      const text = document.createElement("p");
      const grid = document.createElement("div");
      text.textContent = ctx.summary.text ?? "";
      container.append(text, grid);
      const mounted = icons ? ctx.mountChildIcons(grid) : null;
      return {
        update: (next) => {
          text.textContent = next.summary.text ?? "";
        },
        unmount: () => {
          mounted?.unmount();
          text.remove();
          grid.remove();
        },
      };
    },
  };
}

/** A full view: the shell's grid of child thumbnails for a type with children, else a line. */
function full(grid: boolean): CardView<FullContext<Empty>> {
  return {
    mount(container, ctx) {
      const box = document.createElement("div");
      container.append(box);
      const mounted = grid ? ctx.mountChildGrid(box) : null;
      if (!grid) box.textContent = ctx.meta.title;
      return {
        update: () => undefined,
        unmount: () => {
          mounted?.unmount();
          box.remove();
        },
      };
    },
  };
}

/** A fixture type named `type` with `fields` over the shared defaults. */
function fixture(
  type: string,
  label: string,
  fields: Partial<CardTypeDef<Empty>>,
): CardTypeDef<Empty> {
  const holds = fields.acceptsChildren !== undefined && fields.acceptsChildren !== false;
  return {
    type,
    label,
    icon: { name: "folder" },
    defaultData: () => ({}),
    isValid: isEmpty,
    acceptsChildren: false,
    summarize: (_data, children) => ({ text: `${children.length} cards` }),
    views: { thumbnail: thumbnail(holds), full: full(holds) },
    ...fields,
  };
}

export const PHASE5C_TYPES: readonly CardTypeDef<Empty>[] = [
  fixture("board", "Board", {
    acceptsChildren: ["column"],
    defaultChildType: "column",
    maxChildren: 3,
  }),
  fixture("column", "Column", {
    acceptsChildren: ["task", "note"],
    defaultChildType: "task",
    allowedParents: ["board"],
    messages: { cannotLiveIn: (parent) => `A column lives on a board, not in a ${parent.label}` },
  }),
  fixture("task", "Task", { allowedParents: ["column"] }),
  fixture("cover", "Cover", { maxPerParent: 1 }),
  fixture("prefs", "Prefs", { singleton: true }),
];

/** Registers the fixture types with `register` (the page's `registerCardType`). */
export function registerPlacementTypes(register: (def: CardTypeDef<Empty>) => () => void): void {
  for (const def of PHASE5C_TYPES) register(def);
}
