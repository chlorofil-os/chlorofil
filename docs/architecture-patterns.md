# Architecture patterns

The design patterns the ChloroFilOS app (`chlorofil-os/`) uses, why, and where they stop. Paths are
relative to `chlorofil-os/src/`. Entries cite files and names, not line numbers.

Patterns are listed only where they are in the code. Each entry: what it is, where, why here,
what it avoids, and when not to extend it.

## 1. Observable store with a reducer (Flux)

- **What:** one immutable state object, changed only by `dispatch(action)` through a pure reducer;
  subscribers are notified after each accepted change.
- **Where:** `createStore` (`core/store.ts`), `reducer` and the `WorkspaceAction` union
  (`core/workspace.ts`), `WorkspaceStore` type (`core/workspace.ts`); the reducer's tree edits
  in `core/tree.ts`, its checks in `core/rules.ts`, titles in `core/naming.ts`. The reducer is
  pure: no id generation and no clock (new ids arrive in `addChild` and `copy`).
- **Why:** [01-model §3](../specs/spec/01-model.md) and [09-architecture §3](../specs/spec/09-architecture.md) require a framework-free core that any shell can drive. A reducer
  is plain TypeScript, so `src/core` stays free of React. Rejected actions return the same object
  and notify nobody, so "nothing changed" costs nothing downstream (no render, no save).
- **Avoids:** state owned by React (`useReducer` or context), which would tie persistence, hash
  sync and the key controller to React.
- **Do not extend:** no middleware, no action creators, no second store for workspace data. A
  listener that dispatches is queued, not nested (`core/store.ts`); keep it that way rather
  than adding re-entrancy rules. Side state that is not workspace data may reuse `createStore`
  (see §2).
- **Who dispatches:** only the command registry (`core/commands.ts`, through
  `ToolEnv.dispatch` in `core/tools/`) and the controllers that mirror external state into the
  store (hash sync in `core/browser/history.ts`, persistence in `core/browser/storage.ts`). The
  React binding exposes no `dispatch`; `card-toolbar-criteria` C1 greps for this. A consequence of the queued re-entrancy above: a tool called from
  inside a store listener would see its dispatch applied only after the listener pass, so it
  would look rejected and then apply unlogged. The registry therefore refuses it: a mutating
  `callTool` / `callToolSync` while `store.isDispatching()` rejects / throws `ReentrantCallError`.
  Read-only tools and `canCall` are allowed. Call tools from events, not listeners.
- **Not workspace state:** presentation state that is never persisted — the panel's
  shell-local open state and hover peek, the open card menu — lives in observable values
  (`createValue`, §2), not in the workspace store. Changing it is not a workspace mutation, so it
  does not go through the registry's dispatch; the tools that change it (`ui.panel.toggle`,
  `ui.cardMenu.open`) still run through the registry and reach it through shell hooks (§13).

## 2. Store reuse for side state

- **Save and sync status** is workspace state, not a second store: `createPersistence`
  (`core/browser/storage.ts`) dispatches `setSyncStatus` with the adapter's own status
  (`StorageAdapter.onStatus`, `HttpStorageAdapter`) or `saved` / `error` from each save; it is
  never persisted.
- **Observable value:** `createValue` (`core/store.ts`) is the store with "replace the
  value" as its only action: `{ get, set, subscribe }`. Uses: the panel's local state
  (`core/panel.ts`) and the open card menu (`shell/Shell.tsx`, read by every `⋮` through
  `useValueSelect`, `bindings/react.ts`). It reuses the store's snapshot, `===` no-op and
  listener isolation. React state would not do for either: the panel state is read synchronously
  by the key controller and the `ui.panel.toggle` handler (core, no React), and the card-menu
  state is read by up to 100 memoised tiles, which a prop or context change would all re-render.
- **Further uses:** the audit log (`createAuditLog`, `core/audit.ts`) is a store whose
  reducer appends, coalesces, limits and marks entries undone; the registry keeps a revision
  counter store for `onListChanged` and a "last finished call" store for `onToolCalled`
  (`core/commands.ts`). Each needed exactly snapshot + subscribe with isolated listener errors and
  queued re-entrancy; a hand-written listener set would repeat that code three more times. The
  "last call" store works as an event channel because its reducer returns a new object per call,
  so every call notifies.

## 3. Memoised selectors

- **What:** pure functions from state to derived data that return the same reference for the same
  input.
- **Where:** `core/selectors.ts`: per-tree index in a `WeakMap`, patched from the previous tree's
  index after an edit (`tree.ts` `updateNodes` calls `noteEdit`; the patch walks only new
  node objects and removed subtrees; entries live in layers merged or stacked over the last full
  map), with paths, display numbers, in-trash flags and home paths computed on first use (numbers
  shared while no card was added, removed or reordered); descendant counts per node,
  single-entry cache for visible tree rows.
  `childNumber` is the one rule for "1.2.3" numbering. `selectPinnedRows` /
  `selectRecentRows` share one factory (`flatRows`) with a single-entry cache per section keyed on
  `(tree, ui.pinned | ui.recent)`; Recent's 5-row limit is applied inside the cached function,
  because slicing before the call would hand it a new array every time, defeat the cache and loop
  `useSyncExternalStore`. `selectHomePath` (and `selectLocation` on it) is kept per tree index,
  built from the parent's, because the trash lists one per item; lookups (`selectSibling`) are not
  cached: they are O(siblings).
- **Why:** `useSyncExternalStore` requires a stable snapshot, and other frameworks skip work on
  `===`. Updates are path-copying and batched (`updateNodes` / `moveNode`, `core/tree.ts`: one
  walk per edit however many cards change), so caches keyed on node objects stay valid for every
  untouched subtree.
- **Avoids:** repeated tree walks in components; display numbers derived at several call sites.
- **Do not extend:** no memoisation library and no generic `createSelector`. Add a `WeakMap`
  keyed on the input object only when a selector is hot; a selector that is cheap stays plain.

## 4. Selector subscription (`watch`)

- **What:** subscribe to a slice; the callback gets `(next, previous, state)` only when the slice
  changes.
- **Where:** `watch` (`core/store.ts`); used by hash sync (`core/browser/history.ts`) and
  outbound events (`core/browser/outbound.ts`).
- **Why:** both controllers need the same compare-and-swap on a slice (`lastFocus`).
- **Do not extend:** it compares with `===`, which is correct because selectors are memoised.
  Do not add equality functions; return a memoised value instead.

## 5. Adapter for storage

- **What:** `StorageAdapter` (`load`, `save`, optional `subscribe`) hides where the workspace is
  stored.
