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
same options and returns the same `ChlorofilMount` handle as `mountChlorofil`. It adds the option
`iconResolver`, which returns the SVG markup for an icon name, because the package carries no icon
library. The shared shell suites run on its host page in CI.

```ts
import { mountChlorofilVue } from "@chlorofil-os/vue";

const mount = mountChlorofilVue(document.getElementById("app")!, { layout: { default: "classic" } });
```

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
