# 00 Overview

ChloroFilOS specification, module-wise (decision 169). This file: purpose, glossary, principles,
scope, the developer-owned list and status. Build order and decisions: [plan/](../plan/README.md).
Design system: [design-system.md](../design-system.md) (DS).

| File | Module |
| --- | --- |
| [01-model](01-model.md) | tree, card node and meta, selectors, actions, bins, locks, references, private paths, workspaces |
| [02-card-types](02-card-types.md) | card anatomy, sizes, registry, summaries, built-in and leaf types, function references, runtime fields, iframe app card |
| [03-views](03-views.md) | DOM-level view contract, framework adapters, layouts, selection, drag and drop |
| [04-facts-query](04-facts-query.md) | facts, rollups, path context, read provision and query, saved views, references reads, time |
| [05-shell](05-shell.md) | navigation, toolbar actions, search and palette, accessibility, theming, limits |
| [06-persistence-sync](06-persistence-sync.md) | storage adapter, export / import, backend contract, sync, access, attachments |
| [07-commands](07-commands.md) | command registry, tools, type actions, audit, undo, batch, history, export |
| [08-assistant](08-assistant.md) | assistant card, turn loop, providers, security |
| [09-architecture](09-architecture.md) | layering, store, bindings, shells, packaging |
| [10-shell-conformance](10-shell-conformance.md) | shells and host pages, feature × shell matrix, the DOM contract the e2e suites query |

## 1 Purpose

ChloroFilOS is a framework for browser workspaces made of one tree of cards. Every card has the
same toolbar, number and name, holds child cards to any depth, and hosts a small app from its card
type. The user zooms into a card so it fills the stage and backs out along a breadcrumb, with a
navigation panel (pinned, recent, card tree) and a quick switcher one key away. The target is
hierarchical work that needs different small tools at different levels.

The framework is the card system plus the contracts, provisions and APIs an application builds
on; domain features are the application's (decision 110). What belongs to an application:
[app-requirements.md](../app-requirements.md) (decision 147).

- **AI native.** Every action — toolbar, keys, palette, card views, the assistant, iframe apps,
  external agents — is a call into one in-app, MCP-shaped command registry (07-commands). The
  assistant drives cards and their apps through it with the user's permissions (08-assistant).
- **Framework-agnostic contract.** Core (model, store, selectors, rules, registry, rollups, query,
  persistence, sync), the card-type contract and the theme tokens are plain TypeScript, DOM and CSS
  custom properties, usable from React, Vue 3, Svelte 5, Solid, Lit / Web Components (Angular
  through them) and vanilla JS (03-views, 09-architecture).
- **Reference shell stack** is fixed: Vite, React 18, TypeScript, Tailwind 3, lucide-react;
  implementation details of that shell and the built-in types, not of the contract.

## 2 Glossary

