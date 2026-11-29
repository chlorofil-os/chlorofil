# Card type guide

A tutorial: build one card type, a checklist, step by step. It covers the definition, the
summary, an action, vanilla and React views, and registration. The reference for everything a
type can declare is [plugin-api.md](plugin-api.md); the normative text is
[02-card-types](../specs/spec/02-card-types.md) and [03-views](../specs/spec/03-views.md). A
complete vanilla sample lives in the repository at `chlorofil-os/test/e2e/fixtures/host/tally.ts`.

## What a card type is

Every card has a `type`. A card type is a definition (`CardTypeDef<D>`) registered with
`registerCardType` before the shell mounts:

- **Pure parts:** `defaultData`, `isValid`, `summarize`, `describe`, placement rules and
  `actions`. No DOM, no store.
- **Views:** `thumbnail` (the tile inside the parent) and `full` (the card on the stage), written
  against the DOM-level view contract `mount(container, ctx) → { update(ctx), unmount() }`, in any
  framework or none.

A card whose type is not registered renders as "Unknown type" with its data kept.

## 1. Data and validation

```ts
import {
  cardAction,
  MUTATING,
  registerCardType,
  type CardTypeDef,
  type CardView,
  type FullContext,
  type ThumbnailContext,
} from "@chlorofil-os/core";

interface Item {
  readonly id: string;
  readonly text: string;
  readonly done: boolean;
}

interface Checklist {
  readonly items: readonly Item[];
}

const isChecklist = (data: unknown): data is Checklist =>
  typeof data === "object" &&
  data !== null &&
  Array.isArray((data as Checklist).items) &&
  (data as Checklist).items.every(
    (item) =>
      typeof item.id === "string" && typeof item.text === "string" && typeof item.done === "boolean",
  );
```

Data is JSON. `isValid` runs on every create, `setData`, import and sync: a value it rejects is
refused (`invalidData`) or, when it arrives from outside, shown as invalid data.

## 2. Summary and facts

`summarize(data, children, env)` returns what the tile, the tree and rollups show. It must be
pure: the same input gives the same summary.

```ts
const summarize = (data: Checklist) => {
  const done = data.items.filter((item) => item.done).length;
  return {
    text: data.items.length === 0 ? "Empty checklist" : `${done}/${data.items.length} done`,
    facts: { "checklist.total": data.items.length, "checklist.done": done },
  };
};
```

- `text` is the tile's summary line.
- `facts` holds any JSON per key. The built-in `container` sums number facts of its descendants,
  and queries, table columns and board lanes read facts
  ([04-facts-query](../specs/spec/04-facts-query.md)). Prefix keys with the type name.
- `env.now` is the evaluation time. A summary may set `wakeAt` (ISO) to be recomputed at that
  time, for values that depend on the clock.

`describe(data)` returns the plain text that content search and the assistant read.

## 3. An action

State changes go through the command registry. An entry in `actions` becomes the tool
`card.<type>.<name>`: the view calls it, the command palette lists it, and the assistant can call
it, each call validated against `inputSchema`, audited and undoable.

```ts
const toggle = cardAction({
  title: "Toggle item",
  description: "Marks the item done, or not done.",
  inputSchema: {
    type: "object",
    properties: { id: { type: "string" } },
    required: ["id"],
    additionalProperties: false,
  },
  annotations: MUTATING,
  run: (data: Checklist, { id }) => ({
    data: {
      items: data.items.map((item) => (item.id === id ? { ...item, done: !item.done } : item)),
    },
    result: { id },
  }),
});
```

`run` is pure: it takes the card's data and the arguments and returns the new `data` and a
`result`. For edits that need no tool of their own, a full view calls `ctx.setData(next)`.

## 4. Views without a framework

A view touches only its container, attaches listeners with `{ signal: ctx.signal }` and keeps the
latest `ctx` from `update`. The thumbnail context has the `summary` and never the `data`.

