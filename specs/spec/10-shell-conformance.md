# 10 Shell conformance

Decisions 222, 227, 228, 240. What a ChloroFilOS shell must offer and expose: the features of
[05-shell](05-shell.md) per shell (§2) and the DOM contract the e2e suites in
`chlorofil-os/test/e2e/` query (§3), which adds no behaviour to 05-shell. A shell conforms when the
one set of suites passes on its host page (§1). Layering and mounts:
[09-architecture §5](09-architecture.md).

## 1 Shells and host pages

| Shell | Code | Host page (dev server path) | State |
| --- | --- | --- | --- |
| `react` | `src/shell/`, `src/components/` | `/` (`index.html`, `src/main.tsx`) | reference |
| `wc` | `src/elements/` | `/test/e2e/fixtures/host/elements.html` | full |
| `vue` | `src/shells/vue/` | `/test/e2e/fixtures/host/vue.html` (`test/e2e/fixtures/host/vue.ts`) | full |
| `svelte` | `src/shells/svelte/` | `/test/e2e/fixtures/host/svelte.html` (`test/e2e/fixtures/host/svelte.ts`) | full (decision 240) |
| `solid` | `src/shells/solid/` | `/test/e2e/fixtures/host/solid.html` (`test/e2e/fixtures/host/solid.ts`) | full (decisions 241, 242) |
| `lit` | `src/shells/lit/` | `/test/e2e/fixtures/host/lit.html` (`test/e2e/fixtures/host/lit.ts`) | full (decision 242) |
| `wc-react`, `wc-vue`, `wc-svelte`, `wc-solid`, `wc-lit` | `src/elements/` through `src/wrappers/<framework>.ts` (09-architecture §5.5) | `/test/e2e/fixtures/host/wrappers/<framework>.html` | the `wc` shell in a wrapper (decisions 238, 280) |

A host page is what a suite opens, by shell name: `chlorofil-os/test/e2e/hosts.mjs` is the registry
(name → page path, page file, mount entry; decision 228) and a shell is registered there with its
host page. Every host page:

1. mounts one shell filling the viewport, on `<html class="dark h-full …">` and `<body>` as
   05-shell §9 gives them, the theme class set before first paint;
2. reads the dev-build URL parameters of `src/devParams.ts` (`?reset`, `?workspace`, `?maxLoaded`,
   `?rootTypes`, `?flags`, `?chrome`, `?motion`, `?tiles`, `?confirm`, `?webmcpTools`, `?strings`,
   `?locale`, `?dock`; `docs/dev-reference.md`) and passes them to the mount as the same options;
3. uses the storage keys of 06-persistence-sync §1.4 (`chlorofil:tenant:*`,
   `chlorofil:workspace:<id>`, `chlorofil:audit:<id>`, `chlorofil:device`) and `chlorofil:cache`,
   `chlorofil:problem`, so a suite seeds `localStorage` before the first script runs;
4. registers the e2e fixture types of `test/e2e/fixtures/host/` (`probe`, the demo counters, `tally`)
   beside the built-ins;
5. exposes the mount to in-page test code: the command registry (calls run as caller `ui`), the
   registration functions and the assistant's stub provider. `react` gives
   `window.__chlorofil` (`registry`, `workspaces`, `registerCardType`, `registerFunction`,
   `setFunctionPolicy`, `mount`, `assistant.useStub`), `wc` gives the element's `commands`,
   `store`, `options` and `focusCard` plus `window.__chlorofil.assistant`. A native shell's host
   page gives `window.__chlorofil` as `react` does.

Suites that open the `wc` host page by default, through the registry (`hostPage("wc")`; others run
on `react` unless `E2E_SHELL` names a host): the four `backend-*`, `trash`, `activity-bin`,
`lifecycle`, `history-backend`, `canvas`, `dock-tabs`, `drag-drop`, `files-blobs`, `highlight`,
`icons-layout`, `layouts-selection`, `motion`, `motion-scale`, `multi-workspace`, `panel-resize`,
`placement-rules`, `read-provision`, `shell-fixes`, `shortcuts-card`, `small-gaps`, `tabs-layout`,
`tenancy`, `tile-preview`, `tile-shapes`, `tiles`, `tiles-responsive`, `tool-approvals`,
`tool-registry`, `top-layer`, `ui-defects`, `ui-polish`, `view-ui`, `walkthrough`, the three
`web-components*`.

