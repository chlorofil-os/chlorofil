# 09 Architecture

Layering, boundary enforcement, store, bindings, shells, cross-card signals and packaging.
Targets: React, Vue 3, Svelte 5, Solid, Lit / Web Components, vanilla JS; Angular through Web
Components; Preact through the React-shaped adapter (03-views §2).

## 1 Layering

Everything with behaviour is plain TypeScript written once; each framework only renders.

| Layer | Where | Contains | May import |
| --- | --- | --- | --- |
| Core | `src/core/` | model, reducer, store, selectors, rollups, path context, registry, view contract, events; `browser/` the only DOM code | `src/core/**` only; zero runtime deps |
| Bindings, adapters | `src/bindings/<fw>.ts`, `src/adapters/<fw>.ts(x)` | store → framework value (§4); component → `CardView` (03-views §2) | core + that framework |
| Shell rules | `src/shell-common/` | framework-free rules every shell shares (§1.2) | core |
| Built-in card types | `src/builtins/` | framework-free views of every built-in (decision 220) | core, shell rules |
| React shell, components | `src/shell/`, `src/components/`, `src/state/` | reference UI | core, shell rules, built-ins, bindings, adapters, React |
| Web Components shell | `src/elements/` | `<chlorofil-workspace>`, `<chlorofil-card>`, vanilla DOM | core, shell rules, built-ins, compiled `index.css` (`?inline`) |
| Native shells | `src/shells/<fw>/` | full Vue, Svelte, Solid and Lit shells (decision 222) | core, shell rules, built-ins, bindings, that framework |
| Native wrappers | `src/wrappers/` | `<chlorofil-workspace>` as a React, Vue, Svelte, Solid component or Lit element (§5.5, decisions 238, 280); `workspace.ts` their framework-free half | core, `elements/workspace`, that framework |

`src/mount.tsx` is the public React mount; `src/main.tsx` is the dev and e2e host, in no package.

### 1.1 Core modules

| Module | Holds |
| --- | --- |
| `index.ts` | public surface |
| `model.ts` | `CardNode`, `UiState`, `WorkspaceState`, `CardCapabilities` |
| `workspace.ts`, `tree.ts` | reducer, actions, initial state, `repairUi`; path-copying tree edits |
| `workspaces.ts` | multi-workspace root state, slices, `WorkspaceDirectory` |
| `rules.ts`, `naming.ts` | refusal checks shared by reducer and tools; titles |
| `store.ts`, `selectors.ts` | §3; memoised selectors |
| `registry.ts`, `view.ts`, `context.ts` | `CardTypeDef`, `Summary`, `IconRef`; view contract; `ctx` builder |
| `pathContext.ts`, `query.ts`, `links.ts`, `refs.ts` | path context; read provision; link targets; reference integrity and backlinks (decision 151) |
| `devicePrefs.ts` | the device prefs and their reducer: theme, layout, panel and dock sizes, tool approvals |
| `functions.ts` | `registerFunction`, evaluation of `{ fn, args }` values (decision 160) |
| `hashRoute.ts` | card URLs `#/c/<id>`, `#/w/<ws>`, `#/w/<ws>/c/<id>` |
| `notifications.ts` | inbox, watches, preferences state; pure |
| `exportImport.ts`, `validate.ts`, `persistedSize.ts` | export format; stored-shape validation; 4 MB warning |
| `events.ts` | DOM event names and detail types (§6) |
| `commands.ts`, `commandTypes.ts`, `callerPolicy.ts`, `toolResults.ts`, `resources.ts`, `refusal.ts`, `jsonSchema.ts` | command registry, callers, results, resources, refusals, schema subset (07-commands) |
| `tools/` | tools every boot registers, one module per group; pure, dispatch only |
| `audit.ts` | audit log, inverse records, undo, history (decision 162) |
| `cardInfo.ts`, `access.ts`, `search.ts`, `palette.ts`, `panel.ts`, `trash.ts` | plain-data card views; grants; search; palette; panel state; bins (decision 159) |
| `flags.ts`, `iframeCardType.ts`, `pluginApi.ts`, `a2ui.ts` | feature flags (decision 179); iframe types; plugin API; the declarative UI card's model |
| `assistant/` | turn loop, context, app inbox, `ModelProvider`; no I/O |
| `sync/` | pure flatten, order keys, diff, 3-way merge, outbox, retry backoff, cache records |
| `contract/` | types generated from `contract/openapi.yaml` (types only) |
| `browser/` | `history`, `keys`, `storage`, `download`, `http` (+ `httpClient`, `cacheDb`, `documentTransport`, `syncTransport`, `userStream`, `shareClient`), `services`, `workspaces`, `push`, `appHost`, `appBridge`, `inbound`, `outbound`, `theme`, `panel`, `runtimeConfig`, `wake`, `webmcp`, `providers/` |