| Term | Meaning |
| --- | --- |
| Card | Node of the workspace tree: id, title, type, type-owned JSON `data`, capabilities, meta stamps, ordered children (01-model §1). |
| Root | The single top card, id `"root"`; never deleted, moved or zoomed out of. |
| Workspace | One tree with its UI state and audit log, in exactly one tenant (01-model §9). |
| Tenant | The account boundary: owns workspaces and has members (`member`, `admin`); locally one tenant `local` (decision 248). |
| User | The `/me` principal; belongs to tenants, holds root grants on workspaces (decision 249). |
| Card type | Registry key selecting how a card renders and what its `data` means; `CardTypeDef` (02-card-types). |
| Leaf type | A type with `leaf: true`: no children, rendered inside its parent's view and layout rows, not a tree row; still a card (decision 156). |
| Stage | The main area; renders the focused card at full size. |
| Focus | The card on the stage, `ui.focusId`; the path to it is derived, never stored. |
| Size | `icon`, `thumbnail` or `full`; derived from depth relative to the focus. |
| Display number | Dotted position (`1.2.3`), recomputed on render; display only. |
| Meta | `createdAt`, `createdBy`, `updatedAt`, `updatedBy` plus id, title, type, number, capabilities, lock (decision 150). |
| Summary | Small serialisable object a type computes from its data, children's summaries, referenced summaries and `now`; all a non-focused card exposes (02-card-types). |
| Fact | A summary's machine-readable value: any JSON, including references (decision 148). |
| Rollup | A parent's summary aggregating its children's (04-facts-query). |
| Path context | Ancestor ids, titles, types and type-selected data given to a card as `ctx.path`. |
| Reference | `{ ref: CardId }` in data or facts; follows moves, resolves `ok`, `inBin`, `missing` or `noAccess` (decision 151). |
| Function reference | `{ fn, args }` in data, facts or filters naming a registered pure function (decision 160). |
| Link card | Built-in `link` type: a placed shortcut holding one reference. |
| Bin | Holder of removed cards with their origin: the trash (root's) or an archive (owned by an `archive: true` card) (decision 159). |
| Lock | A type's `locked(data, summary)` making a card, or its subtree, read-only to every caller (decision 158). |
| Private path | A JSON Pointer into a type's data visible only from a grant level (decision 165). |
| Layout | How a set of cards renders: `grid`, `icons`, `list`, `table`, `board`, `calendar`, `timeline`, `tabs` (decisions 154, 209, 245). |
| Saved view | A `query` card persisting filters, sort, group, layout and columns (decision 155). |
| Runtime fields | A field schema a card applies to children of a type, values in `data.fields` (decision 166). |
| Selection | Cards multi-selected in the panel or a layout; target of batch actions (decision 157). |
| Attachment | A blob stored through the contract's blob endpoints, held by a `file` leaf card (decision 164). |
| Registry | Map from type to `CardTypeDef`. |
| Card view | `mount(container, ctx) → { update, unmount }`, one per size (03-views). |
| `ctx` | Plain object the shell passes to a view: id, meta, summary, children, path, size, theme, navigation, reads; `data` / `setData` at full size only. |
| Framework adapter | `fromReact`, `fromVue`, `fromSvelte`, `fromSolid`, `fromLit`: a component as a card view. |
| Binding | Per-framework adapter turning the core store into a reactive value. |
| Core | Framework-free TypeScript in `src/core/`, no runtime dependencies. |
| Shell | Stage plus navigation panel in layout `cards` (default; panel an overlay) or `classic` (top bar, docked panel); React reference shell and Web Components shell on the same core. |
| Navigation panel | Workspace header, "Jump to…", Pinned, Recent, Cards tree. |
| Card menu | The one menu of a card's actions (`⋮`, right-click, Shift+F10, long-press). |
| Quick switcher | Ctrl/Cmd+K: jump by title, content matches, commands. |
| Command registry | `core/commands.ts`: in-process MCP-shaped tool server; every state change is a `callTool`. |
| Tool | Registry entry: name, schemas, annotations, handler; `workspace.*`, `ui.*`, `card.<type>.<action>`. |
| Caller | `ui`, `assistant`, `iframe:<cardId>` or `external`; drives scope, confirmation, audit. |
| Card action | A type's pure `run(data, args) → { data, result }`, exposed as `card.<type>.<action>`; may be `batch`. |
| History | Per-card and per-subtree change list from the audit log; restore writes a new version (decision 162). |
| Iframe app card | A card whose full view is a sandboxed iframe speaking MCP Apps; built-in `app` type and isolation mode for third-party types. |
| Assistant | Built-in `assistant` type working on its parent's subtree through the registry only. |
| Model provider | `ModelProvider.turn()`; tools always execute in the client. |
| Storage adapter | `load` / `save` / `subscribe?` / `setLive?` behind which persistence sits. |
| Backend contract | OpenAPI 3.1 + AsyncAPI 3 files in `contract/` any backend implements. |
| Capability level | L0 Document … L5 Blobs: the contract subset a backend implements (`GET /capabilities`). |
| Card record | Flat wire form of one card, `{ id, parentId, orderKey, …, rev }`. |

## 3 Principles

1. The framework ships generic primitives only: an item is generic over all card types and
   domains, or is a contract, provision or API (decision 110).
2. Everything is a card: root, trash, assistant, saved views, comments and line items (leaf
   cards). Hierarchy is nesting.
3. Every state change is a command-registry tool call; the reducer is the only transition and is
   pure (01-model §3).
4. Repurpose before adding: boards and tables are layouts of cards, archive is trash logic bound to
   an entity, link cards are references.
5. Anything JSON can express is allowed in data, facts and filters. No numeric-only or similar
   restrictions, no speculative volume limits.
6. Rules apply to operations, never to stored state; a backend enforces the same rules by
   importing core's pure functions.
7. Cards and shell talk through the store, `ctx` and DOM events, never a framework context.

## 4 Developer-owned

The framework provides none of these; the application developer builds them on its primitives
(decision 170):

- domain rules, state machines and approvals beyond locks; automation logic;
- numbering and sequential keys (`WEB-12`);
- multi-currency maths, effective dating, dedupe;
- import parsing, email, PDF, delivery providers (email, SMS, push, chat);
- permission policy beyond subtree grants; custom roles; server-side rule enforcement;
- scale: card counts, result sizes, partial loading, server-side query (storage adapter, backend);
- live external data (an adapter or the backend);
- backend technology, accounts, sign-up, sign-in and user management.

## 5 Scope

In: the card tree and its rules, the registry and built-in types, the view contract and adapters,
layouts, selection and batch actions, facts, references and query, saved views, locks, bins,
history, attachments, private paths, the command registry, the shells, persistence, the backend
contract with sync and sharing, the assistant plumbing, multiple workspaces per mount, tenants and
their members.

Out:

- Co-editing inside one card's `data` (conflicts resolve per card field); redo.
- Multi-parent cards; rendering another card's full view inside a card (embeds render tiles,
  decision 168).