The shell-generic suites (`E2E_SUITES=shell-suites`) run on the hosts `E2E_SHELL=<name>[,<name>…]`
names, any registered shell (others are refused); unset, each keeps its default (`react`, or `react`
and `wc`). A suite whose default hosts leave `wc` out reaches it through the harness
(`test/e2e/wcBridge.mjs`): its in-page DOM reads walk the open shadow roots and slots as drawn, and
`window.__chlorofil` is made from the element's `commands` and `store` (rule 5). CI also runs them
with `E2E_SHELL=wc`, `vue`, `svelte`, `solid` and `lit`:
`assistant-composer`, `assistant-dock`, `canvas`, `card-toolbar`, `card-types`, `core-performance`,
`dock`, `dock-tabs`, `drag-drop`, `highlight`, `icons-layout`, `layouts-selection`, `motion`,
`motion-scale`, `move-copy-link-export`, `naming-search-palette`, `navigation`, `panel-resize`,
`placement-rules`, `shell-basics`, `shell-fixes`, `shortcuts-card`, `small-gaps`, `styling-tokens`,
`tabs-layout`, `tenancy`, `theme`, `tile-preview`, `tile-shapes`, `tiles`, `tiles-responsive`,
`tool-approvals`, `top-layer`, `ui-defects`, `ui-polish`, `view-ui`, and `multi-workspace`'s M5
checks (U3; its other checks stay on `react` and `wc`). Checks of the React mount API, the backend
builds and the `wc` element API stay on their host.

## 2 Feature × shell matrix

Rows are the sections of 05-shell. `yes`: implemented, at full parity; no row is optional. Suites:
the ones whose checks touch the feature (name without `-criteria`); `*` marks a suite that also
opens the `wc` host page; `web-components` stands for the three `web-components*` suites. A native
shell's column (decisions 237, 240, 241, 242) is proved by the shared suites and
`<shell>-shell-criteria` on CI with `E2E_SHELL=<shell>`.