### 1.2 Shell rules (`shell-common/`)

Boot (`boot.ts`: load, store, registry, tools, seed), view-mount loop (`viewMount.ts`), SVG
sanitiser (`svg.ts`), wording and chrome options (`strings.ts`), controls, toolbar and Plus models
(`controls.ts`), menu models, icon and breadcrumb folding, stage focus, tree rows, live-region
wording (`announce.ts`), toasts, shortcuts, activity, picker, settings, share, dialogs,
recommended actions, reveal, confirmation, switcher, layouts and selection (03-views §3), drag and
drop (`drop.ts`, `cardDrag.ts`), class sets (`classes.ts`), overlay placement and exit copies
(`overlays.ts`), the zoom view transition (`zoomTransition.ts`), and the shell-only tools (`tools/`:
ui, open, panel, pin, pref, notice, share, transfer, template, Markdown export; decision 99).

**Controllers** (`controller.ts`, decisions 222, 229; unit tests `test/unit/shell-common/`). A shell
feature's logic is written once as a controller:

- `snapshot()` returns the feature's presentation state (the same object until it changes),
  `subscribe(listener)` reports changes, `start()` attaches store watches, tools and timers and
  returns the stop. Creating a controller has no side effect; a stopped one starts again.
- It is made from the shell's `ShellContext` (`store`, `registry`, `layout`, `config`) and its own
  options (other controllers, the shell's DOM callbacks; what it needs of the page, such as the
  stage body, a tile or the next frame, is a `page` option). It reads the store, changes workspace
  state only by a `ui` tool call (07-commands) and never touches the DOM through the interface.
- A shell renders snapshots and wires its events to the controller's methods. An effect that must
  follow the render (keyboard focus after a view change) is a `settle` method the shell calls once
  it has rendered the snapshot, with the DOM moves as its argument (decision 230).

| Controller | Covers |
| --- | --- |
| `panelController.ts` | the navigation panel |
| `dockController.ts` | the dock |
| `stageController.ts` | the card shown, the card left and the zoom; Open, Zoom out and Navigate as a zoom around the tool call; focus after a zoom; the reveal of a leaf |
| `switcherController.ts` | the quick switcher: open state, query, rows, the active row and its keys, choosing, the argument form, the "N results" announcement |
| `menuController.ts` | one open menu's keys, type-ahead, submenu and close reasons; the touch long-press; the card menu's request and its model |
| `cardActionsController.ts` | what a card asks of the shell, Delete with its confirmation and focus after, Share, Plus's reveal of the card added, the title targets of `ui.card.beginRename` |
| `shellToolsController.ts` | the `ui.*`, transfer, file and share tools registered while started, the import flow; the shell renders its body once they are |
| `dialogController.ts` | which dialog is open with what request, one slot each, the confirmations' answers, the registry's confirmation one at a time; `drawDialogs` keeps an imperative shell's dialogs in step |
| `toastController.ts` | the notices with their blocked actions, the clear timers, the sync notices |
| `inboxController.ts` | on while the backend offers notifications: its sheet tools, which notification opens its card |
| `announceController.ts` | the live region: the routing of finished calls, the opened-card, purge, sync-status and workspace-switch announcements |
| `selectionController.ts` | one layout's selection and roving tab stop, what a modified click or a key on an item does, the Cards tree's selection among one parent's rows |
| `keyController.ts` | the window's key controller while started, with the panel's floating state and the stage's zoom out |
| `dragController.ts` | the drag session, its drop rules as DOM drag handlers, and the snapshot a shell highlights: the dragged card, the nest or trash target, the reorder line |
| `tileResizeController.ts` | where a tile shows its resize handle and with which attributes, the session's limits and its `workspace.card.setTile` |

**Shell model** (`shellModel.ts`; decisions 222, 240). `createShellModel(boot, options, page)` makes the
controllers and what card views and dialogs get (app, assistant, activity, blobs, share,
notifications), once per boot and with no side effect. A shell renders from it, starts its
controllers in its own lifecycle, the shell tools again on each `capsVersion`, and calls
`start(root)`, which attaches the save-failure mark, hash sync, inbound and outbound events and the
assistant offer, and follows the backend's capabilities until the returned stop. `ShellPage` is what
differs per shell: where the stage, tiles and docks are, how a focus change gets rendered, where
keyboard focus goes.

