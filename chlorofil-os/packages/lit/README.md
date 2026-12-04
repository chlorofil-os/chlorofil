# @chlorofil-os/lit

ChloroFilOS Lit adapter (`fromLit`): card views written in Lit on the DOM-level view
contract. Use it with any shell (`@chlorofil-os/react`, `@chlorofil-os/elements`, or the native
Lit shell below).

## Native shell

`mountChlorofilLit(element, options)` is the whole shell written as light-DOM Lit elements (`chlorofil-lit-*`) on the
framework-free shell controllers, with the React shell's DOM and Tailwind classes. It takes the
same options and returns the same `ChlorofilMount` handle as `mountChlorofil`, plus the option
`iconResolver`: SVG markup for an icon name (a name it does not resolve shows a text glyph). The
package needs neither `@chlorofil-os/react` nor React. The shared shell suites run on its host
page in CI.

```sh
npm install @chlorofil-os/core @chlorofil-os/lit lit
npm install -D tailwindcss@3 postcss autoprefixer vite
```

The entry file: the host's storage keys, a first-run seed and the package's icons
(`@chlorofil-os/lit/icons`: `shellIconResolver` and the table `SHELL_ICONS`, the names the shell
and the built-in card types draw).

```ts
import { type CommandRegistry, ROOT_ID } from "@chlorofil-os/core";
import {
  createLocalAuditStorage,
  createLocalStorageAdapter,
  mountChlorofilLit,
  NOTE_TYPE,
} from "@chlorofil-os/lit";
import { shellIconResolver } from "@chlorofil-os/lit/icons";
import "@chlorofil-os/lit/theme.css";
import "./index.css";

function seed(registry: CommandRegistry): void {
  registry.callToolSync(
    "workspace.card.create",
    { parentId: ROOT_ID, type: NOTE_TYPE, title: "Welcome" },
    "ui",
  );
}

const mount = mountChlorofilLit(document.getElementById("root")!, {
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
import chlorofilPreset, { chlorofilContent } from "@chlorofil-os/lit/tailwind-preset";

export default {
  presets: [chlorofilPreset],
  content: ["./index.html", "./src/**/*.ts", ...chlorofilContent],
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

`@chlorofil-os/lit/theme.css` holds only the default `:root` / `.dark` tokens; a host with its
own shadcn/ui tokens skips it. The mount element needs a height (e.g. `h-full` on `html`, `body`
and the element). The entry also exports the workspace directories, the built-in type definitions
and ids, and the option types, as `@chlorofil-os/react` does.

## Install

```sh
npm install @chlorofil-os/core @chlorofil-os/lit lit
```

## Usage

`fromLit` takes a custom element (Lit or not) with a `ctx` property, by tag name and returns a `CardView` for a card type's `views`:

```ts
import { registerCardType } from "@chlorofil-os/core";
import { fromLit } from "@chlorofil-os/lit";

registerCardType({ ...counterType, views: { thumbnail: fromLit("counter-thumb"), full: fromLit("counter-full") } });
```

## `<chlorofil-lit-workspace>`

The Web Components shell (`<chlorofil-workspace>` from `@chlorofil-os/elements`, a dependency of
this package) as a Lit element: reactive properties for the element's inputs (the attribute ones
also as the same attributes), the element in its light DOM, the outbound events bubbling out of
it, `error` dispatched again on it; `element`, `store`, `commands`, `focusCard(id)`, `hold(reason)`.
It adds no styles: size it and the element inside it. Register the card types first.

```ts
import { registerBuiltInCardTypes } from "@chlorofil-os/elements";
import { defineChlorofilLitWorkspace } from "@chlorofil-os/lit";
import "@chlorofil-os/elements/theme.css";

registerBuiltInCardTypes();
defineChlorofilLitWorkspace();
// html`<chlorofil-lit-workspace layout="classic" @chlorofil-theme-change=${(e) => …}></chlorofil-lit-workspace>`
```

## Docs

[Getting started](https://github.com/chlorofil-os/chlorofil/blob/main/docs/getting-started.md) · [Plugin API](https://github.com/chlorofil-os/chlorofil/blob/main/docs/plugin-api.md) ·
[Spec](https://github.com/chlorofil-os/chlorofil/blob/main/specs/spec/00-overview.md) · [Changelog](https://github.com/chlorofil-os/chlorofil/blob/main/CHANGELOG.md)

0.x: a minor version may break the API. MIT licensed.
