# @chlorofil-os/react

The ChloroFilOS React shell (`mountChlorofil`), the React binding (`useWorkspace` and friends) and
the `fromReact` adapter for card views, plus the `chlorofil` Tailwind preset and the optional
default `theme.css`.

## Install

```sh
npm install @chlorofil-os/core @chlorofil-os/react react react-dom tailwindcss
```

## Usage

```ts
import { mountChlorofil, NOTE_TYPE } from "@chlorofil-os/react";
import "@chlorofil-os/react/theme.css";
import "./index.css"; // @tailwind base; @tailwind components; @tailwind utilities;

const mount = mountChlorofil(document.getElementById("root")!, {
  layout: { default: "classic", userCanChange: true },
});
```

`mountChlorofil` returns a `ChlorofilMount`: `unmount()`, `focusCard(id)`, `store` and
`commands`, the booted store and command registry (`undefined` until the boot resolves), and
`ready`, a promise that resolves once saving is attached and the caller's role on the root is
known, named as `<chlorofil-workspace>`'s properties. `NOTE_TYPE` is the built-in note type's id:

```ts
await mount.ready;
await mount.commands?.callTool("workspace.card.create", { parentId: "root", type: NOTE_TYPE }, "ui");
mount.unmount();
```

With `builtInTypes: false` the app registers the built-ins it wants itself: the package exports
`containerType`, `noteType`, `linkType`, `trashType`, `templatesType`, `queryType`, `fileType`,
`assistantType` and `appType`, and the ids `NOTE_TYPE`, `QUERY_TYPE`, `FILE_TYPE` and
`ASSISTANT_TYPE` (the last re-exported from `@chlorofil-os/core`, which also has
`DEFAULT_CARD_TYPE`, `LINK_TYPE`, `TRASH_TYPE`, `TEMPLATES_TYPE`).

The shell ships no compiled CSS: the host's Tailwind 3 build generates it from the preset.

```js
// tailwind.config.js
import chlorofilPreset, { chlorofilContent } from "@chlorofil-os/react/tailwind-preset";

export default {
  presets: [chlorofilPreset],
  content: ["./index.html", "./src/**/*.{ts,tsx}", ...chlorofilContent],
};
```

`theme.css` holds only the default `:root` / `.dark` tokens; skip it when the host already has
shadcn/ui tokens. A card view written in React: `fromReact(Component)`, the component taking
`{ ctx }`.

## Docs

[Getting started](https://github.com/chlorofil-os/chlorofil/blob/main/docs/getting-started.md) · [Plugin API](https://github.com/chlorofil-os/chlorofil/blob/main/docs/plugin-api.md) ·
[Spec](https://github.com/chlorofil-os/chlorofil/blob/main/specs/spec/00-overview.md) · [Changelog](https://github.com/chlorofil-os/chlorofil/blob/main/CHANGELOG.md)

0.x: a minor version may break the API. MIT licensed.
