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
same options and returns the same `ChlorofilMount` handle as `mountChlorofil`, plus the option
`iconResolver`: SVG markup for an icon name (a name it does not resolve shows a text glyph). The
package needs neither `@chlorofil-os/react` nor React. The shared shell suites run on its host
page in CI.

```sh
npm install @chlorofil-os/core @chlorofil-os/solid solid-js
npm install -D tailwindcss@3 postcss autoprefixer vite vite-plugin-solid
```

The entry file: the host's storage keys, a first-run seed and the package's icons
(`@chlorofil-os/solid/icons`: `shellIconResolver` and the table `SHELL_ICONS`, the names the shell
and the built-in card types draw).

```ts
import { type CommandRegistry, ROOT_ID } from "@chlorofil-os/core";
import {
  createLocalAuditStorage,
  createLocalStorageAdapter,
  mountChlorofilSolid,
  NOTE_TYPE,
} from "@chlorofil-os/solid";
import { shellIconResolver } from "@chlorofil-os/solid/icons";
import "@chlorofil-os/solid/theme.css";
import "./index.css";

function seed(registry: CommandRegistry): void {
  registry.callToolSync(
    "workspace.card.create",
    { parentId: ROOT_ID, type: NOTE_TYPE, title: "Welcome" },
    "ui",
  );
}

const mount = mountChlorofilSolid(document.getElementById("root")!, {
  storage: {
    workspace: createLocalStorageAdapter("my-app:workspace"),
    audit: createLocalAuditStorage("my-app:audit"),
  },
  seed,
  iconResolver: shellIconResolver,
});
```

The shell ships no compiled CSS: the host's Tailwind 3 build generates it from the package's
preset and built files.

```js
// tailwind.config.js
import chlorofilPreset, { chlorofilContent } from "@chlorofil-os/solid/tailwind-preset";

export default {
  presets: [chlorofilPreset],
  content: ["./index.html", "./src/**/*.{ts,tsx}", ...chlorofilContent],
};
```

```js
// postcss.config.js
export default { plugins: { tailwindcss: {}, autoprefixer: {} } };
```

```css
/* index.css */
@tailwind base;
@tailwind components;
@tailwind utilities;
```

`@chlorofil-os/solid/theme.css` holds only the default `:root` / `.dark` tokens; a host with its
own shadcn/ui tokens skips it. The mount element needs a height (e.g. `h-full` on `html`, `body`
and the element). The entry also exports the workspace directories, the built-in type definitions
and ids, and the option types, as `@chlorofil-os/react` does.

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
