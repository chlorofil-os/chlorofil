# @chlorofil-os/vue

ChloroFilOS for Vue 3:

- `fromVue`: an adapter that turns a Vue component into a card view on the DOM-level view
  contract. It works with any shell.
- `useWorkspace(store, selector)`: the workspace store as a Vue reactive value.
- `mountChlorofilVue`: the native Vue shell.
- `<ChlorofilWorkspace>`: the Web Components shell as a Vue component.

## Native shell

`mountChlorofilVue(element, options)` is the whole shell written in Vue 3 on the
framework-free shell controllers, with the React shell's DOM and Tailwind classes. It takes the
same options and returns the same `ChlorofilMount` handle as `mountChlorofil`, plus the option
`iconResolver`: SVG markup for an icon name (a name it does not resolve shows a text glyph). The
package needs neither `@chlorofil-os/react` nor React. The shared shell suites run on its host
page in CI.

```sh
npm install @chlorofil-os/core @chlorofil-os/vue vue
npm install -D tailwindcss@3 postcss autoprefixer vite @vitejs/plugin-vue
```

The entry file: the host's storage keys, a first-run seed and the package's icons
(`@chlorofil-os/vue/icons`: `shellIconResolver` and the table `SHELL_ICONS`, the names the shell
and the built-in card types draw).

```ts
import { type CommandRegistry, ROOT_ID } from "@chlorofil-os/core";
import {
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

const mount = mountChlorofilVue(document.getElementById("root")!, {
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
import chlorofilPreset, { chlorofilContent } from "@chlorofil-os/vue/tailwind-preset";

export default {
  presets: [chlorofilPreset],
  content: ["./index.html", "./src/**/*.{ts,vue}", ...chlorofilContent],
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

`@chlorofil-os/vue/theme.css` holds only the default `:root` / `.dark` tokens; a host with its
own shadcn/ui tokens skips it. The mount element needs a height (e.g. `h-full` on `html`, `body`
and the element). The entry also exports the workspace directories, the built-in type definitions
and ids, and the option types, as `@chlorofil-os/react` does.

## Install

```sh
npm install @chlorofil-os/core @chlorofil-os/vue vue
```

## Usage

`fromVue` takes a `defineComponent((props: { ctx }) => …, { props: ["ctx"] })` component and returns a `CardView` for a card type's `views`:

```ts
import { registerCardType } from "@chlorofil-os/core";
import { fromVue } from "@chlorofil-os/vue";

registerCardType({ ...counterType, views: { thumbnail: fromVue(Thumb), full: fromVue(Full) } });
```

## `<ChlorofilWorkspace>`

The Web Components shell (`<chlorofil-workspace>` from `@chlorofil-os/elements`, a dependency of
this package) as a Vue component: the element's inputs as props, its events as emits with their
`detail`, `class` on the element, `element()`, `focusCard(id)` and `hold(reason)` through a
template ref. Register the card types first.

```vue
<script setup lang="ts">
import { registerBuiltInCardTypes } from "@chlorofil-os/elements";
import { ChlorofilWorkspace } from "@chlorofil-os/vue";
import "@chlorofil-os/elements/theme.css";

registerBuiltInCardTypes();
</script>

<template>
  <ChlorofilWorkspace class="block h-full" layout="classic" @theme-change="(d) => console.log(d.mode)" />
</template>
```

## Docs

[Getting started](https://github.com/chlorofil-os/chlorofil/blob/main/docs/getting-started.md) · [Plugin API](https://github.com/chlorofil-os/chlorofil/blob/main/docs/plugin-api.md) ·
[Spec](https://github.com/chlorofil-os/chlorofil/blob/main/specs/spec/00-overview.md) · [Changelog](https://github.com/chlorofil-os/chlorofil/blob/main/CHANGELOG.md)

0.x: a minor version may break the API. MIT licensed.