| 05-shell | Feature | React | WC | Vue | Svelte | Solid | Lit | Suites |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| §1.1 | Single stage, root rules | yes | yes | yes | yes | yes | yes | shell-basics, web-components\* |
| §1.2 | Layouts `cards` / `classic`, option `layout`, `chrome`, `strings`, `locale` | yes | yes | yes | yes | yes | yes | shell-basics, shell-customisation, navigation, web-components\* |
| §1.3 | Workspace menu, save-failure banner, Manage workspaces, tenants, members, empty tenant | yes | yes | yes | yes | yes | yes | navigation, shell-basics, theme, multi-workspace\*, tenancy\*, web-components\* |
| §1.4 | Dock: slot, placeholder tile, resize, drop targets | yes | yes (`<chlorofil-card dock>`) | yes | yes | yes | yes | dock, assistant-dock, tiles\*, web-components\* |
| §1.5 | Page holds: indicator, leave guard | yes | yes | yes | yes | yes | yes | view-ui\* |
| §1.6 | Tile spans, shapes and breakpoints, option `tiles`, resize handle and keys | yes | yes | yes | yes | yes | yes | tiles\*, tile-shapes\*, tiles-responsive\* |
| §1.7 | Canvas layout: placed tiles, move handle and keys | yes | yes | yes | yes | yes | yes | canvas\* |
| §2.1 | Zoom in and out, focus after | yes | yes | yes | yes | yes | yes | shell-basics, navigation, motion\*, motion-scale\*, web-components\* |
| §2.2 | Breadcrumb: crumb menus, `…`, widths, forward trail, spring-loaded crumbs | yes | yes | yes | yes | yes | yes | navigation, ui-polish\*, placement-rules\*, web-components\* |
| §2.3 | Navigation panel: modes, peek, sections, tree, pins, selection, width | yes | yes | yes | yes | yes | yes | navigation, panel-resize\*, ui-defects\*, ui-polish\*, web-components\* |
| §2.4, §2.6, §6.2 | Key ownership, navigation keys, keyboard map | yes | yes | yes | yes | yes | yes | navigation, card-toolbar, shell-fixes\*, web-components\* |
| §2.5 | Deep links and history (`createHashSync`) | yes | yes | yes | yes | yes | yes | shell-basics, navigation, multi-workspace\*, web-components\* |
| §2.7, §7 | Quick switcher and command palette | yes | yes | yes | yes | yes | yes | navigation, naming-search-palette, web-components\* |
| §2.8 | Narrow widths and touch | yes | yes | yes | yes | yes | yes | navigation, web-components\* |
| §2.9 | Recent cards | yes | yes | yes | yes | yes | yes | navigation |
| §2.10 | Leaf cards: reveal, rows | yes | yes | yes | yes | yes | yes | layouts-selection\* |
| §3.1 | Card menu, every entry point, Size submenu | yes | yes | yes | yes | yes | yes | navigation, tiles\*, top-layer\*, web-components\* |
| §3.2 | Menus (APG menu button, submenus, focus after close) | yes | yes | yes | yes | yes | yes | navigation, top-layer\*, highlight\* |
| §4.1 | Toolbar per size, `chrome` switches | yes | yes | yes | yes | yes | yes | card-toolbar, shell-customisation, top-layer\*, web-components\* |
| §4.2 | Add: Plus, type menu, link picker, file | yes | yes | yes | yes | yes | yes | card-toolbar, card-types, files-blobs\*, web-components\* |
| §4.3 | Rename in place, F2 | yes | yes | yes | yes | yes | yes | card-toolbar, navigation, web-components\* |
| §4.4 | Settings dialog, layout picker, tile preview | yes | yes | yes | yes | yes | yes | card-types, layouts-selection\*, tile-preview\*, ui-defects\* |
| §4.5 | Move: drag, keys, picker Move / Copy | yes | yes | yes | yes | yes | yes | move-copy-link-export, placement-rules\*, drag-drop\* |
| §4.6 | Delete, trash view and layouts, permanent delete, purge | yes | yes | yes | yes | yes | yes | trash\*, web-components\* |
| §4.7 | Archive, the owner's archive list | yes | yes, no own list component (an owner type renders `ctx.bin`) | yes | yes | yes | yes | lifecycle\* |
| §4.8 | Open and Zoom out refusals | yes | yes | yes | yes | yes | yes | card-types, tool-registry\* |
| §4.9 | Copy and duplicate | yes | yes | yes | yes | yes | yes | move-copy-link-export, placement-rules\* |
| §4.10 | Selection and bulk actions | yes | yes | yes | yes | yes | yes | layouts-selection\*, icons-layout\* |
| §4.11 | Type entries and badges | yes | yes | yes | yes | yes | yes | layouts-selection\*, web-components\* |
| §5.1 | Notices: toast stack over dialogs, actions | yes | yes | yes | yes | yes | yes | small-gaps\*, top-layer\*, ui-defects\*, web-components\* |
| §5.2 | Activity card feed (`ctx.activity`) | yes | yes | yes | yes | yes | yes | activity-bin\*, small-gaps\*, backend-notify\* |
| §5.3 | Inbox, notification settings, watches | yes | yes | yes | yes | yes | yes | backend-notify\*, backend-watch\* |
| §5.4 | Shortcuts card, `ui.shortcuts.open` | yes | yes | yes | yes | yes | yes | shortcuts-card\*, small-gaps\* |
| §5.5 | Debug card and overlays | yes | yes | yes | yes | yes | yes | card-toolbar |
| §5.6, 07 §4.1 | Tool approvals: `remember` dialog buttons (`Allow for this session`, `Always allow`) and `approvals` card (`ui.approvals.open`) | yes | yes | yes | yes | yes | yes | tool-approvals\* |
| §6.1 | Structure, live region | yes | yes | yes | yes | yes | yes | navigation, shell-fixes\*, top-layer\* |
| §6.3 | Theme class, motion scale, card moves and exits | yes | yes | yes | yes | yes | yes | theme, motion\*, motion-scale\*, styling-tokens |
| §6.4 | Tooltips (`installTooltips`) | yes | yes | yes | yes | yes | yes | view-ui\*, shell-fixes\*, styling-tokens |
| §8, §9 | Theme tokens, styling rules, the classes of `shell-common/classes.ts` | yes | yes (shadow-root stylesheet, 09-architecture §5.4) | yes | yes | yes | yes | styling-tokens, theme, contrast |
| §10 | Rendering limits | yes | yes | yes | yes | yes | yes | core-performance, shell-basics |
| §11 | Shell strings, plural blocks | yes | yes | yes | yes | yes | yes | shell-customisation, shell-fixes\* |
| 03-views §3 | The layouts and layout selection | yes | yes | yes | yes | yes | yes | layouts-selection\*, icons-layout\*, tiles\* |
| 03-views §4 | Drag and drop, reorder line, snap-back | yes | yes | yes | yes | yes | yes | drag-drop\*, motion\*, dock |

