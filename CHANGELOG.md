# Changelog

All notable changes to the `@chlorofil-os/*` packages. Format:
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versions follow
[Semantic Versioning](https://semver.org/) with the 0.x rule: until 1.0, a minor bump
(0.1 → 0.2) may break the public API and a patch bump does not. Stored workspace data is not
migrated between 0.x versions.

The public API is `@chlorofil-os/<name>` of each package plus the deep modules named in
`@chlorofil-os/core`'s `exports`; anything else under `dist/` is internal.

## [Unreleased]

## [0.1.1] - 2026-11-29

No functional change. The first release published through npm trusted publishing: the release
workflow authenticates by its identity, with no token, and a maintainer approves the staged
packages.

## [0.1.0] - 2026-11-29

First public release of the seven packages: `@chlorofil-os/core`, `react`, `elements`, `vue`,
`svelte`, `solid` and `lit`.

### Added

- **Core** (`@chlorofil-os/core`): framework-free card tree model, reducer, store and selectors;
  the command registry (MCP-shaped tools) for every state change, with audit log and undo; the
  card-type registry with actions, summaries, facts and rollups; search, the command palette,
  move, copy, link cards, export and import; placement rules, locks, the trash and archive bins,
  card history and restore.
- **Data and queries:** facts as any JSON, card references and backlinks, function references,
  the read provision (`ctx.read`, `ctx.query`, `ctx.watch`), `workspace.card.query` with CSV and
  JSON export, and date-dependent summaries (`wakeAt`).
- **Shells:** the React shell (`mountChlorofil`) and the Web Components shell
  (`<chlorofil-workspace>`), with the `cards` and `classic` layouts, navigation panel, breadcrumb
  with spring-loaded crumbs, card menu, quick switcher, drag and drop with a reorder line, card
  motion, and a side and a bottom dock. Native shells in Vue, Svelte, Solid and Lit on the same
  headless controllers, and wrappers of the Web Components shell for each.
- **Layouts:** grid with resizable tile spans, icons, list, table, board, calendar, timeline and
  tabs; multi-selection and batch actions.
- **Built-in card types**, framework-free: container, note, link, filtered view, file, app,
  assistant, templates, trash, activity, keyboard shortcuts, tool approvals and debug.
- **Card types in any framework:** the plugin API, the DOM-level view contract, the adapters
  `fromReact`, `fromVue`, `fromSvelte`, `fromSolid` and `fromLit`, and sandboxed iframe app types
  (MCP Apps views). View UI provisions: `ctx.confirm`, `ctx.pick`, page holds and tooltips.
- **Customisation:** `chrome`, `strings` (every word a shell shows), `locale`, `tiles`,
  `motionScale`; the Tailwind 3 `chlorofil` preset on the shadcn/ui token contract, light and
  dark themes.
- **Backend contract** (OpenAPI and AsyncAPI) with the HTTP storage adapter: document mode
  (L0, L1), sync and stream (L2, L3), share with roles and link tokens (L4), blobs (L5);
  notifications, activity, card watches and more than one workspace. A contract fake for tests.
- **Assistant:** the assistant card, dock and turn loop on a `ModelProvider`; tool approvals; a
  reference dev backend on the Anthropic Messages API and the OpenAI Chat Completions API.
  Flagged extensions: WebMCP, app-declared tools, the declarative `a2ui` card, inline-HTML apps.
