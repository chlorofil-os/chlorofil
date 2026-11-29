# @chlorofil-os/lit

ChloroFilOS Lit adapter (`fromLit`): card views written in Lit on the DOM-level view
contract. Use it with any shell (`@chlorofil-os/react`, `@chlorofil-os/elements`, or the native
Lit shell below).

The native Lit shell, `mountChlorofilLit(element, options)`, takes the same options and returns
the same `ChlorofilMount` handle as `mountChlorofil`, plus `iconResolver` (SVG markup for an icon
name; the package carries no icon library). It is the shell written as light-DOM Lit elements
(`chlorofil-lit-*`) on the framework-free shell controllers, with the React shell's DOM and
Tailwind classes. The shared shell suites run on its host page in CI.

```ts
import { mountChlorofilLit } from "@chlorofil-os/lit";

const mount = mountChlorofilLit(document.getElementById("app")!, {
  layout: { default: "classic" },
});
```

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