Not shell work, so not rows: card views and the built-in types (`builtins/`, framework-free,
mounted by every shell through the view contract, 03-views §1), the command registry, persistence,
sync, the assistant loop.

## 3 DOM contract

What a suite may query in any shell. Names are exact; an attribute without a value column is present
and empty. A bare `§n` in the tables is a section of 05-shell. Words come from `ShellStrings`
defaults (05-shell §11, key in brackets); a suite that overrides `strings` expects the override.

### 3.1 Reach

- The shell renders in the light DOM under its root, or in **open** shadow roots (`wc`: the
  `<chlorofil-workspace>` shadow root and each `<chlorofil-card>` inside it). Never a closed root:
  suites use Playwright CSS and role locators, which pierce open roots, and in-page reads walk
  `shadowRoot`s.
- Top-layer surfaces (dialogs, menus, toasts, tooltip, drag and resize outlines) are in the shell's
  own tree, not appended to another document.
- One workspace root per mount: `<div data-chlorofil-workspace>` (`react`, native shells) or
  `<chlorofil-workspace>`. The outbound events of 09-architecture §6 are dispatched on it
  (`chlorofil-focus-change`, `-theme-change`, `-save-error`, `-sync-status`, `-tool-called`,
  `-workspace-change`); the inbound ones bubble to it (`chlorofil-navigate`, `-zoom-out`,
  `-set-data`, `-add-child`).

### 3.2 Document and frame

| Hook | On | Value / meaning |
| --- | --- | --- |
| `html.dark` | `<html>` | dark theme in effect (05-shell §6.3) |
| `data-save-failed` | `<html>` | while the save-failure banner shows (§1.3) |
| `data-shell-layout` | the shell frame | `cards` \| `classic`, the layout in effect |
| `<main data-chlorofil-card="<id>">` | the stage | exactly one visible `<main>`; its id is the focused card; `aria-labelledby` the stage H1 |
| `#chlorofil-stage-title` | stage H1 | the editable title; focus target after a zoom |
| `data-stage-body` | stage body | the scrolling body under the title bar |
| `<header>` | `classic` top bar | absent in `cards` |
| `role="alert"` | save-failure banner | text `notSaved` |
| `role="status"` + `data-page-hold` | page-hold strip | newest reason (§1.5) |
| `role="status"` | size warning, failed cache write | `sizeWarning` (05-shell §10), `cacheFailed` (06-persistence-sync §1.3) |
| `aria-live="polite"` region | once per shell | the announcements of §6.1 |
| `--chlorofil-tile-column`, `-row`, `-gap`, `--chlorofil-motion-scale`, `--chlorofil-drag-opacity`, `--chlorofil-drag-source-opacity` | workspace root (inline) | only when the matching option is given (§1.6, §4.1, §6.3) |
| `--chlorofil-desktop`, `--chlorofil-font-sans`, `--chlorofil-font-mono` | read with fallback | §8 |

### 3.3 Card frames and views

