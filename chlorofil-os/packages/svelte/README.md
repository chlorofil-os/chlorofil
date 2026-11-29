# @chlorofil-os/svelte

ChloroFilOS for Svelte 5:

- `fromSvelte`: an adapter that turns a Svelte component into a card view on the DOM-level view
  contract. It works with any shell.
- `workspaceReadable(store, selector)`: the workspace store as a Svelte reactive value.
- `mountChlorofilSvelte`: the native Svelte shell.
- `<ChlorofilWorkspace>`: the Web Components shell as a Svelte component.

## Native shell

`mountChlorofilSvelte(element, options)` is the whole shell written in Svelte 5 (runes) on the
framework-free shell controllers, with the React shell's DOM and Tailwind classes. It takes the
same options and returns the same `ChlorofilMount` handle as `mountChlorofil`. It adds the option
`iconResolver`, which returns the SVG markup for an icon name, because the package carries no icon
library. The shared shell suites run on its host page in CI.

```ts
import { mountChlorofilSvelte } from "@chlorofil-os/svelte";

const mount = mountChlorofilSvelte(document.getElementById("app")!, {
  layout: { default: "classic" },
});
```

## Install

```sh
npm install @chlorofil-os/core @chlorofil-os/svelte svelte
```

## Usage

`fromSvelte` takes a component taking a `ctx` store prop (`Readable<ctx>`) and returns a `CardView` for a card type's `views`:

```ts
import { registerCardType } from "@chlorofil-os/core";
import { fromSvelte } from "@chlorofil-os/svelte";

registerCardType({ ...counterType, views: { thumbnail: fromSvelte(Thumb), full: fromSvelte(Full) } });
```

## `<ChlorofilWorkspace>`

The Web Components shell (`<chlorofil-workspace>` from `@chlorofil-os/elements`, a dependency of
this package) as a Svelte 5 component: the element's inputs as props, one lowercase callback prop
per event (`onfocuschange`, `onthemechange`, … `onerror`) called with its `detail`, `class` on the
element, `element()`, `focusCard(id)` and `hold(reason)` through `bind:this`. Register the card
types first.

```svelte
<script lang="ts">
  import { registerBuiltInCardTypes } from "@chlorofil-os/elements";
  import { ChlorofilWorkspace } from "@chlorofil-os/svelte";
  import "@chlorofil-os/elements/theme.css";

  registerBuiltInCardTypes();
</script>

<ChlorofilWorkspace class="block h-full" layout="classic" onthemechange={(d) => console.log(d.mode)} />
```

## Docs

[Getting started](https://github.com/chlorofil-os/chlorofil/blob/main/docs/getting-started.md) · [Plugin API](https://github.com/chlorofil-os/chlorofil/blob/main/docs/plugin-api.md) ·
[Spec](https://github.com/chlorofil-os/chlorofil/blob/main/specs/spec/00-overview.md) · [Changelog](https://github.com/chlorofil-os/chlorofil/blob/main/CHANGELOG.md)

0.x: a minor version may break the API. MIT licensed.
