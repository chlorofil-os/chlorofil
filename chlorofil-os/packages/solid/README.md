# @chlorofil-os/solid

ChloroFilOS for Solid:

- `fromSolid`: an adapter that turns a Solid component into a card view on the DOM-level view
  contract. It works with any shell.
- `useWorkspace(store, selector)`: the workspace store as a Solid reactive value.
- `mountChlorofilSolid`: the native Solid shell.
- `<ChlorofilWorkspace>`: the Web Components shell as a Solid component.

## Native shell

`mountChlorofilSolid(element, options)` is the whole shell written in Solid on the
framework-free shell controllers, with the React shell's DOM and Tailwind classes. It takes the
same options and returns the same `ChlorofilMount` handle as `mountChlorofil`. It adds the option
`iconResolver`, which returns the SVG markup for an icon name, because the package carries no icon
library. The shared shell suites run on its host page in CI.

```ts
import { mountChlorofilSolid } from "@chlorofil-os/solid";

const mount = mountChlorofilSolid(document.getElementById("app")!, {
  layout: { default: "classic" },
});
```

## Install

```sh
npm install @chlorofil-os/core @chlorofil-os/solid solid-js
```

## Usage

`fromSolid` takes a component taking `ctx` as an accessor and returns a `CardView` for a card type's `views`:

```ts
import { registerCardType } from "@chlorofil-os/core";
import { fromSolid } from "@chlorofil-os/solid";

registerCardType({ ...counterType, views: { thumbnail: fromSolid(Thumb), full: fromSolid(Full) } });
```

## `<ChlorofilWorkspace>`

The Web Components shell (`<chlorofil-workspace>` from `@chlorofil-os/elements`, a dependency of
this package) as a Solid component: the element's inputs as props, one callback prop per event
(`onFocusChange`, `onThemeChange`, … `onError`) called with its `detail`, `class` on the element,
`ref` the element. Register the card types first.

```tsx
import { registerBuiltInCardTypes } from "@chlorofil-os/elements";
import { ChlorofilWorkspace } from "@chlorofil-os/solid";
import "@chlorofil-os/elements/theme.css";

registerBuiltInCardTypes();
const App = () => (
  <ChlorofilWorkspace class="block h-full" layout="classic" onThemeChange={(d) => console.log(d.mode)} />
);
```

## Docs

[Getting started](https://github.com/chlorofil-os/chlorofil/blob/main/docs/getting-started.md) · [Plugin API](https://github.com/chlorofil-os/chlorofil/blob/main/docs/plugin-api.md) ·
[Spec](https://github.com/chlorofil-os/chlorofil/blob/main/specs/spec/00-overview.md) · [Changelog](https://github.com/chlorofil-os/chlorofil/blob/main/CHANGELOG.md)

0.x: a minor version may break the API. MIT licensed.