- **Where:** interface `core/browser/storage.ts`, `localStorage` implementation,
  `PersistedState`. The debounced save loop (`createPersistence`) talks only to the
  interface.
- **Why:** [06-persistence-sync §1.1](../specs/spec/06-persistence-sync.md) names this contract. Validation (`parseWorkspace`, `core/validate.ts`)
  runs inside the adapter, so the loop only ever sees a valid workspace or `null`.
  `attempt` turns a synchronous throw into a rejection, so `save` still writes before its
  promise settles (needed for `pagehide`).
- **Avoids:** `localStorage` calls spread over the provider and the save loop.
- **Implementations:** the local adapter (`createLocalStorageAdapter`) and the backend client
  (`createHttpStorageAdapter`, `core/browser/http.ts`, [06-persistence-sync §5](../specs/spec/06-persistence-sync.md): document mode or the sync
  engine by advertised level). The optional members `replace` (an import) and `onStatus` (sync
  status) serve the HTTP adapter beyond `load` / `save` / `subscribe`.
- **Do not extend:** no adapter registry; a host passes the adapter (or `backend`) at mount.

## 6. Controller objects with disposers

- **What:** each browser concern is a function that takes the store, attaches listeners, and
  returns a disposer.
- **Where:** `createHashSync` (`core/browser/history.ts`), `createKeyController`
  (`core/browser/keys.ts`, takes the store and the registry), `createOutboundEvents`
  (`core/browser/outbound.ts`, takes `{ persistence, registry }`), `createPersistence`
  (`core/browser/storage.ts`, optional `audit`). Tool registration follows the same shape:
  `registerWorkspaceTools` / `registerUiTools` return one disposer for all their tools, so the
  shell registers the `ui.*` tools with `useEffect(() => registerUiTools(registry, …), …)`.
  Also `connectPanelViewport` (the 1024px breakpoint → `panel.setWide`) and
  `createHoverPeek` (`core/browser/panel.ts`).
- **Why:** a disposer is exactly what a React effect returns, so the shell wires each with one
  `useEffect(() => createX(store), [store])`. Nothing runs at import time; no framework needed.
- **Do not extend:** no lifecycle manager or plugin system. A new concern is a new `createX`.

## 7. Chain of responsibility for keys (Escape ownership)

- **What:** a key goes to the innermost owner first; an owner claims it with `preventDefault()`;
  the shell acts only on keys nobody claimed.
