# ChloroFilOS — Plan

The record behind [the spec](../spec/00-overview.md): the decisions in force
([decisions.md](decisions.md)) and the phases the framework was built in. Code comments and suite
headers cite both, as `decision N` and by phase ID.

## Phases

Phase IDs are permanent: code and suites cite them. Exit criteria live on in each suite.

| Phase | Name | Suite |
| --- | --- | --- |
| 1a | Core extraction: framework-free store | — |
| 1 | Single stage, layouts, hash routing, key ownership, storage adapter | `shell-basics-criteria` |
| 1b | Command registry, tool catalogue, audit and undo | `card-toolbar-criteria` |
| 1c | Navigation: panel, crumb menus, card menu, switcher, Recent, Pinned, keys | `navigation-criteria` |
| 1d | Tailwind-only styling, shadcn token contract, `chlorofil` preset | `styling-tokens-criteria` |
| 2 | Theme toggle, persisted `ui.theme`, no-flash apply | `theme-criteria` |
| 3 | Content model, card-type registry, actions and `describe` | `card-types-criteria` |
| 4 | Path context and rollups | `path-context-rollups-criteria` |
| 4b | Shell customisation and public mount | `shell-customisation-criteria` |
| 5 | Move, copy / duplicate, link cards, export / import | `move-copy-link-export-criteria` |
| 5b | Trash: soft delete, restore, purge, `onDelete` | `trash-criteria` |
| 5c | Placement rules | `placement-rules-criteria` |
| 5d | Single-source rules, async view errors | `tool-registry-criteria` |
| 5e | Notices, shortcut sheet, activity, Markdown export, templates, error hook | `small-gaps-criteria` |
| 5f | Core performance | `core-performance-criteria` |
| 6b | AI assistant: card, dock, turn loop, `ModelProvider` | `assistant-dock-criteria` |
| 7 | Auto-naming, content search, command palette | `naming-search-palette-criteria` |
| 8a | Public plugin API and iframe app card | `plugin-api-apps-criteria` |
| 8b | HTTP storage adapter, document mode (L0/L1), contract fake | `backend-http-criteria` |
| 8c | Sync engine (L2/L3) | `sync-criteria` |
| 8d | Share (L4): grants, link tokens, read-only roles | `backend-share-criteria` |
| 8e | Notifications and activity backend, provisions, `ctx.call` | `backend-notify-criteria` |
| 8f | Card watchers | `backend-watch-criteria` |
| 9a | Web Components shell | `web-components-criteria` (`9A S1`) |
| 9b, 9c | Vue, Svelte, Solid, Lit adapters and bindings | `framework-counters-criteria` |
| 9d | `@chlorofil-os/*` packages, `.d.ts`, consumer type check | `packaging-criteria` |
| 11 | Multi-workspace | `multi-workspace-criteria` |
| 12 | Read provision and query views | `read-provision-criteria` |
| 13a | Data and query: JSON facts, filters / sort / group, meta stamps, references, function references, time | `data-query-criteria` |
| 13b | Layouts and selection: layouts, saved views, leaf types, selection and batch, type commands and badges, runtime fields, embeds | `layouts-selection-criteria` |
| 13c | Lifecycle: locks, archive bins (`binned`), card history and restore, private data paths | `lifecycle-criteria` |
| 13d | Files: L5 blobs, `file` type, file results, query export | `files-blobs-criteria` |
| 10 | Flagged AI extensions: WebMCP, app-exposed iframe tools, declarative UI card (`a2ui`), model-written HTML apps (decision 179) | `ai-extensions-criteria` |
| 14a | UI refresh: defects and small refresh (decisions 181–185) | `ui-defects-criteria` |
| 14b | UI refresh: tile anatomy and the native top layer (181, 184) | `top-layer-criteria` |
| 14c | UI refresh: polish tier; tree and breadcrumb states, forward trail (186) | `ui-polish-criteria` |
| Bento | Tile spans: config and grid, Size menu, resize handle, `ctx.tile`, Grid picker fields and config docs (211–218) | `tiles-criteria` |
| Built-ins | Framework-free built-ins in `src/builtins/`, mounted by all shells, shipped by `@chlorofil-os/elements` (220) | `packaging-criteria`, `web-components-criteria` |
| F0 | Conformance contract | `10-shell-conformance` spec, `test/e2e/hosts.mjs` |
| F1 | Headless shell core: framework-free controllers in `shell-common` | — |
| F2 | Framework bindings: React, Vue, Svelte, Solid, Lit over controllers | — |
| F3 | Vue shell: `src/shells/vue/`, `@chlorofil-os/vue` `mountChlorofilVue` | `vue-shell-criteria` |
| F4 | Native wrappers around WC shell: Vue, Svelte, Solid, Lit | `wrappers-criteria` |
| F5 | Svelte, Solid and Lit shells: `src/shells/{svelte,solid,lit}/` | `svelte-shell-criteria`, `solid-shell-criteria`, `lit-shell-criteria` |
| F6 | Shell CI on every native host, size budgets, per-package framework check (244) | `scripts/size-budget.mjs`, `scripts/package-frameworks.mjs` |

Cross-phase suites: `architecture-fixes-criteria`, `shell-fixes-criteria`, `walkthrough-criteria`, `dock-criteria`, `dock-tabs-criteria`, `tabs-layout-criteria`, `tool-approvals-criteria`, `web-components-criteria`,
`web-components-parity-a-criteria`, `web-components-parity-b-criteria`, `activity-bin-criteria`,
`history-backend-criteria`, `tiles-criteria`, `tile-preview-criteria`, `icons-layout-criteria`,
`motion-criteria`, `motion-scale-criteria`, `drag-drop-criteria`, `highlight-criteria`, `view-ui-criteria`, `shortcuts-card-criteria`,
`panel-resize-criteria`, `breadcrumb-overflow`, `contrast`, `prod-visual`.