| Hook | On | Value / meaning |
| --- | --- | --- |
| `data-chlorofil-card` | the shell's frame around a card (stage `<main>`, thumbnail `<article>`, icon tile) and the view container | card id; the owner of inbound events |
| `data-size` | view containers only | `icon` \| `thumbnail` \| `full` |
| `data-docked-card`, `data-dock-position` | the dock's frame | docked card id; `side` \| `bottom` (§1.4) |
| `data-dock-focus` | inside the dock | the element focus goes to on opening the docked card |
| `data-dock-resize` | dock `separator` handle | `aria-valuenow` / `-min` / `-max`, `aria-orientation` |
| `data-docked-tile` | the docked card's placeholder tile | |
| `data-tile-title` | a thumbnail's title box | click to rename (`clickToRename`) |
| `data-tile-size`, `data-tile-span` | a tile | its size class; its resolved span |
| `data-tile-shape` | a tile | `rect` \| `circle` \| `pill` \| `hexagon` (§1.6.1) |
| `data-tile-breakpoint` | a tile grid, with the option's `breakpoints`; a tile off `base` | the active breakpoint's name, on the grid also `base` (§1.6.2) |
| `data-tile-count` | a thumbnail bar | rollup count |
| `data-tile-grid` | each tile grid | with `data-fit` (`row` \| `none`) |
| `data-tile-resize`, `data-tile-resize-outline` | resize handle (`role="slider"`, `aria-valuetext`); top-layer outline | §1.6 |
| `data-inline-tile` | a tile drawn inside a view | not a motion scope |
| `data-child-preview` | a thumbnail's preview | `list` \| `table` (icons: absent) |
| `data-icon-open` | decorative open glyph | `chrome.openGlyph`, `aria-hidden` |
| `data-card-number` | `NumberBadge` | text = hierarchical number |
| `data-card-uuid` | UUID line under the full title | `chrome.cardIdLine` |
| `data-summary-badge` | summary badge | text in `title` and the tile's name (§4.11) |
| `data-type-entry` | toolbar type entry | tool name |
| `data-card-menu-button` | a card's `⋮` | card id; `aria-haspopup="menu"`, `aria-expanded` |
| `data-recommended-actions` | suggested-actions group | `strip` \| `empty` (its placement) |
| `data-selected` | a selected tile | `"true"` |
| `data-dragging` | the tile left in place during a drag | |
| `data-card-exit` | the leaving tile's inert copy | `aria-hidden` (§6.3) |
| `data-drag-return` | the snap-back copy of a cancelled drag | |
| `data-reorder-line` | the reorder line | with `data-card`, `data-side`, `data-orientation` |
| `data-zoom-swap` | chrome swapped in one frame during a zoom | decision 226 |
| `data-chlorofil-tip` | any element | tooltip text; shown in `#chlorofil-tooltip` (`role="tooltip"`), named by `aria-describedby` while shown (§6.4) |
| `data-chlorofil-app` | an app card's iframe host | core `appHost` |

`wc` also has `<chlorofil-card card-id="<id>" size="full|thumbnail">` around each card
(09-architecture §5.3); suites of other shells do not rely on it.

### 3.4 Panel, tree, breadcrumb

| Hook | On | Value / meaning |
| --- | --- | --- |
| `#chlorofil-nav-panel` | the panel `<nav>` | `aria-label` `workspaceNav` ("Workspace"); `aria-controls` target of the toggle; `inert` when a closed overlay |
| `data-panel-mode` | the panel | `docked` \| `overlay` |
| `data-peek` | the panel | while hover-peeking |
| `data-panel-scrim` | the narrow sheet's scrim | |
| `data-panel-resize` | panel `separator` handle | `aria-valuenow` / `-min` / `-max` |
| `#chlorofil-nav-pinned`, `#chlorofil-nav-recent`, `#chlorofil-nav-cards` | the three trees | `role="tree"`, names `pinnedSection`, `recentSection`, `cardsSection`; their headings are disclosures (`aria-expanded`, `aria-controls`) |
| `data-tree-id` | a tree row (`role="treeitem"`) | card id; `aria-level`, `aria-setsize`, `aria-posinset`, `aria-expanded`, `aria-selected`, `aria-current="page"` on the focused card |
| `data-tree-chevron` | a row's chevron | outside the tab order |
| `<nav aria-label="Card path">` | breadcrumb | `cardPath`; an `<ol>` |
| `data-crumb` | each crumb | ancestors are buttons; the current one has `aria-current="page"` |
| button "Cards in {title}" | crumb separator | `cardsIn`; opens `role="menu"` of the same name, the path item `aria-current="true"` |
| button "Show hidden path" | `…` | `showHiddenPath`; menu `hiddenPath` |

### 3.5 Menus, dialogs, pickers