| Page | Shells |
| --- | --- |
| `documentPage.ts` | React (`state/WorkspaceProvider.tsx`, `flushSync`), native shells (`nativeShell.ts`, the framework's render flush); it also attaches the theme sync and the tooltips |
| `elements/shellPage.ts` | Web Components, through the shadow roots; `routing="none"` starts without the hash sync |

**Bindings** (decisions 222, 231; unit tests `test/unit/bindings/`). A framework binds any controller
through one generic binding over core's `SnapshotSource` / `StartableSource` (`core/snapshot.ts`),
which `Controller` extends, so `bindings/<fw>.ts` imports core alone.

- React (`bindings/react.ts`): `useControllerSnapshot` (`useSyncExternalStore`, an optional server
  snapshot), `useControllerSelect` (a slice), `useControllerStart` (started while mounted, in a
  passive or layout effect, restarted on `restartOn`), `useControllerWatch` (imperative work on a
  slice change, no re-render).
- Vue (`bindings/vue.ts`, decision 232): the same four as composables, released when the effect scope
  is disposed. The first two return a `shallowRef`; `useControllerStart` starts on mount in a
  component (at once in a bare effect scope) and restarts on a `restartOn` ref or getter;
  `useControllerWatch` runs on a slice change.
- Svelte (`bindings/svelte.ts`, decision 233): stores `controllerReadable` and `controllerSelect`
  (`$value`), the runes form `controllerState` (`fromStore`, `.current`), `controllerStart`
  (`restartOn` a store) and `controllerWatch` returning their stop for `onMount` or `$effect`.
- Solid (`bindings/solid.ts`, decision 234): the same four names under a Solid owner, released when
  it is disposed. The first two return an accessor; `useControllerStart` starts in an effect (after
  the first render) and restarts on a `restartOn` accessor; `useControllerWatch` runs on a slice
  change.
- Lit (`bindings/lit.ts`, decision 235): reactive controllers attached while the host is connected:
  `ControllerState` (snapshot or slice in `value`, an update requested on a change),
  `ControllerStart` (started after an update, stopped on disconnect, restarted on a `restartOn`
  getter change) and `ControllerWatch`.

### 1.3 Rules

- Core imports no framework and nothing outside `src/core`, and has no `.tsx`.
- Core outside `browser/` uses no DOM or browser globals; `crypto.randomUUID`, timers and
  `queueMicrotask` are allowed; `view.ts` uses DOM types only.
- Each `browser/` module exports a function taking the store and returning a disposer; nothing
  runs at import. `download.ts` is a helper module (`downloadText`, `pickTextFile`).
- `components/` never imports `shell` or `state`.
- A non-React framework is imported only in its adapter, its binding and
  `test/e2e/fixtures/host/demo/**` (decisions 88, 147).

## 2 Boundary enforcement

ESLint core rules in `chlorofil-os/eslint.config.js`, no added dependency:

```js
{ files: ["src/core/**/*.ts"], rules: {
    "no-restricted-imports": ["error", { patterns: [
      { group: ["react", "react/*", "react-dom", "react-dom/*", "lucide-react", "vue", "svelte",
                "svelte/*", "@angular/*", "solid-js", "solid-js/*", "lit", "lit/*", "preact", "preact/*"],
        message: "src/core must stay framework-free." },
      { group: ["@/*", "!@/core", "!@/core/*", "**/components/**", "**/shell/**", "**/builtins/**",
                "**/bindings/**", "**/adapters/**", "**/state/**"],
        message: "src/core may import only from src/core." } ] }],
    "no-restricted-globals": ["error", "window", "document", "location", "history", "localStorage",
                              "sessionStorage", "navigator", "fetch", "EventSource"] } },
{ files: ["src/core/browser/**/*.ts"], rules: { "no-restricted-globals": "off" } },
```

The other layers use `no-restricted-imports` `regex` patterns matching `@/` aliases and relative
paths: the §1.3 rules, `shell-common/**` core only, `adapters/**` and `bindings/**` core plus their
own framework (checked per file; non-React frameworks: `vue`, `@vue/*`, `svelte`, `solid-js`,
`lit`, `lit-html`, `lit-element`, `@lit/*`, `@angular/*`, `preact` and subpaths).

Grep checks, each prints nothing:

```sh
grep -rnE "from ['\"](react|react-dom|lucide-react|vue|svelte|@angular|solid-js|lit|preact)" chlorofil-os/src/core
find chlorofil-os/src/core -name "*.tsx"
grep -rnwE "window|document|localStorage|sessionStorage|navigator" chlorofil-os/src/core --include='*.ts' | grep -v -e /browser/ -e /contract/ | grep -vE '^[^:]+:[0-9]+:[[:space:]]*(/?\*|//)'
```

The third drops comment lines; `contract/` is excluded (type literals name contract values) and
stays under `no-restricted-globals`.

## 3 Store

```ts
export interface Store<S, A> {
  getState(): S;
  dispatch(action: A): void;
  subscribe(listener: (state: S) => void): () => void;
}
export function createStore<S, A>(reducer: (s: S, a: A) => S, initial: S): Store<S, A>;
export function watch<S, A, T>(store: Store<S, A>, sel: (s: S) => T,
  onChange: (next: T, previous: T, state: S) => void): () => void;
```

- `getState`, `dispatch`, `subscribe` have stable identity.
- `dispatch` is synchronous; listeners run only when the reducer returned a new object.
- A dispatch inside a listener is queued after the current pass; listeners iterate a snapshot.
- `subscribe` does not call the listener at once (the Svelte binding wraps it, §4).
- `watch` calls `onChange` only when the selected value changes (`===`).
- With several workspaces (01-model) the root store is `Store<WorkspacesState, WorkspacesAction>`
  and `WorkspaceStore` its active projection; everything else reads the projection. Single-slot
  caches are keyed by tree (`WeakMap`).

## 4 Bindings

For shells and host-app UI; card views use `ctx`, not bindings. Each takes a memoised selector; the
non-React ones also take the store and subscribe through `watch`.

| Framework | Export | Mechanism |
| --- | --- | --- |
| React | `useWorkspace(sel)` | `useSyncExternalStore(store.subscribe, snap, snap)`; server snapshot = client snapshot (panel: `PanelState.serverView`); only the frame server-renders, boot and tools run in effects |
| Vue 3 | `useWorkspace(store, sel): Readonly<ShallowRef<T>>` | `shallowRef`, `onScopeDispose(watch(…))` |
| Svelte 5 | `workspaceReadable(store, sel): Readable<T>` | `subscribe(run)` calls `run` at once, returns `watch(…)` |
| Solid | `useWorkspace(store, sel): Accessor<T>` | `from((set) => watch(store, sel, (v) => set(() => v)), initial)` |
| Lit | `WorkspaceController<T>` (`ReactiveController`) | `hostConnected` refreshes and watches; `hostDisconnected` unsubscribes; `requestUpdate()` on change |
| Vanilla | — | `store.subscribe` / `getState` |

## 5 Shells

The React shell is the reference; `<chlorofil-workspace>` is the framework-neutral second shell on
the same shell-common rules with the same features (05-shell). What every shell, native ones
included (decision 222), offers and exposes to the e2e suites:
[10-shell-conformance](10-shell-conformance.md).

### 5.1 `mountChlorofil`

`mountChlorofil(element, options: MountOptions): ChlorofilMount`;
`MountOptions = BootOptions & ShellOptions & AppHostOptions & { assistant? }`.

```ts
interface BootOptions {
  directory?: WorkspaceDirectory; // default local (chlorofil:* keys), or the backend's with `backend`
  backend?: HttpStorageConfig;  // absent = local adapters
  maxLoaded?: number;           // loaded workspaces, default 5 (01-model §9)
  seed?: (registry: CommandRegistry) => Promise<void>; // the first workspace only (06 §2.2); not audited
  rootType?: string;            // a new workspace's root type, default "container"
  rootTypes?: string[];         // root types a workspace may have, default [rootType] (decision 298)
  builtInTypes?: boolean;       // default true
  flags?: Partial<Flags>;       // default all off; external.webmcp, iframe.appTools, assistant.a2ui, assistant.htmlApps
  tiles?: TileOptions;          // ShellOptions.tiles, which workspace.card.setTile enforces (decision 212)
  confirm?: AutoAllowPolicy;    // host policy pre-approving non-ui calls (07-commands §4.1, decision 265)
}
interface ShellOptions {
  layout?: { default: "cards" | "classic"; userCanChange: boolean };
  chrome?: { numbers?: boolean; cardIds?: boolean; cardIdLine?: boolean; crumbTrail?: boolean;
    recent?: boolean;           // decision 325: false = no Recent section in the navigation panel
    openGlyph?: boolean; dragOpacity?: number; dragSourceOpacity?: number }; // drag opacities 0–1, default 0.7 / 0.3
  transfer?: { import?: boolean; export?: boolean }; // decision 325: false = that half left out and refused
  dock?: { bottom?: boolean;    // decision 239: adds the bottom dock slot, a row under the stage, 05-shell §1.4
    placeholder?: boolean };    // decision 322: false = no "Docked" tile for a docked card; default true
  strings?: Partial<ShellStrings>;
  motionScale?: number;         // decision 207: --chlorofil-motion-scale on the container; ≥ 0, 0 = no motion
  tiles?: TileOptions;          // decision 212: tile spans, 05-shell §1.6
  cardStyleSheets?: readonly CSSStyleSheet[]; // decision 278: WC shell only (§5.4); light-DOM shells need none
  onError?: (error: unknown, info: ErrorInfo) => void; // { phase: "view"|"boot"; cardId?; type?; size? }
}
interface AppHostOptions { sandboxOrigin?: string } // serves @chlorofil-os/core/sandbox-proxy.html
type AssistantOptions = false | { provider: ModelProvider }
  | { endpoint: AssistantEndpoint; requireFeature?: boolean };
interface ChlorofilMount {      // decision 175; names as <chlorofil-workspace>'s (§5.2)
  readonly store: WorkspaceStore | undefined;      // undefined until booted and after unmount
  readonly commands: CommandRegistry | undefined;  // callTool, listTools, … (07-commands)
  readonly ready: Promise<void>; // decision 267: booted, saving attached, root's role known
  focusCard(id: string): void;  // workspace.nav.focus, caller ui
  hold(reason: string): PageHold; // page hold, 05-shell §1.5 (decision 195); no-op after unmount
  unmount(): void;              // idempotent; releases the mount's holds, stops the leave guard
}
```

- `ready` (decision 267): the boot attaches the persistence loop (06 §1.2) before it resolves, so
  a write through `commands` as soon as `store` is set is saved. `ready` resolves once the boot
  resolved and the caller's role on the root is known: at once without roles (local adapter,
  backend without L4), else when `SyncStatus.access` answers the root (06 §9.1; cards are
  read-only until then). It never rejects: a failed boot goes to `onError` and the shell's Try
  again can still boot it; after `unmount` it no longer resolves. `seed` runs only on the first
  workspace, the one the boot creates in an empty directory (06 §2.2); an application that seeds
  a backend workspace it did not create awaits `ready` and seeds idempotently itself (the
  framework does not seed a backend workspace whose root has no children).
