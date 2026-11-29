# @chlorofil-os/core

ChloroFilOS core: the card tree model, reducer and store, the command registry (MCP-shaped tools),
audit and undo, the card-type registry and view contract, path context, search, export / import,
sync and the assistant turn loop. Framework-free TypeScript, no dependencies. The shells
(`@chlorofil-os/react`, `@chlorofil-os/elements`) and the framework adapters build on it.

## Install

```sh
npm install @chlorofil-os/core
```

## Usage

A card type is written against the plugin API (`@chlorofil-os/core/pluginApi.js`, also re-exported
by `@chlorofil-os/core`) and registered before the shell mounts:

```ts
import {
  registerCardType,
  type CardTypeDef,
  type CardView,
  type FullContext,
  type ThumbnailContext,
} from "@chlorofil-os/core";

interface Counter {
  readonly count: number;
}

const thumbnail: CardView<ThumbnailContext> = {
  mount(container, ctx) {
    const text = document.createElement("p");
    text.textContent = ctx.summary.text ?? "";
    container.append(text);
    return {
      update: (next) => {
        text.textContent = next.summary.text ?? "";
      },
      unmount: () => text.remove(),
    };
  },
};

const full: CardView<FullContext<Counter>> = {
  mount(container, ctx) {
    let current = ctx;
    const button = document.createElement("button");
    const render = () => {
      button.textContent = String(current.data.count);
    };
    button.addEventListener("click", () => current.setData({ count: current.data.count + 1 }), {
      signal: ctx.signal,
    });
    render();
    container.append(button);
    return {
      update(next) {
        current = next;
        render();
      },
      unmount: () => button.remove(),
    };
  },
};

const counterType: CardTypeDef<Counter> = {
  type: "counter",
  label: "Counter",
  icon: { name: "plus" },
  defaultData: () => ({ count: 0 }),
  isValid: (data): data is Counter =>
    typeof data === "object" && data !== null && Number.isInteger((data as Counter).count),
  acceptsChildren: false,
  summarize: (data) => ({ text: `Count ${data.count}` }),
  views: { thumbnail, full },
};

registerCardType(counterType);
```

Public entries: `@chlorofil-os/core` and the deep modules named in this package's `exports`
(`pluginApi.js`, `browser/storage.js`, `browser/history.js`, …). Anything else under `dist/` is
internal.

## Sandbox proxy page

An app that sets the mount option `sandboxOrigin` (iframe app cards on a separate origin, spec
02-card-types §5.3) serves `@chlorofil-os/core/sandbox-proxy.html` unchanged at
`<sandboxOrigin>/sandbox-proxy.html`, a static file from that origin and never the shell's. With
Vite, copy it into the sandbox origin's static root at build time, e.g.
`cp node_modules/@chlorofil-os/core/dist/sandbox-proxy.html <sandbox-root>/`. Without
`sandboxOrigin` apps run in an opaque-origin frame and the page is not needed.

## Docs

[Getting started](https://github.com/chlorofil-os/chlorofil/blob/main/docs/getting-started.md) · [Plugin API](https://github.com/chlorofil-os/chlorofil/blob/main/docs/plugin-api.md) ·
[Spec](https://github.com/chlorofil-os/chlorofil/blob/main/specs/spec/00-overview.md) · [Changelog](https://github.com/chlorofil-os/chlorofil/blob/main/CHANGELOG.md)

0.x: a minor version may break the API. MIT licensed.