| Hook | On | Value / meaning |
| --- | --- | --- |
| `role="menu"` + `data-menu-popup` | every menu popup | named by its opener's wording; `#chlorofil-card-menu` for the card menu |
| `data-exit-copy` | a closing overlay's fading copy | checks for open overlays skip it |
| `data-menu-item` + `data-label` | every menu item | `data-label` = its label; role `menuitem` \| `menuitemradio` \| `menuitemcheckbox`; `aria-checked`, `aria-disabled`, `aria-keyshortcuts`, `aria-haspopup` + `aria-expanded` on a submenu item |
| `<dialog>` / `role="dialog"` | every modal | native `<dialog>` in the top layer (decision 184), named by its title; `alertdialog` for confirmations that are one |
| `data-dialog` | a dialog built by shell-common `dialog.ts` | its name, e.g. `settings`, `workspaces`, `reset-data` |
| `data-dialog-confirm` | a dialog's confirming button | |
| `data-confirm-answer` | tool confirmation dialog buttons | `"once"` (Allow), `"session"` (Allow for this session), `"always"` (Always allow); last two only when `remember` (decision 265) |
| `data-sheet` | a sheet dialog's body | the sheet's name: `inbox`, `notifications`, `history` |
| `data-picker-id`, `data-picker-reason` | Move / Copy / link picker row; its inline refusal | card id; rows are `role="option"` in a `listbox`, filter `combobox` "Filter cards" (`pickerFilter`), mode `radiogroup` Move / Copy |
| switcher | `dialog` "Jump to card" | input `role="combobox"` with `aria-activedescendant`; results `role="option"` in a `listbox` |
| `data-settings-uuid` | Settings UUID row | |
| `data-field`, `data-field-error`, `data-fields-form` | generated form fields | field name; error text; card id (`aria-invalid`, `aria-describedby`) |
| `data-history-entry`, `data-history-restore`, `data-history-subtree` | History dialog | entry id; Restore button; subtree switch |
| `data-workspace-row` | Manage workspaces row | workspace id |
| `data-workspaces-tab` | Manage workspaces `role="tab"` (decision 318) | `workspaces` \| `members`; present only while Members is offered |
| `data-tenant-picker` | the tenant `select` heading Manage workspaces and the empty state (decision 317) | more than one tenant only; options are tenant names, the value the tenant id |
| `data-members-panel` | the Members tab's panel | the scope shown: `workspace` \| `tenant` |
| `data-member-scope` | the scope `select` "Members of" | tenant `admin` only |
| `data-member-row` | one member | the member's user id (an email for an invite without an account) |
| `data-member-role` | a row's role `select`, named "Role of {name}" (`memberRoleOf`) | `disabled`, the reason in `title`, when read-only or inherited |
| `data-member-remove` | a row's Remove button, named "Remove {name}" (`memberRemoveOf`) | |
| `data-member-invite` | the invite `form`: email field (`memberInviteEmail`), role `select` (`memberInviteRole`), Invite | |
| `data-member-error` | the inline refusal, `role="alert"` | its text (`membersLastOwner`, `membersLastAdmin`, …) |
| `data-empty-tenant` | the empty state dialog (decision 319) | the active tenant's id |

A refused control is `aria-disabled="true"`, still focusable, its reason in `aria-description` and
the tooltip (05-shell intro, decision 67).

### 3.6 Layouts and selection

| Hook | On | Value / meaning |
| --- | --- | --- |
| `data-layout` + `data-layout-count` | a card's layout root | `grid` \| `icons` \| `list` \| `table` \| `tabs` \| `board` \| `calendar` \| `timeline` \| `canvas`; item count |
| `data-layout-icons` | the Icons layout's cell grid | |
| `data-layout-item` | every layout item (row, cell, board card, calendar item, timeline bar) | card id; `aria-selected` when selectable |
| `data-layout-group` | a group section | group key |
| `data-leaf` | a row of a leaf card | |
| `data-query-item` | a row that is a query match | |
| `data-cell` | a table cell | column key |
| `data-lane` | a board lane | lane key |
| `data-layout-calendar`, `data-day`, `data-today`, `data-day-more` | calendar | month; ISO day; `"true"`; overflow count |
| `data-layout-timeline` | timeline root | |
| `data-canvas` | the canvas's grid (§1.7) | also a `data-tile-grid` |
| `data-canvas-item` | a canvas tile's frame | card id; its cell in `data-canvas-x`, `data-canvas-y`, its stacking in `data-canvas-z`; `data-canvas-auto` while auto-placed; `data-moving="true"` while it moves |
| `data-canvas-move` | a canvas tile's move handle | card id |
| `data-bulk-bar`, `data-bulk` | bulk toolbar (`role="toolbar"`, `bulkActions` "Selected cards"); its buttons | action key |
| `data-layout-tabs` | the `tabs` layout root | value `tabs` in `data-layout` too |
| `role="tablist"` + `data-tab-strip` | the tab strip | `aria-orientation="horizontal"`; the "+N" menu button `data-tab-more` (count) inside |
| `role="tab"` + `data-card-id` | each tab tile | the shown card's id (the dock: target X; the stage: the child); `data-layout-item` = the child (the dock: the link); `aria-selected` on the active, `aria-controls` → the panel; close button `data-tab-close` |
| `role="tabpanel"` + `data-tab-panel` | the active child's view | card id; `aria-labelledby` → its tab |
| `data-bin-tile`, `data-bin-facts`, `data-bin-fact` | a bin item in a layout; its caption; a bin column cell | card id; —; column |

