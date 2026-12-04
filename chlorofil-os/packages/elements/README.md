# @chlorofil-os/elements

The ChloroFilOS Web Components shell: `<chlorofil-workspace>` (the whole shell in a shadow root)
and `<chlorofil-card>`. No framework; Angular and other hosts use it directly.

## Install

```sh
npm install @chlorofil-os/core @chlorofil-os/elements
```

## Usage

The element registers no card types of its own. The package exports every built-in card type with
framework-free DOM views (no React): `registerBuiltInCardTypes()` registers all of
them (`container`, the default root type, `note`, `link`, `trash`, `templates`, `assistant`,
`app`, `query`, `file`, `activity`, `shortcuts`, `approvals`, `debug`, `dock`), and each definition
is exported too (`containerType`, `noteType`, …) for an app that registers only some. Card types
written in Vue, Svelte, Solid or Lit mount through `@chlorofil-os/vue`, `svelte`, `solid` or
`lit`; Angular uses the element directly.

```ts
import { defineChlorofilElements, registerBuiltInCardTypes } from "@chlorofil-os/elements";
import "@chlorofil-os/elements/theme.css";

registerBuiltInCardTypes();
// … the app's own types (registerCardType from @chlorofil-os/core)
defineChlorofilElements();
```

```html
<chlorofil-workspace layout="classic" style="display: block; height: 100vh"></chlorofil-workspace>
```

Attributes: `storage-key`, `routing` (`hash` | `none`), `layout` (`cards` | `classic`),
`layout-user-can-change`, `workspaces`, `workspace-id`. Properties: `options` (the React mount's
options), `storage`, `directory`, `iconResolver`; read-only `store`, `commands` and `ready` (a
promise: booted, saving attached, the caller's role on the root known). The shadow-root
stylesheet is in the bundle; `theme.css` (optional) holds the default tokens.

## Docs

[Getting started](https://github.com/chlorofil-os/chlorofil/blob/main/docs/getting-started.md) · [Plugin API](https://github.com/chlorofil-os/chlorofil/blob/main/docs/plugin-api.md) ·
[Spec](https://github.com/chlorofil-os/chlorofil/blob/main/specs/spec/00-overview.md) · [Changelog](https://github.com/chlorofil-os/chlorofil/blob/main/CHANGELOG.md)

0.x: a minor version may break the API. MIT licensed.