```ts
const thumbnail: CardView<ThumbnailContext> = {
  mount(container, ctx) {
    const text = document.createElement("p");
    const render = (next: ThumbnailContext) => {
      text.textContent = next.summary.text ?? "";
    };
    render(ctx);
    container.append(text);
    return { update: render, unmount: () => text.remove() };
  },
};

const full: CardView<FullContext<Checklist>> = {
  mount(container, ctx) {
    let current = ctx;
    const list = document.createElement("ul");
    const render = () => {
      list.replaceChildren(
        ...current.data.items.map((item) => {
          const row = document.createElement("li");
          const box = document.createElement("input");
          box.type = "checkbox";
          box.checked = item.done;
          box.disabled = current.readOnly;
          box.dataset.id = item.id;
          row.append(box, ` ${item.text}`);
          return row;
        }),
      );
    };
    list.addEventListener(
      "change",
      (event) => {
        const id = (event.target as HTMLInputElement).dataset.id;
        if (id) current.callAction("toggle", { id });
      },
      { signal: ctx.signal },
    );
    render();
    container.append(list);
    return {
      update(next) {
        current = next;
        render();
      },
      unmount: () => list.remove(),
    };
  },
};
```

Style with the theme tokens as CSS custom properties (`hsl(var(--card))`,
`hsl(var(--border))`, `var(--radius)`), not with Tailwind classes, so the view looks right in
every shell.

## 5. The definition

```ts
export const checklistType: CardTypeDef<Checklist> = {
  type: "checklist",
  label: "Checklist",
  icon: { name: "list-checks" }, // any lucide name, or { svg: "<svg …>" }
  defaultData: () => ({ items: [] }),
  isValid: isChecklist,
  acceptsChildren: false,
  summarize,
  describe: (data) => data.items.map((item) => item.text).join("\n"),
  actions: { toggle },
  views: { thumbnail, full },
};
```

`registerCardType` checks the definition and throws on a problem.

## 6. Register and mount

```ts
import { mountChlorofil } from "@chlorofil-os/react";
import "@chlorofil-os/react/theme.css";

registerCardType(checklistType);
mountChlorofil(document.getElementById("root")!);
```

The built-in types stay registered beside it (`builtInTypes: false` turns them off). The Add
button now offers "Checklist" wherever the parent accepts it. With the Web Components shell,
register the type the same way before `defineChlorofilElements()`
([getting-started.md](getting-started.md)).

## Views in React

`fromReact(Component)` turns a component taking `{ ctx }` into a `CardView`. Every other part of
the definition stays as above.

```tsx
import { fromReact } from "@chlorofil-os/react";
import type { FullContext, ThumbnailContext } from "@chlorofil-os/core";

function ChecklistTile({ ctx }: { ctx: ThumbnailContext }) {
  return <p>{ctx.summary.text}</p>;
}

function ChecklistFull({ ctx }: { ctx: FullContext<Checklist> }) {
  return (
    <ul>
      {ctx.data.items.map((item) => (
        <li key={item.id}>
          <label>
            <input
              type="checkbox"
              checked={item.done}
              disabled={ctx.readOnly}
              onChange={() => ctx.callAction("toggle", { id: item.id })}
            />{" "}
            {item.text}
          </label>
        </li>
      ))}
    </ul>
  );
}

export const reactChecklistType: CardTypeDef<Checklist> = {
  ...checklistType,
  views: { thumbnail: fromReact(ChecklistTile), full: fromReact(ChecklistFull) },
};
```

The other adapters work the same way: `fromVue`, `fromSvelte`, `fromSolid` and
`fromLit(tagName)` from their packages.

## What `ctx` gives a view

| On | Members |
| --- | --- |
| every size | `id`, `meta`, `theme`, `signal`, `navigate`, `zoomOut`, `notify`, `reportError`, `call` |
| thumbnail | `summary`, `children`, `callAction`, the reads `read` / `query` / `watch` / `resolve`; never `data` |
| full | `data`, `setData`, `callAction`, `addChild`, `mountChildGrid`, `mountLayout`, `readOnly`, `path`, `confirm`, `pick`, the reads |

Every `ctx` function returns a value or a `Refusal` and never throws. The reads return other
cards' `meta` and `summary` inside the card's read scope, never their `data`. The full list, with
the read scope, layouts, placement rules, locks, archives, runtime fields and files, is in
[plugin-api.md](plugin-api.md).

## Next

- Placement: `allowedParents`, `maxChildren`, `maxPerParent`, `singleton`
  ([plugin-api.md](plugin-api.md), "Placement").
- Menu, toolbar and palette entries for the type: `commands`.
- Tile size: `tileSpan`, `tileSpans`, `resizable`.
- Third-party types run in a sandboxed iframe: `iframeCardType(manifest)`
  ([plugin-api.md](plugin-api.md#third-party-type-iframecardtype)).
- Domain types (tasks, projects, clients) belong to the application, not to this repository
  ([app-requirements.md](../specs/app-requirements.md)).