- `hold(reason)`: work that outlives its card view (an upload engine) holds the page: the shell
  shows `reason` in its chrome and a `beforeunload` guard asks the browser to confirm leaving,
  until `release()` (05-shell §1.5). A view's own work uses `ctx.holdPage` (03-views §1.7).
- `onError` gets every failure the shell shows (view throw, `reportError`, lazy load failure,
  boot failure); a throwing hook is logged. No telemetry (decision 100).
- Always multi-workspace (decision 250): there is no single-workspace mode, `storage` option or
  `chlorofil:workspace` key. Directory factories `createLocalWorkspaceDirectory(prefix =
  "chlorofil")` (one tenant `local`, keys 06 §1.4), `createBackendWorkspaceDirectory(config)` and
  `createFixedWorkspaceDirectory(storage, { id?, title? })` (exactly one workspace on a given
  `BootStorage`, no create or delete, as an L0 backend's); a custom directory supplies each
  workspace's adapter through `adapterFor`. Storage factories `createLocalStorageAdapter(key)`,
  `createLocalAuditStorage(key)` build such storage on an app's own keys.
- `assistant` absent: with `backend`, `{ endpoint: backend, requireFeature: true }`; else none.
  While no provider resolves the shell offers no assistant (decision 116). Dev builds, all shells:
  `?assistant=dev` and `window.__chlorofil.assistant.useStub(script)` (decision 89).
- The default assistant endpoint follows the active workspace (decisions 108, 143).
- App types register before mount; an unregistered `rootType` or `rootTypes` entry fails the
  mount. Built-in types are shared and ref-counted across mounts. A stored root outside
  `rootTypes` fails the load: one `console.warn`, a fresh workspace of its entry's root type,
  audit log cleared, `seed` runs on the first workspace (decision 298).
- Runtime config (`loadRuntimeConfig`) is the application's (decision 96).

### 5.2 `<chlorofil-workspace>`

Whole shell in a shadow root, vanilla DOM on core and shell-common.

| Kind | Name | Meaning |
| --- | --- | --- |
| attribute | `storage-prefix` | the local directory's key prefix, default `chlorofil` (06 §1.4) |
| attribute | `routing` | `hash` (default) or `none`: no hash sync, Back/Forward never possible |
| attribute | `layout`, `layout-user-can-change` | `cards`/`classic`; `true`/`false` |
| attribute | `workspace-id` | active workspace set by the host |
| attribute | `motion-scale` | the motion scale on the host (decision 207); wins over `options.motionScale`, applies in place |
| property | `registry`, `options` (`MountOptions`; `options.tiles` puts its geometry on the host, decision 212; `options.cardStyleSheets` adopted in its and every card's shadow root, §5.4), `directory` | inputs |
| property | `store`, `commands` | read-only |
| property | `ready` | read-only `Promise<void>`, as `ChlorofilMount.ready` (§5.1, decision 267); once it resolved, a restart (an input change, a reconnect) hands out a new one |
| method | `focusCard(id)` | |
| method | `hold(reason)` | page hold (05-shell §1.5): `{ release() }`; the leave guard runs while connected |
| event | `error` | `{ error, info }` after `options.onError`; cards dispatch bubbling composed `chlorofil-view-error` |

Hash sync (with `routing="hash"`), key controller and persistence start in `connectedCallback`
and stop in `disconnectedCallback`. It emits the outbound events (§6).

### 5.3 `<chlorofil-card card-id>`

One card (box, header, toolbar, container, view) for a given store; the workspace's stage uses it
and a host page may embed it alone. Properties `store`, `commands` (required standalone),
`iconResolver`, `config`, `titles`, `inbound`, `actions` (what it asks of its workspace shell; a
standalone card has no `⋮` or card menu); attributes `size` (`full` | `thumbnail`), `stage`; slots
`leading`, `trailing`, `banner` (decisions 91, 133).

### 5.4 Icons and styles in the WC shell

- `{ svg }` icons render as given; `{ name }` resolves through the host's `iconResolver`
  (`(name) => string`). No icon library bundled. The native shells take the same `iconResolver`;
  their packages export `./icons` (decision 282): `SHELL_ICONS`, the `<svg>` markup of the names
  the shells and the built-in types draw, and `shellIconResolver`, the resolver over it. A name
  outside the table resolves to "" and draws its text glyph.
- Each shadow root (`<chlorofil-workspace>`'s and every `<chlorofil-card>`'s) adopts the Tailwind
  stylesheet compiled from the `chlorofil` preset without token rules (constructable
  `CSSStyleSheet`, decision 91), then the app's `options.cardStyleSheets` in their order (decision
  278), so an app's card views use its own CSS without a `<style>` per mount; every root adopts
  the same sheet objects. Tokens are inherited custom properties from the host's theme or
  `theme.css`; the element ships no token values. `dark` is read from the host `<html>`.
- `cardStyleSheets` is a `ShellOptions` field of every shell; the light-DOM shells (React, Vue,
  Svelte, Solid, Lit) draw card views in the page's DOM, where the page's CSS already applies, and
  adopt nothing.
- Frameworks bind custom-element properties and events natively; React 18 needs a `ref`, which
  the React wrapper (§5.5) handles.

### 5.5 Native wrappers

The Web Components shell (§5.2) as each framework's own component (decisions 222, 238, 280), in that
framework's package; the shell, its DOM and behaviour are the element's. A wrapper takes the
element's inputs as camelCase props (`registry`, `directory`, `options`, `iconResolver`,
`storagePrefix`, `routing`, `layout`, `layoutUserCanChange`, `workspaceId`, `motionScale`), puts
them on the element before it is inserted (it starts once with them) and sets a property again only
when it changes identity (each property set restarts the shell). The events reach the framework's
handlers with the event's `detail`. A wrapper is built in pure expressions, so an app that imports
only its package's `mountChlorofil` bundles neither the wrapper nor `@chlorofil-os/elements`
(decision 328, checked by `scripts/tree-shake.mjs`).