- **Where:** owners: `EditableText` (`components/ui/EditableText.tsx`), `Modal`
  (`components/ui/Modal.tsx`), every menu (`components/ui/Menu.tsx`), the panel trees
  (`components/TreePanel.tsx`; Pinned rows also own Alt+Shift+↑/↓), and the context-menu keys of
  tiles and rows (`useContextMenuTriggers`, `components/useLongPress.ts`). Last link: the shell
  key controller (`core/browser/keys.ts`), one `window` listener in bubble phase that returns on
  `defaultPrevented`. Its `KEYMAP` is data,
  `{ key | code, mod?, alt?, global?, tool, args?, when? }`: the first binding whose `when` passes
  wins (panel close before zoom out). Modifiers match exactly (Alt+↑ is not ↑; Shift is
  never part of a shell chord), punctuation matches on `event.code` ([05-shell §2.6](../specs/spec/05-shell.md): Option characters
  on macOS, non-US layouts), and `global` bindings (Ctrl/Cmd+K, `Ctrl/Cmd+\`) also act in
  editable targets. "Ctrl/Cmd" (`mod`) is Cmd on Apple platforms and Ctrl elsewhere, never
  either, and the other of the two must not be held (`isApplePlatform`, read once per controller;
  [05-shell §2.6](../specs/spec/05-shell.md)): Ctrl+K is a text-editing key in macOS fields, and Win/Super chords belong to the
  OS. Key hints and `aria-keyshortcuts` name only that platform's chord (`modKeyHint`,
  `modKeyShortcut`, `lib/dom.ts`). Guards get a `KeyContext` (`panelFloating`) from a getter the
  shell passes. A binding names
  a registry tool, not code; the controller claims the key (`preventDefault`) only
  when `checkCall(tool, args, "ui")` is true, so Escape at root, or Ctrl/Cmd+Z with nothing to undo,
  stays unclaimed. An open modal claims every Ctrl/Cmd chord on its own element
  (`stopPropagation()`, default kept so copy works), and the controller also returns while any
  `[aria-modal="true"]` is in the document, so undo never acts on the workspace behind a dialog.
- **Why:** [05-shell §2.4](../specs/spec/05-shell.md). One Escape must close an editor, a menu, a dialog or the panel, or zoom out,
  never two of these. Shift+F10 / ContextMenu are claimed on `keydown` by the element that opens
  the card menu, so the browser does not also fire `contextmenu` (Chromium shows its keyboard
  context menu as keydown's default action).
- **Avoids:** several global key listeners whose order decides behaviour.
- **Do not extend:** do not add a second global listener or a priority number. A new owner handles
  its key on its own element and calls `preventDefault()`.

## 8. Typed DOM event bridge (outbound events)

- **What:** store changes are translated into `CustomEvent`s on the workspace root element.
- **Where:** names and detail types `core/events.ts` (`WorkspaceEventMap`); dispatch
  `core/browser/outbound.ts`. `chlorofil-tool-called` forwards the registry's
  `onToolCalled` detail; arguments are never included ([09-architecture §6](../specs/spec/09-architecture.md)).
- **Why:** [09-architecture §6](../specs/spec/09-architecture.md): hosts observe the shell through the DOM, the only interface every
  framework shares. The event map ties each name to its detail type at compile time.
- **Do not extend:** this is one-way and not cancelable. It is not an event bus: nothing inside
  the app listens to these events: the shell's own reaction to a tool call (the "Undid …"
  announcement) subscribes to `registry.onToolCalled`, not to the DOM event. Inbound card → shell
  events ([09-architecture §6](../specs/spec/09-architecture.md), `core/browser/inbound.ts`) call registry tools with caller `ui`.

## 9. Layout strategy over shared parts

- **What:** the shell picks a layout body from a table keyed by `ShellLayout`; both bodies
  compose the same parts.
- **Where:** `LayoutBody` and its `BODIES` table (`shell/layouts.tsx`) with `CardsLayout` and `ClassicLayout`, both
  taking `LayoutBodyProps`. Shared parts: `Stage`, `NavPanel` and `PanelToggle`
  (`shell/NavPanel.tsx`), `WorkspaceBreadcrumb`, `WorkspaceMenu`, `SaveFailureBanner`,
  `BarSeparator`; the card menu and the quick switcher render once in `Shell`, outside the body.
  Effective layout: `selectShellLayout` (`core/selectors.ts`). One `NavPanel` serves both
  layouts; a body only decides where it sits (after the
  stage, or in the row beside it); its mode comes from `core/panel.ts` (§16).
- **Why:** [05-shell §1.2](../specs/spec/05-shell.md) has two layouts with the same controls in different places. The table is a
  `Record<ShellLayout, …>`, so adding a layout to the union fails to compile until it has a body
  and root class.
- **Avoids:** parallel `shellLayout === "cards" ? … : …` ternaries in `Shell`.
- **Do not extend:** a body only places parts. Behaviour differences belong in core selectors
  (`selectPanelOpen`) or the key map, not in the body.

## 10. Shared toolbar with a discriminated size

- **What:** one `CardToolbar` serves the thumbnail header and the full title bar; its props are a
  union on `size`.
- **Where:** `CardToolbarProps` and `CardToolbar` (`components/card/CardToolbar.tsx`); callers
  `CardThumbnail` and `CardTitleBar` (`shell/CardTitleBar.tsx`). `CardActions`
  (`components/cardActions.ts`) is the one interface a card uses to ask the shell for anything;
  the shell implements every member as a registry call with caller `ui` ([05-shell §4.1](../specs/spec/05-shell.md), [07-commands §4](../specs/spec/07-commands.md)).
  The toolbar is `[Add] | [⋮] | [Open]` / `[Add] | [Share, ⋮] | [Zoom out]`; Rename,
  Pin, Copy link and Delete are in the card menu (`components/CardMenu.tsx`). `CardActions`,
  `CardMenuRequest`, `openReason` and `CARD_MENU_ID` live in a `.ts` module so `components/card/*` export
  components only (fast refresh) and `CardMenu.tsx` imports them without a cycle.
- **Why:** [05-shell §4.1](../specs/spec/05-shell.md) fixes the toolbar groups for every size; `size` picks Open (thumbnail) or
  Zoom out (full) for the last slot. Every button's disabled state is
  the registry's `canCall` (`actions.reason(tool, args)`), so a button is never enabled for a call the
  registry would reject; Zoom out is `workspace.nav.zoomOut`, whose `canCall` knows the target. Open additionally requires
  `canResize` ([05-shell §4.8](../specs/spec/05-shell.md)), because `workspace.nav.focus` must accept the root for the tree and
  breadcrumb. `actions.reason` returns the `checkCall` refusal worded by `refusalText` (§21), or
  `null`: a disabled
  control is `aria-disabled` (still a Tab stop, clicks and keys do nothing) and shows the string
  as tooltip and `aria-description` (IconButton and MenuEntry
  `disabledReason`). Only Open's `canResize` reason is not a `canCall` string, because
  `workspace.nav.focus` must accept every card.
- **Avoids:** callback props repeated at both call sites.
- **Do not extend:** this is not a compound-component API (no context, no slots). Per-type actions
  go through the registry (`card.<type>.<name>`, [07-commands §6](../specs/spec/07-commands.md)), not new toolbar props.

## 11. Small React hooks for repeated effects

- **What:** hooks for effect shapes that appear two or more times, plus `useLongPress` and
  `useContextMenuTriggers` (`components/useLongPress.ts`; callers: thumbnails, icon tiles, panel
  rows); `usePointerDownOutside` serves the menu and the overlay panel.
- **Where:** `components/hooks.ts`: `useLatest`, `useValueChange`, `useFlash`,
  `usePointerDownOutside`, `useTitleBinding` (the thumbnail bar
  and the stage H1 register their `EditableText` as the target of `ui.card.beginRename`).
  `components/card/*.tsx` cannot hold it: a `.tsx` file that exports a non-component breaks fast
  refresh (`react-refresh/only-export-components`). DOM helpers without React: `lib/dom.ts`
  (`remPx`, `nothingFocused`, `activeFocusTarget`, `modKeyHint`, `modKeyShortcut`,
  `keepsNativeContextMenu`, `isContextMenuKey`).
- **Why:** each is a ref-and-effect pair callers would otherwise hand-roll: "on change of X,
  given previous X" (stage focus, panel close focus, layout switch focus, focus announcement);
  "copied" feedback for 2s (Share, Copy card ID); outside pointer-down closing (overlay panel,
  menus).
- **Do not extend:** a hook goes here only with two or more callers. No hook library.

## 12. Composition for dialogs and buttons

- **What:** `Modal` owns focus trap, Escape and focus return; dialogs compose it.
- **Where:** `Modal` (`components/ui/Modal.tsx`), `ConfirmDialog`; the shell's `DeleteDialog`,
  `EmptyTrashDialog`, `ImportDialog`, `NoticeDialog` and `ShareFallbackDialog`
  (`shell/dialogs.tsx`), `HistoryDialog`, `ConflictDialog`; footer buttons
  via `Button` (`components/ui/Button.tsx`).
  `ConfirmDialog` takes optional `children` under its message; `ToolConfirmDialog`
  (`shell/ToolConfirmDialog.tsx`) uses it for the registry's confirmation ([07-commands §4](../specs/spec/07-commands.md): arguments as
  JSON with a "Show all" toggle) instead of a second dialog component.
- **Why:** [05-shell §2.4](../specs/spec/05-shell.md) rule 3 and §6 accessibility live in one place.
- **Do not extend:** `Button` has the four variants the design system has (DS §2.9: `primary`,
  `secondary`, `destructive`, `ghost`), from `buttonVariant` (`shell-common/classes.ts`), which the
  Web Components shell's `textButton` shares. Add one when the design system does.

## 13. Command registry (Command pattern, MCP-shaped)

- **What:** every state change and navigation is a named tool with a JSON Schema input, a
  `canCall` precondition and a handler that dispatches reducer actions. One pipeline per call:
  resolve → exposure to the caller kind → schema → scope → `canCall` → confirmation → handler →
  audit → `onToolCalled` ([07-commands §2](../specs/spec/07-commands.md)).
- **Where:** `createCommandRegistry` (`core/commands.ts`), resources in `core/resources.ts`; tool
  tables in `core/tools/` by group: `cardTools`, `templateTools` (`workspace.template.use`, `.list`),
  `navTools`, `searchTool`, `historyTools`, `trashTools` (composed by `registerWorkspaceTools` in `tools/workspace.ts`, `workspace.*`,
  registered at boot in `shell-common/boot.ts`). The tools only shells register live in
  `shell-common/tools/`: `transfer.ts` (export / import, Markdown export from
  `markdown.ts`), `shareTools.ts` (L4), `templateTools.ts` (the menu's "Templates", `openTemplates`) and
  `panelTools`, `pinTools`, `prefTools`, `openTools`, `noticeTools` (composed by
  `registerUiTools` in `shell-common/tools/ui.ts`, `ui.*`, registered by the shell because they
  need its layout option and title targets). Shared annotation sets, schema fragments and `commit` in `core/tools/common.ts`. Callers: `CardActions`
  in `shell-common/cardActionsController.ts`, `useUiCall` (`bindings/react.ts`) in the navigation panel, top bar,
  menus, switcher and breadcrumb, the key controller, and `window.__chlorofil.registry` in dev builds (`mount.tsx`).
- **Why:** [07-commands](../specs/spec/07-commands.md) ("AI native"): toolbar, keys, palette, `ctx`, the assistant, iframe apps and
  external agents must all take one path with one set of checks and one undo history.
- **Decisions inside it:**
  - One error model ([07-commands §2](../specs/spec/07-commands.md)): expected outcomes are values, never throws. A tool's `canCall`
    returns `true | Refusal`; a handler reports a business failure by throwing `ToolError`
    (internal to handlers), which the registry turns into `isError: true` with the refusal's
    code; `ctx` functions return `true` / what they made, or the `Refusal` (§18). Only
    programming errors throw: an unknown tool, a re-entrant call, a misused `callToolSync`, an
    invalid registration. The reducer gives no rejection reasons, so "rejected dispatch is an error"
    is per tool: `commit(env, action, reason)` throws when the reducer returned the same state.
    Idempotent tools (rename to the same title, focus the current card, set the current layout)
    return success without dispatching.
  - `callTool` stays synchronous up to the handler when no confirmation is needed (it returns
    `Promise.resolve(result)`), so a click or key dispatches inside its own event. Only confirmation and async handlers (`workspace.share.copyLink`) defer.
  - After a confirmation the call is checked again from scratch: the workspace may have changed
    while the dialog was open, and the audit "before" must be the state the handler ran on.
  - Unknown tool is a thrown `ToolNotFoundError` (a protocol error); everything else is a result.
  - `checkCall` runs the same `check` as `callTool` (exposure, schema, scope, precondition), so
    disabled buttons and refusals cannot drift apart. It is allocation-light: no call id, no
    change list, and a `dispatch` that throws; it runs several times per tile per render.
  - `callToolSync` throws (not a result) for an unknown tool, a tool not marked `sync`, or a
    call that needs confirmation: the caller used the wrong method ([07-commands §2](../specs/spec/07-commands.md)).
  - `checkSchema` checks keyword values too (boolean `additionalProperties`, distinct-string
    `required`, non-empty `enum` / `oneOf`, integer ≥ 0 lengths, …); the validator reads own
    properties only (`Object.hasOwn`), so `required: ["toString"]` fails on `{}`.
  - The shell registers the `ui.*` tools in a layout effect and renders its body only after
    that, so no button paints disabled for a tool not registered yet; `CardActions` depends on
    `useToolList("ui")` (`bindings/react.ts`), so a later (un)registration re-renders the tiles.
- **Avoids:** a dispatch per button with its own guard; guards duplicated between the button's
  `disabled` and the handler.
- **Shell hooks:** tools whose effect is shell state get it through `UiToolHooks` —
  `panel` (`PanelHost`, §16), `hasTitle` / `beginRename`, `openSwitcher`, `openCardMenu` — and
  `workspace.nav.back` / `forward` get `history` through `WorkspaceToolHooks` (a browser module,
  `historySteps`). An entry point that knows more than the tool's arguments (the card menu's
  opener and pointer position) leaves it in a pending slot read by the hook in the same
  synchronous `callTool`; the tool's schema stays `{ cardId }` as [07-commands §5](../specs/spec/07-commands.md) lists it.
- **Results the UI reads:** tools whose result drives UI declare an `outputSchema` exported from
  core (`SEARCH_OUTPUT`, `PIN_OUTPUT`, `CREATE_OUTPUT` for create and copy, `MOVE_OUTPUT`,
  `UNDO_OUTPUT`); the shell (`announceController.ts`) and `ctx.addChild` narrow
  `structuredContent` with `conforms`, so the UI and the tool share one declared shape.
- **Ids and time are injected:** `RegistryOptions.newId` and `now` (defaults: a random UUID, the
  system clock) reach handlers as `env.newId` / `env.now`. The create and copy tools put the new
  ids into the action (`addChild.id`, `copy.ids`), so the reducer stays pure and the audit log
  (`touchedBy`) reads what a call created from the action instead of searching the tree.
- **Error text as wording:** `workspace.nav.sibling` at either end fails with the [05-shell §2.6](../specs/spec/05-shell.md)
  live-region sentence ("Last card in C"); the shell announces a `ui` caller's sibling error as
  it is, rather than re-deriving which end was hit (`chlorofil-tool-called` carries no arguments).
- **Do not extend:** no middleware or interceptors; a cross-cutting rule is a pipeline step in
  `commands.ts`. No per-tool confirmation flag ([07-commands §4](../specs/spec/07-commands.md) decision: caller and annotations
  decide). Tools never edit state themselves and never import browser modules: browser effects
  (clipboard) come in as hooks (`WorkspaceToolHooks.copyLink`).

## 14. Audit log with inverse records (Memento for undo)

- **What:** each mutating call that changed cards records `before` / `after` snapshots of the
  cards it touched; undo writes the `before` snapshots back with one `applyRecords` action and
  removes cards that did not exist before.
- **Where:** `core/audit.ts` (`touchedBy`, `planUndo`, `newestUndoable`, `limitEntries`,
  `mergeEntries`, `parseAuditLog`, `createAuditLog`); `applyRecords` in the reducer
  (`core/tree.ts`); `CardSnapshot` (`core/model.ts`); snapshot builders `core/cardInfo.ts`;
  persistence `localAuditStorage` and the `audit` option of `createPersistence`
  (`core/browser/storage.ts`).
- **Why:** [07-commands §7](../specs/spec/07-commands.md). Snapshots, not inverse commands: undo must refuse when a card changed since
  (another tab, sync), and comparing current snapshots with `after` is the check. One generic
  `applyRecords` reverses every tool (setData, move and copy included) without a
  hand-written inverse per tool.
- **Decisions inside it:**
  - What a call touched is derived from the actions it dispatched (`touchedBy`), not from a tree
    diff: a diff cannot tell a moved card from siblings whose index shifted. Created cards are
    named by the action (`addChild.id`, `copy.ids`).
  - `planUndo` also refuses when a card the entry created has gained children since: undoing
    the create would silently delete them.
  - Size limit uses per-entry serialised lengths cached in a `WeakMap`, so the 1MB check does not
    re-serialise the whole log on every call.
  - Two tabs share `chlorofil:audit:local`: `save` merges the stored log with this tab's by id
    (an entry undone in either copy stays undone), so a tab never erases the other's history.
    Each tab's in-memory log holds only what it loaded plus its own calls; that is what makes
    "Changed since" fire when another tab edited the same card.
  - The newest undoable entry blocks: if it is refused, older entries are not tried ([07-commands §7](../specs/spec/07-commands.md)
    "takes the newest entry").
  - An audit write failure only warns in the console (`console.warn`); it does not raise the
    "Not saved" banner: undo history is lost, not work. The audit log is written only after the
    adapter accepted the workspace state of the same flush (`StorageAdapter.save` resolved:
    written by the local adapter, queued by `HttpStorageAdapter`, whose refusals go to the sync
    status, not to `save`), so it never describes a state the adapter refused.
  - A coalesced rename keeps the existing entry's id; `record` returns that id and the registry
    reports it as `auditId` in `chlorofil-tool-called`. A new id would leave the old entry in
    other tabs' stored copies, and `mergeEntries` would then keep both.
  - A workspace that loads fresh (nothing valid stored, or storage unreadable) voids the history:
    boot starts an empty log and clears the stored one (`LoadResult.fresh`, `shell-common/boot.ts`), so
    undo cannot bring back cards of a discarded workspace.
  - Scoped callers (the assistant): `workspace.undo` refuses when the newest entry touched a card
    outside scope (a deleted card counts by its nearest recorded ancestor that still exists);
    `workspace.history.list` lists only entries within scope; `workspace.nav.zoomOut` refuses a
    target outside scope, so a focus-derived scope never widens itself.
- **Do not extend:** redo is the undo read backwards (`planRedo`, `newestRedoable`, decision 284,
  [07-commands §7](../specs/spec/07-commands.md)), not a second mechanism. Undo and redo entries are logged but never
  undoable. Not exported, not synced.

## 15. Menu button and data-driven menus (WAI-ARIA APG)

- **What:** one `Menu` popup and one `MenuButton` trigger (`components/ui/Menu.tsx`) for the
  card menu, the workspace menu (two openers), the crumb menus ([05-shell §3.2](../specs/spec/05-shell.md)) and Plus
  (`AddButton`, whose `activate` adds the one addable type directly instead of opening the menu). Entries
  are data (`MenuEntry`: `item`, `separator`, `group`, `note`); the menu renders, places, and
  owns the keyboard and dismissal.
- **Why:** three menus with the same keys, focus return and dismissal. Data entries keep every
  item a registry call with its `canCall` as `disabled` at the call site, and let the shared
  component guarantee the order "close → return focus to the opener → run the item", so an item
  can move focus on (Open → H1, Rename → the input; a dialog captures the opener as its restore
  target) without each menu re-implementing it.
- **Decisions inside it:**
  - Portalled to `<body>` and `position: fixed`: thumbnails use `content-visibility: auto`
    (paint containment), which would clip a fixed menu inside a tile and make the tile its
    containing block.
  - Because the portal sits at the end of `<body>`, Tab first returns focus to the opener and
    lets the browser's own Tab run from there, so "Tab closes and moves on" reaches the element
    after the opener, not the end of the page.
  - Every popup carries `data-menu-popup`; the panel's outside-press and peek checks treat it as
    inside, so a menu opened from the panel does not close or hide it.
  - The card menu is one shell-level instance (`CardMenu` in `Shell`), opened through
    `ui.cardMenu.open` (§13 "Shell hooks"). A call without a pending request (console, the
    palette) anchors on the card's `⋮`, tile or row on screen, else fails "not on screen".
  - Styling is Tailwind utilities in JSX only (no hand-rolled CSS). Class
    sets used in more than one place are TS string constants (`MENU_GROUP_LABEL`, shared with the
    switcher's group headings); media conditions are arbitrary variants
    (`[@media(pointer:coarse)]:min-h-11`, `[@media(hover:none)]:hidden`).
- **Do not extend:** no virtualised lists, and submenus one level deep only (an item's `submenu`,
  the card menu's Size, spec 05-shell §3.2). A new menu is a new entry list.

## 16. Navigation panel state (`core/panel.ts`)

- **What:** `createPanelState(store, layout, wide)` derives the panel's `PanelView`
  `{ mode, open, peek, visible, floating }` from the store (`ui.panelVisible`, layout) and an
  observable local value (viewport ≥ 1024px, the `classic` overlay's own open state, the peek).
  It implements `PanelHost`, which `ui.panel.toggle` uses ([05-shell §2.3 "Toggle"](../specs/spec/05-shell.md)).
- **Why:** [05-shell §2.3](../specs/spec/05-shell.md)'s mode table has three cases and two sources of truth (persisted in the
  workspace; shell-local and never persisted). One memoised view in core lets the toggle tool,
  the Escape guard (`panelFloating`) and both layouts' components agree, and every shell
  reuses it unchanged. The browser parts (breakpoint, pointer timing) stay in
  `core/browser/panel.ts`.
- **Decisions inside it:** a peek is never "open": `ui.panel.toggle` ends it first, so Escape or
  a row hides it, while "Keep panel open" (`open: true`) and a toggle open the panel for real.
  The panel controller (`shell-common/panelController.ts`, `settle`, called by each shell after
  it rendered a new view) moves focus in only on a hidden → open transition (not peek → open, not
  on load). On a hide the React shell reads focus after the commit: the rows are gone, so focus that was inside is on
  `<body>` and goes back (overlay) or to the stage H1 (docked); focus already outside stays —
  the title input of a Rename chosen in a row's menu (the shell closes a floating panel before
  `ui.card.beginRename`, so the overlay never covers the input). A card menu whose opener was a
  row closes with the panel (`CardActions.closeMenu`) and counts as focus inside.
  A peek that ends leaves focus alone unless focus was inside it.
- **Do not extend:** no animation state here. The focus rules are the panel controller's; a
  shell gives it only the DOM moves (`PanelFocus`).

## 17. Quick switcher (combobox with listbox)

- **What:** `shell/QuickSwitcher.tsx`: a top-anchored `Modal` (`placement="top"`) with a
  `combobox` input and a `listbox` (APG combobox with listbox popup, `aria-activedescendant`).
  Empty query: Recent then Pinned groups from the store; a query: `workspace.search` through
  `callToolSync`.
- **Why:** [05-shell §2.7](../specs/spec/05-shell.md) names `workspace.search` as the switcher's search, and the assistant gets
  the same ranking (`core/search.ts`). The result is read with `conforms(SEARCH_OUTPUT, …)`, so
  `FromSchema` types it from the tool's own output schema without a cast.
- **Decisions inside it:** the search runs in the input's `onChange` (and once on open with a
  query), never during render: a tool call notifies `onToolCalled` observers and emits a DOM
  event, which must not repeat under StrictMode or on unrelated renders. Its "N results" live
  region is inside the dialog: content outside an `aria-modal` dialog is hidden from assistive
  technology.
- **Do not extend:** content matches and `>` commands live in this dialog and
  `core/search.ts` / `core/palette.ts`; no second palette component.

## 18. `ctx` builder (`core/context.ts`)

- **What:** `contextBuilderFor(host, id, size)` returns `{ build(state), signal, close() }`: the
  frozen `ctx` a card view gets ([03-views §1](../specs/spec/03-views.md)), rebuilt from the store's state only when something it
  shows changed (meta, theme, summary, children, path, data, link), with function fields bound to
  one card and one mount.
- **Where:** `core/context.ts`; its one caller is `MountedView` (`components/host/CardViewHost.tsx`),
  which builds a context per store change in a microtask and hands it to `update` only when it is
  a new object.
- **Why:** rule 3 (same object for unchanged inputs) lets any framework's view skip work on `===`;
  rule 10 (every function a registry call with caller `ui`) keeps views on the one command path.
  Because the builder is core, every shell reuses it unchanged.
- **Decisions inside it:** the functions keep their identity for the mount (a view may put them in
  effect dependencies) and return their outcome as a value: `true`, the new card's id or the
  action's result, else the `Refusal` (`resultOutcome`); none throws. `close()` aborts `signal`
  and makes every function return the refusal `unmounted`, called right after the view's
  `unmount()` returns, so a final `setData` in `unmount` still lands. A recommended action's
  `onClick` returns the refusal of the `ctx` call it made, which the shell shows.
  `addChild` builds its arguments with `createArgs` (`core/tools/cardTools.ts`), the same builder
  as the inbound add-child event (`core/browser/inbound.ts`).
- **Do not extend:** no per-framework context and no React context for cards: cross-card signals
  go through the store, `ctx` and DOM events ([09-architecture §6](../specs/spec/09-architecture.md)).

## 19. Framework adapter (`fromReact`)

- **What:** `fromReact(Component)` turns a React component taking `{ ctx }` into a DOM-level
  `CardView` with its own React root ([03-views §2](../specs/spec/03-views.md)).
- **Where:** `adapters/react.ts`; the built-in types (`builtins/*`, framework-free) and the host's fallback and
  worded views use it.
- **Why:** the view contract is DOM-level so any framework can render a card ([03-views §2.1](../specs/spec/03-views.md)); a React
  view gets no React context from the shell, exactly like a Vue or Svelte one would. `flushSync`
  makes `mount` and `update` complete on return, so a render error reaches the host as a throw.
- **Do not extend:** one adapter per framework, in `adapters/<fw>.ts`; it never reads the store.

## 20. Lazy views

- **What:** a type's `views` entry is a view or a loader (`Lazy<T>`, [03-views §1.3](../specs/spec/03-views.md));
  `useView` (`components/host/CardViewHost.tsx`) awaits a loader once, caches the module per loader
  in a `WeakMap` shared by every card of the type, and shows the DS skeleton meanwhile; a failed
  load shows the render failure with Reload.
- **Why:** [03-views §2.1](../specs/spec/03-views.md): a framework runtime chunk loads only when a card of that type first mounts;
  Vite splits dynamic imports without configuration.
- **Do not extend:** no preloading or retry policy; Reload remounts.

## 21. Refusal codes

- **What:** every refusal (a `canCall` answer, a tool's error result, a `ctx` call's outcome) is
  a `Refusal` `{ kind: "refusal", code, reason, params, byType? }` (`core/refusal.ts`, [07-commands §2](../specs/spec/07-commands.md);
  `isRefusal` checks the brand): a stable code with params
  beside the default English reason. Shells word it with `refusalText`
  (`shell-common/strings.ts`): the type's own text (`byType`) as is, else `strings.refusals[code]`,
  else `reason`.
- **Where:** codes in `REFUSAL_CODES`; refusals used by more than one module are one catalogue in
  `core/refusal.ts` (`NOT_FOUND`, `NOT_MOVABLE`, `NOT_COPYABLE`, `outsideScope`,
  `unknownParentType`, `invalidImport`); the reducer's checks are `core/rules.ts`, so a refused
  call and a rejected action share one rule. Error results carry the code in `structuredContent`
  (`refusalContent`), read back with `refusalOfResult`.
- **Why:** an app's end users may never think in "cards" ([05-shell §1.2](../specs/spec/05-shell.md) `strings`); a code lets a
  shell word every refusal without parsing English. Controls read `registry.checkCall` (never the
  plain reason) so the wording always applies.
- **Do not extend:** a new refusal gets a code in `REFUSAL_CODES`; no free-text refusals from core.

## 22. `shell-common` and the layer rules

- **What:** `shell-common/` holds the shell rules that are not React: the wording and chrome
  options with `refusalText` and `fill` (`strings.ts`), which controls show (`controls.ts`:
  `isHidden`, `addableTypes`, `toolbarModel`, `addEntries`, `openTarget`), stage focus and
  `tileSelector` (`stageHeading.ts`), tree keys (`tree.ts`), the panel, dock, stage, switcher, menu, card
  actions, shell tools, dialog queue, toast, inbox, announcement, selection, key, drag and tile
  resize controllers
  (`panelController.ts`, `dockController.ts`, `stageController.ts`, `switcherController.ts`,
  `menuController.ts`, `cardActionsController.ts`, `shellToolsController.ts`,
  `dialogController.ts`, `toastController.ts`, `inboxController.ts`, `announceController.ts`,
  `selectionController.ts`, `keyController.ts`, `dragController.ts`, `tileResizeController.ts`),
  the live-region
  wording (`announce.ts`), the Tailwind class sets all shells draw with (`classes.ts`), link
  counts (`links.ts`), the toast rules (`toasts.ts`), the shortcut rows generated from
  `KEYMAP` (`shortcuts.ts`), the activity source (`activity.ts`) and the shell-only tools
  (`tools/`). It imports only `@/core`.
- **Where:** layering enforced in `eslint.config.js` (`no-restricted-imports`): core imports only
  core; `shell-common` only core; `components/` never `shell/` or `state/`; `builtins/` only
  core, `shell-common` and `lib`, no framework. The built-in views take the shell's wording
  through `registerWordedViews` (`shell-common/wordedViews.ts`), called from the built-in type
  modules, so the host never imports a card type.
- **Why:** no directory cycle between `components`, `builtins` and `shell`. The non-React shells ([09-architecture §5](../specs/spec/09-architecture.md)) need the same wording and
  control rules without React.
- **Do not extend:** nothing React goes into `shell-common`; a rule a second shell would copy goes
  there, a React component does not. Every rule has one home: a check both the
  reducer and a tool need lives in `core/rules.ts` (`deletable`, `samePlace`, `childTypeOf`), a
  shell rule all shells need in `shell-common`.

## 23. Notices and activity sources

- **What:** notices are a `ui`-only queue in the workspace store, posted by `ui.notify` (from the
  shell, `ctx.notify`, an app's `chlorofil/notify`) and removed by `ui.notify.dismiss`; every
  shell shows them as toasts through `shell-common/toasts.ts`. The activity dialog reads an
  `ActivitySource` (`shell-common/activity.ts`): `localActivity` over the audit log, or
  `serverActivity` over a backend's feed.
- **Why:** [05-shell §5](../specs/spec/05-shell.md): one channel for every poster, never persisted, exported or logged
  ([07-commands §7](../specs/spec/07-commands.md)); a toast action is a registry call as the poster's caller. The `ActivitySource`
  interface is where a backend feed plugs in without changing the
  dialog.
- **Do not extend:** no second notification path in a shell; Undo in activity stays local
  (offered only while `workspace.undo` with the entry's `auditId` would run).

## How the data, layout, lifecycle and file features extend the patterns

Each extends a pattern above instead of adding one:

- **Facts, query, meta, references, function references:** pure selectors memoised per
  node (§3), `core/query.ts`, `core/refs.ts` (`resolveRef`, `selectRefs`,
  `selectBacklinks`) and `core/functions.ts` (`registerFunction`, evaluation where a value is
  read); `watch` stays the subscription (§4). Meta stamps arrive in actions like ids, so the
  reducer stays clock-free (§1).
- **Layouts, selection, leaf types, type commands, runtime fields, embeds:**
  layouts are shell-owned: `ctx.mountLayout` hands the host an element, the models (items,
  groups, columns, lanes, month grid, timeline bars, cell and drop calls) are
  `shell-common/layouts.ts`, drawn by `components/layout/*` and `elements/layout.ts`; selection is
  `ui.selection`, changed only by `ui.selection.*` tools (§13), its rules and bulk items in
  `shell-common/selection.ts`; batch actions and `cardIds` tools are one registry call of several
  dispatches, checked first on a simulated state (`planSteps`, `core/tools/common.ts`), so one
  audit entry with inverse records and one undo step (§13, §14); type entries
  (`shell-common/typeEntries.ts`) feed the data-driven card menu, toolbar and palette (§15,
  §17); runtime-field schemas are checked where read (`core/rules.ts` `fieldSchemasOf`), forms in
  `shell-common/fields.ts`.
- **Locks, bins, history, private paths:** locks are one refusal in `core/rules.ts`
  (`lockProblem`, inside `editProblem`, `arrivalProblem`, `moveBlocker`, `deleteBlocker`; §21,
  §22) from the memoised `selectLockedBy`; archive bins generalise `core/trash.ts` (bin items are
  `binned` children, kept after the live ones by `core/tree.ts` `insertAt`; `liveChildren` in
  `core/model.ts` is the one filter numbering, rollups, query and search read); card history reads
  the audit log (§14) or the backend's feature `history` through the adapter's services (§5,
  `ServerHistory` handed to the history tools at boot); private paths are stripped before
  `summarize` and `locked` (`core/privatePaths.ts`) and a lower grant's write of one is refused in
  `writeProblem` beside `readOnly`.
- **Files and file results:** blobs sit behind the storage adapter's services
  (`core/browser/blobs.ts`, §5) and reach views as `ctx.blobs` like `ctx.app`; which blobs a card
  holds is the type's pure `blobs(data)` (`core/blobs.ts`), read by the purge tools and the
  undo-history watcher (`collectHistoryOrphans`), which remove the ones no card and no undo entry
  holds any more; creating a type made from a file is a refusal in
  `workspace.card.create`'s `canCall`, and Plus's upload is the shell tool `ui.file.add`
  (`shell-common/tools/fileTools.ts`). A tool returning a file is an ordinary registry result
  (`ToolFile` → `ToolResult.file`, `core/toolResults.ts`); shells download a `ui` call's file from
  `onToolCalled`, like any other reaction to a call (§13).

## TypeScript conventions

### Compiler flags

`tsconfig.app.json` and `tsconfig.node.json` add, on top of `strict` (`tsconfig.test.json`
extends the app config):

| Flag | Effect here |
| --- | --- |
| `noUncheckedIndexedAccess` | `arr[i]` is `T \| undefined`. Code uses `.at(-1)`, `?.`, `find` and guards instead of indexing. |
| `exactOptionalPropertyTypes` | `x?: T` means "absent", not "`undefined`". Props that are passed through as `undefined` say so (`className?: string \| undefined`). Optional state fields are added with conditional spreads (`core/validate.ts`). |
| `noImplicitOverride` | The registry's error classes (`ToolError`, `ToolNotFoundError`, …, `core/commands.ts`) declare `override readonly name`. |
| `noImplicitReturns` | A function that returns a value returns one on every path; no silent `undefined`. |
| `noPropertyAccessFromIndexSignature` | Unknown-shaped data is read as `raw["tree"]` (`core/validate.ts`), known fields with dots. |
| `verbatimModuleSyntax` | Type-only imports use `import type` / `type` specifiers. |

### Lint configs

`eslint.config.js`: `js.configs.recommended`, `tseslint.configs.strictTypeChecked` and
`stylisticTypeChecked`, with `parserOptions.projectService: true`, plus the React hooks and
react-refresh rules and the core-boundary block ([09-architecture §2](../specs/spec/09-architecture.md)).

### Conventions the code follows

- **Discriminated unions** for every variant shape: `WorkspaceAction` (`type`), `ParseResult`
  (`ok`), `SyncStatus` (`state`), `CardToolbarProps` (`size`), breadcrumb items (`kind`).
- **Exhaustiveness by type:** the reducer's `switch` has no `default`; with the declared return
  type, a missing `WorkspaceAction` case fails to compile (TS2366), so no `assertNever` helper is
  needed. Lookup tables use `Record<Union, …>` (`BODIES` and `ROOT_CLASS` per `ShellLayout`, `IconButton` sizes, `Button`
  variants) for the same check.
- **Schema-typed tool arguments:** `FromSchema<S>` (`core/jsonSchema.ts`) computes the argument
  type from a tool's `inputSchema` literal (inferred through `register`'s `const S` type
  parameter), and `conforms(schema, value, errors)` is a type guard
  (`value is FromSchema<S> & JsonValue`). The registry stores tools type-erased behind a `bind`
  closure created inside the generic `register`, so a handler gets typed arguments with no cast
  and the validator runs exactly once per call.
- **Typed card-action arguments:** `cardAction` (`core/registry.ts`) takes a
  `CardActionDef<D, S>` whose `run(data, args)` gets `args: FromSchema<S>` from the action's own
  `const` input schema, and stores it as `CardActionDef<D>`; the stored `run` narrows its
  arguments with `conforms` first, so the typed `run` never sees arguments outside the schema
  and no action re-validates by hand.
- **JSON results are inferred object types, not interfaces:** `JsonValue` is one self-referencing
  alias (`{ readonly [key: string]: JsonValue }`; `Record<string, JsonValue>` cannot express the
  recursion), and an interface is never assignable to an index-signature type. So result shapes
  are inferred from builder functions (`CardMeta = ReturnType<typeof cardMeta>`,
  `core/cardInfo.ts`) rather than declared with `interface`, which
  `consistent-type-definitions` would require for a declared object type.
- **`readonly` state:** `CardNode`, `UiState`, `WorkspaceState`, event details, `TreeRow`,
  `LayoutOptions` and their arrays are `readonly`. Reducers build new objects; a mutation fails to
  compile.
- **Function-typed members for detachable APIs:** `Store`, `Persistence`, `CardActions` and
  `DragController` (`shell-common/dragController.ts`) declare `readonly name: (…) => …`, not methods. They are closures passed
  around detached (`useSyncExternalStore(store.subscribe, …)`); the type says no `this` is
  involved, and parameters are checked contravariantly.
- **`unknown` at trust boundaries, never `any`:** parsed JSON and storage events are `unknown`
  until `parseWorkspace` narrows them with type guards (`isObject`, `isStringArray`).
- **Narrowing instead of casts:** `instanceof Element` / `Node` / `HTMLElement` checks on event
  targets and `document.activeElement`.
- **`??` over `||`** for defaults of possibly-undefined values; `||` only where `0`/`""` must
  also fall back (`remPx`).

## Disabled rules / casts

Rules turned off by file: `no-restricted-globals` in `core/browser/` (its DOM home) and
`react-refresh/only-export-components` in `mount.tsx`, `react-hooks/rules-of-hooks` in the
non-React binding tests (`test/unit/bindings/` but `react.test.ts`: Vue composables share the `use`
prefix). Inline disables: eight
`react-hooks/exhaustive-deps`, each with a reason (four in `shell/Shell.tsx`, two in
`shell/NotificationSettings.tsx`, one each in `shell/ManageWorkspacesDialog.tsx` and
`state/WorkspaceProvider.tsx`), and one in the generated `core/contract/openapi.ts`. Three rules run with a non-default option:

| Rule | Option | Reason |
| --- | --- | --- |
| `@typescript-eslint/no-confusing-void-expression` | `ignoreArrowShorthand: true` | Nearly all its reports are `onClick={() => setX(…)}`-style handlers, the standard React idiom. Bracing each adds noise without catching anything. Block bodies are still checked. |
| `@typescript-eslint/restrict-template-expressions` | `allowNumber: true` | Numbers render predictably in templates (`level ${path.length}`, `${px}px`). Objects, `undefined` and `null` are still rejected. |
| `@typescript-eslint/no-unused-vars` | `ignoreRestSiblings: true` | `const { panelVisible, ...rest } = ui` is how an optional `readonly` field is dropped (`core/workspace.ts`, `setShellLayout`). |

No non-null assertions. Casts, by kind (each where a check is not
possible or happens right after):

- Parsed JSON typed at a trust boundary, validated by the caller: `res.json() as …`
  (`core/browser/httpClient.ts`, `shareClient.ts`, `syncTransport.ts`, `documentTransport.ts`,
  `runtimeConfig.ts`), `JSON.parse(…) as …` (`core/browser/providers/http.ts`, `stub.ts`).
- A typed object handed on as JSON (`as unknown as JsonObject` / `JsonValue`): the MCP Apps
  payloads in `core/browser/appHost.ts`, the assistant card's transcript
  (`builtins/assistantView.ts`), a type definition read as a record for validation
  (`core/registry.ts`), the wire records of `core/sync/outbox.ts`, `merge.ts` and `engine.ts`;
  `{ tree, ui } as Persisted` in `core/sync/engine.ts` (the cached `ui` before `checked`
  validates it); `{ … } as AppSource` (`builtins/appData.ts`, checked by `sourceProblem`).
- Framework typing gaps: `shallowRef(x) as ShallowRef<C>` and `Comp as Component`
  (`adapters/vue.ts`, `bindings/vue.ts`: the conditional return type stays unresolved with a
  generic), `createElement(tagName) as CtxElement<C>` (`adapters/lit.ts`: a tag name's element
  type is unknown), `event as MessageEvent<string>` (`core/browser/syncTransport.ts`), `item as T`
  (`core/assistant/loop.ts`).

`as const` appears on shared schema fragments (`CARD_ID`, `INDEX`, `NO_ARGS` in
`core/tools/common.ts`; `TITLE`, `CREATE_OUTPUT`, `MOVE_OUTPUT` in
`core/tools/cardTools.ts`; `SEARCH_OUTPUT` in `core/tools/searchTool.ts`; `UNDO_OUTPUT` in
`core/tools/historyTools.ts`; `DELETED_OUTPUT` in `core/tools/trashTools.ts`; `TEXT` in
`core/iframeCardType.ts`; `PIN_OUTPUT` in `shell-common/tools/pinTools.ts`, `SECTION` in
`shell-common/tools/panelTools.ts`), on `UI_ACTIONS` (`core/access.ts`, checked with
`satisfies` against the action union) and on class tables in `shell-common/classes.ts`: it keeps
literal types and asserts nothing beyond the literal itself. Menu entry literals use `satisfies
MenuEntry` (a check, not an assertion).

One runtime check works around a library type: `"clipboard" in navigator`
(`core/browser/history.ts`). `lib.dom` declares `navigator.clipboard` as always present; it is
absent outside secure contexts, which is the case the share fallback dialog exists for.

`IconComponent` is `LucideIcon` (`components/ui/IconButton.tsx`): under
`exactOptionalPropertyTypes` a structural `ComponentType<{ size?: … }>` is not assignable from
lucide's component type, and lucide-react is the only icon source.
