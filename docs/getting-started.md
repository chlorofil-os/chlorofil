# Getting started with the packages

ChloroFilOS ships as seven packages:

- `@chlorofil-os/core`: framework-free core and plugin API
- `@chlorofil-os/react`: the React shell `mountChlorofil`, binding, `fromReact`, Tailwind preset
- `@chlorofil-os/elements`: the Web Components shell
- `vue`, `svelte`, `solid`, `lit`: each a native shell, binding, adapter, Tailwind preset and icons

Every package imports core and its framework by bare name, so a host resolves one copy of each.

0.x: a minor version may break the API ([CHANGELOG.md](../CHANGELOG.md)).

## Install

The packages are on [npm](https://www.npmjs.com/org/chlorofil-os), scope `@chlorofil-os`.

React shell:

```sh
npm install @chlorofil-os/core @chlorofil-os/react react react-dom tailwindcss
```

Web Components shell:

```sh
npm install @chlorofil-os/core @chlorofil-os/elements
```

A native shell (Vue, Svelte, Solid or Lit; [below](#mount-a-native-shell)):

```sh
npm install @chlorofil-os/core @chlorofil-os/vue vue
npm install -D tailwindcss@3 postcss autoprefixer
```

Node 24.18+ for the tooling (`engines`); the output targets ES2022 browsers.

## Mount the React shell

`mountChlorofil(element, options?)` boots a workspace, renders the shell into `element` and
returns a `ChlorofilMount` handle: `unmount()`, `focusCard(id)`, `hold(reason)` (a page hold), and
`store` and `commands` (the booted store and command registry, `undefined` until the boot resolves;
the same names as `<chlorofil-workspace>`'s). Defaults: the built-in card types, `localStorage`
under the `chlorofil:*` keys, the `cards` layout.

```ts
import {
  createFixedWorkspaceDirectory,
  createLocalAuditStorage,
  createLocalStorageAdapter,
  mountChlorofil,
} from "@chlorofil-os/react";
import "@chlorofil-os/react/theme.css";
import "./index.css";

const root = document.getElementById("root");
if (!root) throw new Error("no #root");

const mount = mountChlorofil(root, {
  directory: createFixedWorkspaceDirectory({
    workspace: createLocalStorageAdapter("my-app:workspace"),
    audit: createLocalAuditStorage("my-app:audit"),
  }),
  layout: { default: "classic", userCanChange: true },
  chrome: { numbers: false, cardIds: false },
  onError: (error, info) => console.error(info.phase, info.cardId, error),
});
```

Options (`MountOptions`, [09-architecture §5.1](../specs/spec/09-architecture.md)):

| Option | What |
| --- | --- |
| `directory` | the workspace directory (decision 250); default the local one on the `chlorofil:*` keys, or the backend's with `backend`. `createFixedWorkspaceDirectory({ workspace, audit })` is one workspace on the app's own storage. A directory whose `manages()` answers false is read-only: no New workspace, Manage workspaces only opens (and is left out with one tenant and no Members tab, decision 330), and create, rename, delete and import as a new workspace are refused (decision 324) |
| `backend` | `{ baseUrl, workspaceId, credentials?, getToken?, pollSeconds? }`: store the workspaces on a backend implementing [the contract](../contract/) (L0–L5); `directory` wins |
| `maxLoaded` | how many workspaces stay loaded (default 5) |
| `seed` | `(registry) => void \| Promise<void>`: builds a fresh workspace through registry calls |
| `rootType` | the root card's type in a fresh workspace (default `container`; must be registered) |
| `rootTypes` | the root types a workspace may have (default `[rootType]`; decision 298); a directory entry's `rootType` picks one |
| `builtInTypes` | `false`: register none of the built-in types, only the app's (and any of `containerType`, `noteType`, `linkType`, `trashType`, `templatesType`, `queryType`, `fileType`, `assistantType`, `appType`, `activityType`, and `dockType`, which docking needs (decision 285), from `@chlorofil-os/react`). Without `dockType` the card menu has no Dock items and `ui.card.dock` is refused; menu items for system types left unregistered (Templates, Activity, Keyboard shortcuts, Tool approvals, Debug) are left out (decision 323) |
| `flags` | feature flags, each off unless set: `external.webmcp` (WebMCP), `iframe.appTools` (tools an app declares), `assistant.a2ui` (the declarative `a2ui` card), `assistant.htmlApps` (inline-HTML apps from the assistant); dev builds also take `?flags=a,b` |
| `webmcpTools` | `{ fromOrigins, source? }`: offer the WebMCP tools those origins expose to this page as `workspace.webmcp.list` / `.call`, each origin used only after the user consents (decision 308) |
| `layout` | `{ default: "cards" \| "classic", userCanChange }` |
| `motionScale` | every motion's duration times this (default 1; 1.5 slower, 0.5 faster, 0 none); sets `--chlorofil-motion-scale` on the container, which page CSS on any ancestor can set instead (DS [§1.7](../specs/design-system.md)). The card that morphs on a zoom is `card`-coloured with no edge; page CSS sets `--chlorofil-zoom-surface` (a fill) and `--chlorofil-zoom-edge` (a `box-shadow`) to tint it, e.g. `color-mix(in srgb, hsl(var(--card)), hsl(var(--primary)) 14%)` and `0 0 0 1px hsl(var(--primary) / 0.45)` |
| `chrome`, `strings` | which chrome shows (`numbers`, `cardIds`, `cardIdLine`, `crumbTrail`, `recent` (the navigation panel's Recent section), `openGlyph`, `dragOpacity`, `dragSourceOpacity`; spec [05-shell §4.1](../specs/spec/05-shell.md)), and the shell's wording |
| `transfer` | `{ import?, export? }`, both default true: `false` leaves Import, or Export and Export as Markdown, out of the workspace menu, the top bar and the palette, and refuses the tools for every caller (decision 325) |
| `sandboxOrigin` | the origin iframe app cards are served from ([02-card-types §5.3](../specs/spec/02-card-types.md)); it serves `@chlorofil-os/core/sandbox-proxy.html` at `/sandbox-proxy.html` |
| `tiles` | tile grid geometry, spans, packing and resize affordances ([Configure tile grids](#configure-tile-grids)) |
| `assistant` | `false`, `{ provider }` (a `ModelProvider`) or `{ endpoint }` |
| `onError` | told of every view failure and a failed boot |

Once booted, `mount.commands?.callTool("workspace.card.create", { parentId: "root", type:
NOTE_TYPE }, "ui")` calls a tool as the shell does (`NOTE_TYPE` from `@chlorofil-os/react`),
`mount.commands?.listTools("ui")` lists them, and `mount.unmount()` removes the shell.

App card types register before the mount ([Write a card type](#write-a-card-type)).

### Styles

The React shell ships no compiled CSS: the host's Tailwind 3 build generates it. Add the preset
and spread its `content` (Tailwind replaces a preset's `content` when the host sets its own):

```js
// tailwind.config.js
import chlorofilPreset, { chlorofilContent } from "@chlorofil-os/react/tailwind-preset";

export default {
  presets: [chlorofilPreset],
  content: ["./index.html", "./src/**/*.{ts,tsx}", ...chlorofilContent],
};
```

```css
/* index.css */
@tailwind base;
@tailwind components;
@tailwind utilities;
```

`@chlorofil-os/react/theme.css` holds only the default `:root` / `.dark` token blocks (shadcn/ui
token names plus `--chlorofil-*`). A host with its own shadcn/ui tokens skips it; override any
token on `:root` / `.dark` to theme. `@tailwindcss/forms` is used when installed (optional).

## Mount a native shell

`@chlorofil-os/vue`, `svelte`, `solid` and `lit` each hold the whole shell written in that
framework. Each mount takes `(element, options?)` with the React mount's options plus
`iconResolver`, returns the same `ChlorofilMount` handle, and renders light DOM with the React
shell's Tailwind classes. A host needs neither `@chlorofil-os/react` nor React.

| Framework | Install | Vite plugin | Mount |
| --- | --- | --- | --- |
| Vue 3 | `npm install @chlorofil-os/core @chlorofil-os/vue vue` | `@vitejs/plugin-vue` | `mountChlorofilVue` |
| Svelte 5 | `npm install @chlorofil-os/core @chlorofil-os/svelte svelte` | `@sveltejs/vite-plugin-svelte` | `mountChlorofilSvelte` |
| Solid | `npm install @chlorofil-os/core @chlorofil-os/solid solid-js` | `vite-plugin-solid` | `mountChlorofilSolid` |
| Lit | `npm install @chlorofil-os/core @chlorofil-os/lit lit` | none | `mountChlorofilLit` |

All four also need `npm install -D tailwindcss@3 postcss autoprefixer vite`
(`@tailwindcss/forms` is used when installed). The Vite plugin compiles the host's own components;
the shell arrives compiled.

Each package has the same exports under its own name. With `<fw>` one of `vue`, `svelte`, `solid`,
`lit`:

| Import | What |
| --- | --- |
| `@chlorofil-os/<fw>` | the mount, the binding and adapter, and the host API of `@chlorofil-os/react`: `createLocalStorageAdapter`, `createLocalAuditStorage`, the workspace directories (`createFixedWorkspaceDirectory`, …), the built-in type definitions and ids (`noteType`, `NOTE_TYPE`, …), `MountOptions` and the shell option types |
| `@chlorofil-os/<fw>/icons` | `shellIconResolver` (`(name) => svg markup`, "" for an unknown name) and `SHELL_ICONS`, the table it reads: the Lucide icons the shell and the built-in types draw |
| `@chlorofil-os/<fw>/tailwind-preset` | the `chlorofil` Tailwind 3 preset (default export) and `chlorofilContent`, the package's built files |
| `@chlorofil-os/<fw>/theme.css` | the default `:root` / `.dark` token blocks |

### Entry file

Card types register before the mount. A fixed `directory` puts the workspace under the host's own
keys; `seed` builds a fresh workspace through registry calls; `iconResolver` draws the icons.

**Vue**

```ts
// src/main.ts
import { type CommandRegistry, ROOT_ID } from "@chlorofil-os/core";
import {
  createFixedWorkspaceDirectory,
  createLocalAuditStorage,
  createLocalStorageAdapter,
  mountChlorofilVue,
  NOTE_TYPE,
} from "@chlorofil-os/vue";
import { shellIconResolver } from "@chlorofil-os/vue/icons";
import "@chlorofil-os/vue/theme.css";
import "./index.css";

function seed(registry: CommandRegistry): void {
  registry.callToolSync(
    "workspace.card.create",
    { parentId: ROOT_ID, type: NOTE_TYPE, title: "Welcome" },
    "ui",
  );
}

const root = document.getElementById("root");
if (!root) throw new Error("no #root");

const mount = mountChlorofilVue(root, {
  directory: createFixedWorkspaceDirectory({
    workspace: createLocalStorageAdapter("my-app:workspace"),
    audit: createLocalAuditStorage("my-app:audit"),
  }),
  seed,
  iconResolver: shellIconResolver,
});
```

**Svelte**, **Solid**, **Lit**: the same file with the package and the mount swapped:

```ts
import { mountChlorofilSvelte } from "@chlorofil-os/svelte";
import { shellIconResolver } from "@chlorofil-os/svelte/icons";
import "@chlorofil-os/svelte/theme.css";
```

```ts
import { mountChlorofilSolid } from "@chlorofil-os/solid";
import { shellIconResolver } from "@chlorofil-os/solid/icons";
import "@chlorofil-os/solid/theme.css";
```

```ts
import { mountChlorofilLit } from "@chlorofil-os/lit";
import { shellIconResolver } from "@chlorofil-os/lit/icons";
import "@chlorofil-os/lit/theme.css";
```

A host with its own icons wraps the resolver; a name neither resolves shows a text glyph:

```ts
iconResolver: (name) => MY_ICONS[name] ?? shellIconResolver(name),
```

The mount element needs a height (`h-full` on `html`, `body` and the element, or `100vh`).

### Styles

A native shell ships no compiled CSS: the host's Tailwind 3 build generates it. The preset and
`chlorofilContent` come from the shell's own package; the host's `content` lists its own files.

```js
// tailwind.config.js (Vue)
import chlorofilPreset, { chlorofilContent } from "@chlorofil-os/vue/tailwind-preset";

export default {
  presets: [chlorofilPreset],
  content: ["./index.html", "./src/**/*.{ts,vue}", ...chlorofilContent],
};
```

| Framework | Preset import | Host `content` glob |
| --- | --- | --- |
| Vue | `@chlorofil-os/vue/tailwind-preset` | `./src/**/*.{ts,vue}` |
| Svelte | `@chlorofil-os/svelte/tailwind-preset` | `./src/**/*.{ts,svelte}` |
| Solid | `@chlorofil-os/solid/tailwind-preset` | `./src/**/*.{ts,tsx}` |
| Lit | `@chlorofil-os/lit/tailwind-preset` | `./src/**/*.ts` |

```js
// postcss.config.js
export default { plugins: { tailwindcss: {}, autoprefixer: {} } };
```

```css
/* src/index.css */
@tailwind base;
@tailwind components;
@tailwind utilities;
```

`@chlorofil-os/<fw>/theme.css` is the same file as `@chlorofil-os/react/theme.css`: a host with its
own shadcn/ui tokens skips it. Solid hosts set `"jsx": "preserve"` and
`"jsxImportSource": "solid-js"` in `tsconfig.json`; an entry with top-level `await` needs Vite's
`build.target` at `es2022`.

## Use the Web Components shell

`<chlorofil-workspace>` is the whole shell in a shadow root; its stylesheet is in the bundle. It
registers no card types: register at least the root type (default `container`), then define the
elements. The package ships every built-in type with framework-free (vanilla DOM) views: register
them one by one (`containerType`, `noteType`, …) or all at once with `registerBuiltInCardTypes()`.

```ts
import { registerCardType } from "@chlorofil-os/core";
import { containerType, defineChlorofilElements, noteType } from "@chlorofil-os/elements";
import "@chlorofil-os/elements/theme.css";

registerCardType(containerType);
registerCardType(noteType);
defineChlorofilElements();
```

```html
<chlorofil-workspace layout="classic" style="display: block; height: 100vh"></chlorofil-workspace>
```

- **Attributes:** `storage-prefix` (the local directory's key prefix, default `chlorofil`),
  `routing` (`hash` or `none` when the host owns the URL), `layout` (`cards` or `classic`),
  `layout-user-can-change`, `workspace-id`, `motion-scale` (the `motionScale` option).
- **Properties:** `options` (the React mount's options without `builtInTypes`; the attributes win),
  `directory`, `iconResolver` (`(name) => svg markup`); read-only `store` and `commands`.
- **Events:** the outbound `chlorofil-*` events and `error`.

Without a bundler, an import map resolves `@chlorofil-os/core`, `@chlorofil-os/core/` and
`@chlorofil-os/elements` to the packages' `dist/` files.

## Use the Web Components shell from Vue, Svelte, Solid or Lit

Each framework package wraps `<chlorofil-workspace>` (spec 09-architecture §5.5) and depends on
`@chlorofil-os/elements`. Props are the element's inputs in camelCase (`options`, `directory`,
`iconResolver`, `registry`, `storagePrefix`, `routing`, `layout`, `layoutUserCanChange`,
`workspaceId`, `motionScale`); events carry the event's `detail`. Register the card types first.

```ts
import { registerBuiltInCardTypes } from "@chlorofil-os/elements";
import "@chlorofil-os/elements/theme.css";

registerBuiltInCardTypes();
```

```ts
// Vue 3: npm install @chlorofil-os/core @chlorofil-os/elements @chlorofil-os/vue vue
import { ChlorofilWorkspace } from "@chlorofil-os/vue";
// <ChlorofilWorkspace class="block h-full" layout="classic" :options="options"
//   @theme-change="(detail) => …" @focus-change="(detail) => …" ref="workspace" />
```

```ts
// Svelte 5: npm install @chlorofil-os/core @chlorofil-os/elements @chlorofil-os/svelte svelte
import { ChlorofilWorkspace } from "@chlorofil-os/svelte";
// <ChlorofilWorkspace class="block h-full" layout="classic" {options}
//   onthemechange={(detail) => …} bind:this={workspace} />
```

```ts
// Solid: npm install @chlorofil-os/core @chlorofil-os/elements @chlorofil-os/solid solid-js
import { ChlorofilWorkspace } from "@chlorofil-os/solid";
// <ChlorofilWorkspace class="block h-full" layout="classic" options={options}
//   onThemeChange={(detail) => …} ref={(el) => (workspace = el)} />
```

```ts
// Lit: npm install @chlorofil-os/core @chlorofil-os/elements @chlorofil-os/lit lit
import { defineChlorofilLitWorkspace } from "@chlorofil-os/lit";

defineChlorofilLitWorkspace();
// html`<chlorofil-lit-workspace layout="classic" .options=${options}
//   @chlorofil-theme-change=${(e) => …}></chlorofil-lit-workspace>`
```

The element needs a size: `class` reaches it in Vue, Svelte and Solid; the Lit element adds no
styles, so size it and the element inside it (e.g. `display: block; height: 100vh` on both).
Angular: use `<chlorofil-workspace>` itself with `CUSTOM_ELEMENTS_SCHEMA`.

## Workspaces, tenants and members

Every mount is multi-workspace (decision 250), and every workspace belongs to one tenant
(decisions 248, 249). Locally there is one implicit tenant and user, `local`, with every role, so no
tenant chrome shows. With `backend`, `GET /me` names the user and their tenants; the workspace
directory lists the active tenant's workspaces.

- More than one tenant: the workspace menu gets a Tenants group and Manage workspaces a tenant
  picker (decision 317); both call `workspace.tenant.open`.
- Members: Manage workspaces gets a Members tab while the backend offers member writes (L4
  share, or tenant members), listing the active workspace's root grants and, for a tenant
  `admin`, the tenant's members; invite, change a role, remove (decision 318). The same as tools:
  `workspace.members.{list,invite,setRole,remove}`, `workspace.tenant.{list,get,open,create}`.
- Lost access or a deleted workspace (410 `workspace-gone`): the tab moves to another workspace
  with a notice and the local copy is dropped, never re-seeded (decisions 300, 314). A tenant
  left without workspaces shows the empty state, which offers New workspace (decision 319).

Links carry the workspace: `#/w/<workspace>/c/<card>`; an old `#/c/<card>` link still opens and is
rewritten (decision 250). Spec: [01-model §9](../specs/spec/01-model.md),
[05-shell §1.3](../specs/spec/05-shell.md),
[06-persistence-sync §1.4](../specs/spec/06-persistence-sync.md).

## Configure tile grids

A grid layout draws each child as a tile spanning `cols` columns × `rows` row units
([05-shell §1.6](../specs/spec/05-shell.md), [03-views §3.1](../specs/spec/03-views.md)). The columns
stretch to share the grid's width (as many as fit at least `column` wide). The mount option `tiles`
(`options.tiles` on `<chlorofil-workspace>`) sets the defaults; every key is optional:

| Key | Default | What |
| --- | --- | --- |
| `column`, `row`, `gap` | 288, 148, 24 (px) | the narrowest column, the row unit and the gap; set on the mount as `--chlorofil-tile-column`, `-row`, `-gap`, which page CSS on any ancestor can set instead |
| `maxCols`, `maxRows` | 3, 3 | the largest span anyone can set (1–6) |
| `packing` | `"ordered"` | `"dense"` back-fills holes (visual order may then differ from tree order) |
| `fit` | `"row"` | tiles narrowed to their row's free columns at the row's height, so none wraps; `"none"` keeps plain row flow |
| `resize` | `{ handle: true, menu: true, keys: true }` | the corner handle, the card menu's Size submenu, Shift+arrows on the handle |
| `presets` | Small 1×1, Medium 1×2, Tall 1×3, Wide 2×2, Large 2×3, Banner 3×1 | the Size submenu (`{ label, cols, rows }[]`; `[]` hides it) |
| `scope` | `{ layouts: ["grid"], docked: true }` | which layouts honour spans (others show 1×2), and the dock |
| `clamp` | `"shrink"` | a span wider than the grid shrinks to the columns there; `"keep"` keeps it and the grid scrolls |
| `storage` | `"card"` | `"parent"` stores a card's size per container (the parent's `childSpans`) |

A type sets its default span (`tileSpan`, `tileSpans`, `resizable`; [Plugin API](plugin-api.md)).
A container overrides `packing`, `fit`, `spans` (`"off"`: uniform tiles), `column`, `row`, `gap`,
`maxCols` and `maxRows` in its Settings view's layout picker (Grid); empty fields fall back to the
mount's value. Precedence: the card's own size → the container's `childSpans` → the type's
`tileSpan` → 1×2, clamped by the type's, the container's and the mount's limits.

A dashboard app: widgets keep their size (`fit: "none"`; the default `"row"` narrows tiles, so it
leaves no hole for packing to fill), four-column spans, holes back-filled.

```ts
mountChlorofil(root, { tiles: { packing: "dense", fit: "none", maxCols: 4 } });
```

A notes app: uniform tiles, no resizing anywhere (no layout honours spans, so the handle and the
Size submenu are gone).

```ts
mountChlorofil(root, { tiles: { scope: { layouts: [] } } });
```

Both run on the dev host through the `?tiles=` dev param:
`/?tiles={"packing":"dense","fit":"none","maxCols":4}` and `/?tiles={"scope":{"layouts":[]}}`.

## Write a card type

A card type is a definition registered with `registerCardType` from `@chlorofil-os/core` (the
plugin API, also `@chlorofil-os/core/pluginApi.js`): type id, label, icon, data validation and
default, a summary for tiles and rollups, optional actions (tools for the palette and the
assistant), and views on the DOM-level view contract (`mount` / `update` / `unmount`).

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

Views in a framework go through its adapter: `fromReact(Component)` (`@chlorofil-os/react`),
`fromVue`, `fromSvelte`, `fromSolid`, `fromLit(tagName)` (the other packages). Full guide:
[plugin-api.md](plugin-api.md); tutorial: [card-type-guide.md](card-type-guide.md); vanilla sample:
`chlorofil-os/test/e2e/fixtures/host/tally.ts` (an e2e fixture).

## Public API

`@chlorofil-os/core` and the deep modules named in its `package.json` `exports` (the plugin API
`pluginApi.js`, and the `browser/*`, `assistant/*`, `tools/*` modules the shells import) are the
public surface; everything else under `dist/` is internal. Each package ships `.d.ts`.