- Floating, tiled or split windows; free / grid desktop modes.
- Merge import, subtree import and export (query results export, decision 167).
- AI beyond 07-commands and 08-assistant: agents acting without a user turn (a type's `onWake`
  action runs when a summary's `wakeAt` passes, decision 163), server-side execution of
  `card.<type>.*` tools, fine-tuning, voice.
- Third-party code in the shell's realm: third-party card types run only as iframe cards.
- Navigation panel rows as drag sources or drop targets; bottom tab bar, on-screen previous /
  next sibling buttons.
- Across workspaces: moving, copying, referencing and searching; background live sync of inactive
  workspaces. Above tenants: teams, billing, plans, SSO and branding (applications, decision 248).
- New runtime dependencies (router, state library, UI kit); Vitest is dev-only (decision 109).
- Angular and Preact in `chlorofil-os`, any framework as a runtime dependency (Vue, Svelte, Solid,
  Lit are dev dependencies; decisions 88, 147); an Angular adapter; server-side rendering of
  card views.

## 6 Domain fit

Which of the decisions 148–168 each domain relies on; the rest of each domain is the developer's
(§4).

| Domain | Needs |
| --- | --- |
| Project management | 148, 149, 151, 152, 154 board / timeline, 155, 156 comments and checklists, 157, 158 closed projects, 159 archive, 161, 163 overdue, 166 |
| CRM / finance | 148, 149, 150, 151 contacts, 152 totals across references, 154 table, 155 pipelines, 156 line items, 158 posted invoices, 160, 162, 165 margins, 167 CSV |
| HR / payroll | 151, 153 ancestor scope, 158 closed periods, 159, 162, 163, 164 documents, 165 salaries, 166, 167 |
| Helpdesk | 149, 150, 155 queues, 156 replies, 157 bulk assign, 161 badges, 163 SLA `wakeAt`, 164, 168 mentions |
| Docs / knowledge base | 151 backlinks, 156, 159, 162 history and restore, 164 files, 168 embeds and mentions |
| Database apps | 148, 149, 150, 154 table / calendar, 155, 157, 160 computed values, 166 fields, 167 export |

## 7 Status

The phases the framework was built in and their suites: [plan/README.md](../plan/README.md).
