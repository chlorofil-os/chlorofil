/**
 * Phase 13b fixture card types (test/e2e/layouts-selection-criteria.mjs), served by the dev server and
 * registered in the page (both shells) through the page's own `@/core`:
 * - `fxls-item`: `{ status, due?, end?, points }` with facts of the same names, a `badge` of its
 *   points; runtime fields (`fields: true`); actions `setStatus` / `setDue` (`{ value }`, a done
 *   item refuses to go back to `todo`), `mark` (status done) and the batch `bump` (adds `by`,
 *   default 1, to every card's points); entries `mark` in the card menu, toolbar and palette.
 * - `fxls-entry`: a leaf (`leaf: true`) `{ text }`, action `edit`.
 */
import {
  batchAction,
  cardAction,
  type CardTypeDef,
  type CardView,
  type FullContext,
  MUTATING,
  type ThumbnailContext,
} from "@/core";

interface Item {
  readonly status: string;
  readonly due?: string;
  readonly end?: string;
  readonly points: number;
}

interface Entry {
  readonly text: string;
}

const isObject = (data: unknown): data is Record<string, unknown> =>
  typeof data === "object" && data !== null && !Array.isArray(data);

const isItem = (data: unknown): data is Item =>
  isObject(data) &&
  typeof data["status"] === "string" &&
  typeof data["points"] === "number" &&
  (data["due"] === undefined || typeof data["due"] === "string") &&
  (data["end"] === undefined || typeof data["end"] === "string");

const isEntry = (data: unknown): data is Entry =>
  isObject(data) && typeof data["text"] === "string";

/** A view that shows the summary text (`data-fxls`). */
function textView<C extends ThumbnailContext | FullContext>(): CardView<C> {
  return {
    mount(container, ctx) {
      const p = document.createElement("p");
      p.dataset["fxls"] = ctx.id;
      p.textContent = ctx.summary.text ?? "";
      container.append(p);
      return {
        update: (next) => {
          p.textContent = next.summary.text ?? "";
        },
        unmount: () => p.remove(),
      };
    },
  };
}

const VALUE = {
  type: "object",
  properties: { value: { type: "string" } },
  required: ["value"],
  additionalProperties: false,
} as const;

const STATUS = {
  type: "object",
  properties: { value: { type: "string", enum: ["todo", "doing", "done"] } },
  required: ["value"],
  additionalProperties: false,
} as const;

export const itemType: CardTypeDef<Item> = {
  type: "fxls-item",
  label: "Item",
  icon: { name: "folder" },
  defaultData: () => ({ status: "todo", points: 0 }),
  isValid: isItem,
  acceptsChildren: false,
  fields: true,
  summarize: (data) => ({
    text: `${data.status} · ${data.points}`,
    facts: {
      status: data.status,
      points: data.points,
      ...(data.due ? { due: data.due } : {}),
      ...(data.end ? { end: data.end } : {}),
    },
    ...(data.points > 0 ? { badge: { value: data.points, tone: "info" as const } } : {}),
  }),
  actions: {
    setStatus: cardAction({
      title: "Set status",
      description: "Sets the status; a done item does not go back to todo.",
      inputSchema: STATUS,
      annotations: MUTATING,
      run: (data: Item, { value }) => {
        if (data.status === "done" && value === "todo") {
          throw new Error("Done items cannot reopen");
        }
        return { data: { ...data, status: value }, result: value };
      },
    }),
    setDue: cardAction({
      title: "Set due date",
      description: "Sets the due date.",
      inputSchema: VALUE,
      annotations: MUTATING,
      run: (data: Item, { value }) => ({ data: { ...data, due: value }, result: value }),
    }),
    mark: cardAction({
      title: "Mark done",
      description: "Sets the status to done.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      annotations: MUTATING,
      run: (data: Item) =>
        data.status === "done"
          ? { data, result: null }
          : { data: { ...data, status: "done" }, result: null },
    }),
    bump: batchAction({
      title: "Bump points",
      description: "Adds `by` (default 1) to the points of every card.",
      inputSchema: {
        type: "object",
        properties: { by: { type: "integer", minimum: 1 } },
        additionalProperties: false,
      },
      annotations: MUTATING,
      batch: true,
      run: (items: readonly { id: string; data: Item }[], { by = 1 }) => ({
        data: Object.fromEntries(
          items.map((i) => [i.id, { ...i.data, points: i.data.points + by }]),
        ),
        result: items.length,
      }),
    }),
  },
  commands: {
    menu: [{ action: "mark" }],
    toolbar: [{ action: "mark", icon: { name: "check" } }],
    palette: [{ action: "mark" }],
  },
  views: { thumbnail: textView<ThumbnailContext>(), full: textView<FullContext>() },
};

export const entryType: CardTypeDef<Entry> = {
  type: "fxls-entry",
  label: "Entry",
  icon: { name: "file-text" },
  defaultData: () => ({ text: "" }),
  isValid: isEntry,
  acceptsChildren: false,
  leaf: true,
  summarize: (data) => ({ text: data.text }),
  actions: {
    edit: cardAction({
      title: "Edit entry",
      description: "Replaces the entry's text.",
      inputSchema: VALUE,
      annotations: MUTATING,
      run: (data: Entry, { value }) => ({ data: { ...data, text: value }, result: null }),
    }),
  },
  views: { thumbnail: textView<ThumbnailContext>(), full: textView<FullContext>() },
};

export const P13B_TYPES: readonly CardTypeDef[] = [itemType, entryType] as readonly CardTypeDef[];