| Framework | Package | Export | Events | Element access |
| --- | --- | --- | --- | --- |
| React 18 | `@chlorofil-os/react` | `<ChlorofilWorkspace>` (`forwardRef`, no JSX; makes the element, puts the inputs on it in a layout effect, then appends it to a `display: contents` host `<div>`; `StrictMode`'s second mount keeps it connected) | callback props `onFocusChange` … `onWorkspaceChange`, `onError` | `ref` (the element) |
| Vue 3 | `@chlorofil-os/vue` | `<ChlorofilWorkspace>` (`defineComponent`, render function) | emits `focus-change`, `theme-change`, `save-error`, `sync-status`, `tool-called`, `workspace-change`, `error` | template ref: `element()`, `focusCard(id)`, `hold(reason)` |
| Svelte 5 | `@chlorofil-os/svelte` | `<ChlorofilWorkspace>` (`.svelte`, typed as `Component`) | callback props `onfocuschange` … `onworkspacechange`, `onerror` | `bind:this`: `element()`, `focusCard(id)`, `hold(reason)` |
| Solid | `@chlorofil-os/solid` | `<ChlorofilWorkspace>` (no JSX, one render effect per input) | callback props `onFocusChange` … `onWorkspaceChange`, `onError` | `ref` (the element) |
| Lit | `@chlorofil-os/lit` | `<chlorofil-lit-workspace>` (`ChlorofilLitWorkspace`, `defineChlorofilLitWorkspace()`), reactive properties with the element's attribute names, the element in its light DOM | the outbound events bubble out of it; `error` dispatched again on it | `element`, `store`, `commands`, `focusCard(id)`, `hold(reason)` |
| Angular | — | `<chlorofil-workspace>` with `CUSTOM_ELEMENTS_SCHEMA` | — | — |

React passes `className`, Vue, Svelte and Solid `class`, to the element; the Lit element adds no
styles (the host sizes it and the element inside). The wrappers register no card types: the host
registers them (`registerBuiltInCardTypes` from `@chlorofil-os/elements`, its own) before mounting,
or passes `registry`. They import the element from `@chlorofil-os/elements` (a dependency of each
wrapper package), never bundle it. Demo pages: `test/e2e/fixtures/host/wrappers/<framework>.html`, host names
`wc-react`, `wc-vue`, `wc-svelte`, `wc-solid`, `wc-lit` (10-shell-conformance §1).

## 6 Cross-card and shell signals

No framework context between cards and shell. Channels: `ctx` functions (preferred; results
arrive as new `ctx`, 03-views §1.2 rule 3) and DOM `CustomEvent`s. Names: lowercase, hyphenated,
`chlorofil-` prefix, no colon; in `src/core/events.ts`.

Inbound (view → shell): dispatched inside the container with `{ bubbles: true, composed: true }`.
One delegated listener per workspace root resolves the owning card as the nearest
`[data-chlorofil-card]` in `composedPath()`, never from `detail`; handled as the matching tool call
with caller `ui`, then `stopPropagation()`.

| Event | `detail` | Effect |
| --- | --- | --- |
| `chlorofil-navigate` | `{ id }` | as `ctx.navigate` |
| `chlorofil-zoom-out` | `{}` | as `ctx.zoomOut` |
| `chlorofil-set-data` | `{ data }` | `setData` on the owner; full view only |
| `chlorofil-add-child` | `{ type?, data? }` | `addChild` on the owner; full view only |

Outbound (shell → host): on `<chlorofil-workspace>` or the React root `<div
data-chlorofil-workspace>`, bubbling, composed, not cancelable.

| Event | `detail` |
| --- | --- |
| `chlorofil-focus-change` | `{ id, path: CardId[] }` |
| `chlorofil-theme-change` | `{ mode }` |
| `chlorofil-save-error` | `{ message }` |
| `chlorofil-sync-status` | `SyncStatus` (06-persistence-sync) |
| `chlorofil-tool-called` | `{ caller, tool, isError, auditId? }`; no arguments |
| `chlorofil-workspace-change` | `{ workspaceId, title }` |

Iframe app cards use `postMessage`; their owner is resolved from `event.source`. Keyboard ownership
uses plain `keydown` and `defaultPrevented` (05-shell).

## 7 Packaging

Source stays in `chlorofil-os/src`; npm workspaces `chlorofil-os/packages/*`, scope `@chlorofil-os`,
published from `v*` tags to the npm registry, public, with provenance (decision 92).

| Package | Contents | Peer deps |
| --- | --- | --- |
| `@chlorofil-os/core` | `src/core`, one file per module (with the type ids `DEFAULT_CARD_TYPE`, `LINK_TYPE`, `TRASH_TYPE`, `TEMPLATES_TYPE`, `ASSISTANT_TYPE`); `sandbox-proxy.html` (02-card-types §5.3) | — |
| `@chlorofil-os/react` | `mountChlorofil`, `ChlorofilMount`, the built-in type ids core does not name (`NOTE_TYPE`, `QUERY_TYPE`, `FILE_TYPE`) and core's `ASSISTANT_TYPE`, binding, `fromReact`, storage factories, workspace directories, built-in type defs (`containerType`, `noteType`, `trashType`, `linkType`, `appType`, `assistantType`, `queryType`, `templatesType`, `fileType`), `ShellStrings`, `ShellOptions`, `ShellChrome`, `ShellDock`, the view UI types and constant (`ConfirmOptions`, `PickOptions`, `PickItem`, `PickValue`, `PageHold`, `HoldEntry`, `TIP_ATTR`; decision 195), `tailwind-preset`, `theme.css`; the wrapper `<ChlorofilWorkspace>` (§5.5, decision 280) on `@chlorofil-os/elements` | `react`, `react-dom`; optional `tailwindcss` (decision 279), `@tailwindcss/forms` |
| `@chlorofil-os/vue` | binding + adapter; the native Vue shell `mountChlorofilVue` (`mountChlorofil`'s options and `ChlorofilMount`, plus `iconResolver`; decisions 222, 236); the wrapper `<ChlorofilWorkspace>` (§5.5) on `@chlorofil-os/elements`; the host API, `tailwind-preset`, `theme.css` and `icons` (decision 282) | `vue` |
| `@chlorofil-os/svelte` | binding + adapter; the native Svelte shell `mountChlorofilSvelte` (`mountChlorofil`'s options and `ChlorofilMount`, plus `iconResolver`; decisions 222, 240); the wrapper `<ChlorofilWorkspace>` (§5.5) on `@chlorofil-os/elements`; the host API, `tailwind-preset`, `theme.css` and `icons` (decision 282) | `svelte` |
| `@chlorofil-os/solid` | binding + adapter; the native Solid shell `mountChlorofilSolid` (`mountChlorofil`'s options and `ChlorofilMount`, plus `iconResolver`; decisions 222, 241, 242); the wrapper `<ChlorofilWorkspace>` (§5.5) on `@chlorofil-os/elements`; the host API, `tailwind-preset`, `theme.css` and `icons` (decision 282) | `solid-js` |
| `@chlorofil-os/lit` | binding + adapter; the native Lit shell `mountChlorofilLit` (decisions 222, 242); the wrapper `<chlorofil-lit-workspace>` (§5.5) on `@chlorofil-os/elements`; the host API, `tailwind-preset`, `theme.css` and `icons` (decision 282) | `lit` |
| `@chlorofil-os/elements` | WC shell, its compiled shadow-root stylesheet (inlined), `theme.css`; every built-in card type with framework-free DOM views and `registerBuiltInCardTypes` (decisions 177, 220); no UI framework (packaging check `scripts/package-frameworks.mjs`) | — |

- No package bundles core, a framework or another package's entry (the wrappers import
  `@chlorofil-os/elements`, decisions 238, 280). `@chlorofil-os/core` is `src/core/index.ts`;
  `@chlorofil-os/core/<path>.js` each module, a named `exports` entry; `build:packages` fails on an
  unexported core path. The dev stub provider is not packaged.
- Every package and every plugin imports core through those specifiers and its framework by bare
  name, so the host resolves one copy of each.
- Applications import package specifiers only (decision 147).
- Styles (decisions 64, 282): `tailwind-preset` (default export + `chlorofilContent` globs of the
  package's built files) in `@chlorofil-os/react` and in each native shell package; optional
  `theme.css` with only the `:root` / `.dark` token blocks; no compiled component CSS in those
  packages (the host's Tailwind build generates it).
- Native shell hosts (decision 282): `@chlorofil-os/{vue,svelte,solid,lit}` export from their entry
  what `@chlorofil-os/react` exports for a host besides its mount, binding and adapter: the storage
  factories, workspace directories, built-in type definitions and ids, `MountOptions`, the shell
  option types and the view UI types and constant. Every shell package also exports `dockType`,
  `STAGE_HEADING_ID` and `focusStageHeading(root?)` (decision 285): the stage heading's element
  id and the shell's own focus move to it (`root` the shadow root in the Web Components shell).
  With `./tailwind-preset`, `./theme.css` and `./icons` a host of a native shell installs that
  package, `@chlorofil-os/core`, its framework and Tailwind 3, and neither `@chlorofil-os/react`
  nor React.