### 3.7 Notices and notifications

| Hook | On | Value / meaning |
| --- | --- | --- |
| `data-toast-stack` | the stack (`<section aria-live="polite">`) | |
| `data-chlorofil-toast` + `data-level` | a toast | notice id; `info` \| `success` \| `warning` \| `error` (`role="alert"` on `error`) |
| `data-toast-action` | a toast's action button | |
| `data-inbox-button`, `data-inbox-count` | the bell; its count | unread count |
| `data-notification`, `data-kind`, `data-unread`, `data-notification-read` | an inbox row; Mark read | id; kind |
| `data-section` | notification-settings sections | `channels`, `workspace-channels` |
| `data-channel`, `data-channel-kind`, `data-channel-off`, `data-channel-edit`, `data-edit-channel`, `data-channel-enabled`, `data-channel-save`, `data-add-channel`, `data-connect` | channel rows and their form | channel id; connector kind |
| `data-pref-kind`, `data-pref-channel`, `data-save-preferences`, `data-push-enable`, `data-settings-status` | preferences matrix, push, status line (`aria-live`) | |
| `data-watch`, `data-watch-subtree`, `data-watch-inaccessible`, `data-watch-stop` | Watching list rows | card id |

### 3.8 Built-in views

Emitted by `builtins/`, the same nodes in every shell; a shell passes these by mounting the views:
`data-container-summary`, `data-layout-picker`, `data-layout-setting`, `data-preview-picker`,
`data-grid-number-problem`, `data-lane-editor`, `data-lane-row`, `data-lane-new`, `data-lane-add`,
`data-column-editor`, `data-column-row`, `data-column-new`, `data-column-add`, `data-note-lines`,
`data-trash-item`, `data-link-path`, `data-query-view`, `data-file-download`, `data-file-replace`,
`data-activity-tile`, `data-activity-list`, `data-activity-entry`, `data-activity-card`,
`data-activity-undo`, `data-actor`, `data-shortcuts-tile`, `data-shortcuts-list`,
`data-shortcuts-more`, `data-shortcut-group`, `data-shortcut-row`, `data-shortcut`,
`data-single-keys`, `data-approvals-tile`, `data-approvals-view`, `data-approvals-empty`,
`data-approvals-group`, `data-approval-key`, `data-approval-scope`, `data-approval-revoke`,
`data-chlorofil-assistant`, `data-assistant-item`, `data-assistant-thinking`,
`data-assistant-hint`, `data-notice`, `data-tool`, `data-status`, `data-target`,
`data-a2ui-surface`, `data-a2ui-id`.

### 3.9 Roles and accessible names

Accessible names the suites locate by (role, default wording, strings key):

| Role | Names |
| --- | --- |
| `button` | "Card actions" (`cardActions`), "Workspace menu" / "Workspace menu: {title}" (`workspaceMenu`, `workspaceMenuOf`), "Add card" / "Add {type}" (`addCard`, `addType`), "Open" and "Open {number} {title}" on an icon tile (`open`), "Zoom out" (`zoomOut`), "Share" (`share`), "Show / Hide navigation panel" (`showPanel`, `hidePanel`), "Keep panel open" (`keepPanelOpen`), "Jump to…" (the panel's, named by its text `jumpShort`, 05-shell §2.3), "Jump to card" (the `classic` top bar's icon button, `jumpLabel`), "Undock" / "Show in dock" (`undock`, `showInDock`), "Switch to dark / light theme" (`switchToDark`, `switchToLight`), "Copy card ID" (`copyId`), "Cancel", "Close", "Delete", "Allow", "Allow for this session" (`allowSession`), "Always allow" (`allowAlways`), "Revoke" (`approvalsRevoke`), "Reset", "Reload", "Undo", "Restore", "Delete permanently", "Empty trash", "Import", "Export", "Replace", "Add note", "Link to existing card…", "New workspace…", "Delete workspace" |
| `menu` | "Add card", "Workspace menu", "Actions for {title}" (`cardMenuOf`), "Actions for {n} cards" (`bulkMenuOf`), "Cards in {title}", "Hidden path", "Size of {title}" |
| `menuitem` | "Open", "Rename", "Pin to panel", "Dock to side", "Undock", "Copy link", "Share…", "Copy card ID", "Watch", "Stop watching", "Move to…", "Duplicate", "Archive", "History", "Settings", "Restore", "Delete", "Jump to card…", "Templates", "Tool approvals" (`approvalsTitle`), "Export", "Export as Markdown", "Import…", "New workspace…", "Manage workspaces…", each addable type's label |
| `menuitemradio` | Theme "Dark", "Light", "System"; Layout "Cards", "Classic"; one per workspace; one per Size preset |
| `menuitemcheckbox` | "Assistant" |
| `dialog` | "Jump to card", "Delete card?", "Empty the trash?", "Settings: {title}", "Move “{title}” to…", "Link to an existing card", "Replace the workspace?", "This file cannot be imported", "Manage workspaces", "Delete workspace", "Changed elsewhere too", "Reset this card’s data?" (`resetDataTitle`) |
| `navigation` | "Workspace", "Card path" |
| `tree` | "Pinned", "Recent", "Cards" |
| `group` | "Card toolbar" (`cardToolbar`), "Suggested actions" (`suggestedActions`), "Layout", "Workspaces", "Recent", "Assistant" |
| `combobox` | the switcher input; "Filter cards" |
| `radio` | picker mode "Move", "Copy" (`pickerMove`, `pickerCopy`) |
| `textbox` | "Workspace title"; view inputs by their label ("Note text") |
| `separator` | panel and dock resize handles (`resizePanel`, `resizeDock`) |
| `slider` | "Resize {title}" (`resizeTile`) |
| `article` | a thumbnail, named by number and title |
| `heading` | stage H1; docked card H2 |

ARIA states the suites read: `aria-expanded`, `aria-controls`, `aria-haspopup`, `aria-current`
(`page` on the current crumb and tree row, `true` on a crumb menu's path item), `aria-disabled`,
`aria-description`, `aria-checked`, `aria-selected`, `aria-level` / `-setsize` / `-posinset`,
`aria-activedescendant`, `aria-keyshortcuts`, `aria-invalid`, `aria-describedby`,
`aria-labelledby`, `aria-modal`, `aria-hidden`, `aria-live`, `aria-valuenow` / `-min` / `-max` /
`-valuetext`, `aria-orientation`. Focus is part of the contract: `document.activeElement` (through
shadow roots) after each action is what 05-shell §2.1, §2.3 and §3.2 give.

### 3.10 Outside the contract

- Hooks only shell-specific checks use: `data-workspace-menu-button` (every shell's workspace menu
  button); `wc` `data-workspace-header`, `data-top-bar-action`, `data-sync-indicator`,
  `data-switcher`, `data-live-region`, `data-tool-confirm`, `data-invalid-data`,
  `data-reset-data`, and the `<chlorofil-card>` attributes. A shared check uses the role and name
  instead.
- Host-page and fixture hooks (`data-probe`, `data-tally`, `data-demo`, `data-ready`, `data-pw`,
  `data-fx*`, `data-host-*`, `data-query*` of the fixture types, `window.__*` init-script
  helpers): the host page's, §1 rule 4.
- Class names: no suite locates by a Tailwind class; looks are checked through computed styles and
  the tokens, which a shell gets from the shared sets of `shell-common/classes.ts`.
- Framework marks (`data-v-app`, hydration ids, scoped-style attributes) never land on a card's
  view container (03-views §1 rule 1) and are no hook.

A new hook is added here in the same change that makes a suite query it; a hook only one shell
needs stays in the last list.
