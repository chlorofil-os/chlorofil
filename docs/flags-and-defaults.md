# Flags and Defaults

Everything gated behind a flag or opt-in option, and every default when mounted with no
configuration (`options = {}`). Source of truth:
`chlorofil-os/src/core/` and `chlorofil-os/src/shell-common/`.

## 1. Feature flags (`BootOptions.flags`)

Defined in `chlorofil-os/src/core/flags.ts` (`DEFAULT_FLAGS`,
[08-assistant §4](../specs/spec/08-assistant.md)), passed via `MountOptions.flags`.

| Flag | Default | Effect when `true` |
| --- | --- | --- |
| `external.webmcp` | `false` | Registers tools exposed to `external` on `document.modelContext` (`navigator.modelContext` fallback) via `registerTool(tool, { signal })` in `core/browser/webmcp.ts` (Chrome 149+ origin trial or `chrome://flags/#enable-webmcp-testing`; cross-origin iframes need `allow="tools"` Permissions Policy, otherwise `NotAllowedError` logs one info line and stops). |
| `iframe.appTools` | `false` | Exposes an iframe app's declared `appCapabilities.tools` as `card.<type>.<tool>` while mounted (`core/browser/appBridge.ts`, `appHost.ts`). |
| `assistant.a2ui` | `false` | Registers the declarative `a2ui` card type (`registerA2uiType()` in `builtins/register.ts`). |
| `assistant.htmlApps` | `false` | Allows `assistant` and `external` callers to create/import/act on iframe cards with inline `html` (`htmlAppProblem()` in `core/flags.ts`). |

## 2. Backend capability levels and `features.*` (`GET /capabilities`)

Only with `MountOptions.backend` (`HttpStorageConfig`,
[06-persistence-sync §8](../specs/spec/06-persistence-sync.md)); without it, the client runs in
`localStorage`. Schema: `Capabilities` in `core/contract/openapi.ts`.

| Gate | Default | Effect when advertised by backend |
| --- | --- | --- |
| `levels` `L0` | Required on backend | Document-mode workspace persistence (`core/sync/document.ts`). |
| `levels` `L1` | Off | Enables multi-workspace `GET/POST/DELETE /workspaces` (`core/browser/workspaces.ts`) and gates `schemasWrite`, `activity`, `history`. |
| `levels` `L2` / `L3` | Off | Switches `HttpStorageAdapter` from document mode to replication sync engine (`L2`) and realtime SSE stream (`L3`, `core/browser/http.ts`). |
| `levels` `L4` | Off | Enables sharing, grants, link tokens (`#/s/<token>`), and `GET …/people` (`core/browser/shareClient.ts`, `services.ts`). |
| `levels` `L5` | Off | Enables blob upload/read/delete and `ctx.blobs` (`core/browser/blobs.ts`). |
| `features.schemasWrite` | `false` | Publishes registered card type metadata and actions via `PUT …/schemas` when `L1` is present (`core/browser/httpClient.ts`). |
| `features.import` | `false` | Sends replacing workspace imports to `POST …/import` (`core/browser/httpClient.ts`, `document.ts`, `engine.ts`). |
| `features.streamTicket` | `false` | Fetches a stream ticket / token for the SSE `EventSource` (`core/browser/syncTransport.ts`). |
| `features.assistant` | `false` | Turns on the HTTP assistant provider when `backend` is passed without an explicit `assistant` option (`core/browser/providers/available.ts`). |
| `features.activity` | `false` | Switches the `activity` card to the backend feed when signed in with `L1` (`core/browser/services.ts`, `shell-common/activity.ts`). |
| `features.notifications` | `false` | Enables the inbox bell, per-user stream, notification channels, preferences, and Web Push when signed in (`core/browser/services.ts`). |
| `features.history` | `false` | Enables server-backed card version history (`GET …/cards/{id}/history`) when `L1` is present (`core/browser/services.ts`). |
| `features.directoryEvents` | `false` | Follows the user stream for workspace, tenant and membership changes when signed in (`core/browser/workspaces.ts`, decisions 252, 311). |
| `features.tenantCreate` | `false` | Enables `workspace.tenant.create` (`POST /tenants`, `core/browser/workspaces.ts`, decision 315). |
| `features.export` | `false` | Declared on the OpenAPI `Capabilities.features` schema (not branched on in client code). |
| `features.importAsync` | `false` | Declared on the OpenAPI `Capabilities.features` schema (not branched on in client code). |

## 3. Opt-in options and switches (`MountOptions` / `<chlorofil-workspace>`)

| Feature / Option | Default | How to enable / override |
| --- | --- | --- |
| Built-in card types | `true` on JS mounts (`mountChlorofil*`), **none** on `<chlorofil-workspace>` and wrappers (`src/wrappers/*`) | Pass `builtInTypes: false` on JS mounts to register none; on WC/wrappers, register types manually (e.g. `registerBuiltInCardTypes()`) or via `registry` before boot. |
| AI Assistant | Off (`undefined`, not offered; `ui.assistant.open` unregistered) | Pass `assistant: { provider }`, `assistant: { endpoint }`, or a `backend` advertising `features.assistant` (`false` disables explicitly). |
| Bottom dock slot | `false` (`dock.bottom` off; side slot only) | Pass `dock: { bottom: true }` (every shell with a dock, decision 247). |
| Docked card's placeholder tile | `true` (a "Docked" tile stays in the card's place) | Pass `dock: { placeholder: false }` to leave docked cards out of their parent's grid and canvas (decision 322). |
| Multi-workspace | Always on (decision 250): tenant `local`, the local directory | Pass `directory` (a `WorkspaceDirectory`; `createFixedWorkspaceDirectory(storage)` for one workspace on the app's own keys) and `maxLoaded` (default 5). WC: `directory` prop, `storage-prefix` attribute. |
| Backend storage / sync | Off (local `localStorage`) | Pass `backend: { baseUrl, workspaceId, ... }`: the backend's directory (a `directory` option wins over `backend`). |
| Initial seed | None (empty `root` container) | Pass `seed: (registry) => ...` (runs once on fresh boot, headless, not recorded in audit log). |
| Iframe sandbox origin | `undefined` (opaque `null` origin) | Pass `sandboxOrigin` (must be an `http:`/`https:` origin different from `location.origin`). |
| Error hook | `undefined` | Pass `onError: (error, info) => void`. |
| Custom root type | `"container"` (`DEFAULT_CARD_TYPE`) | Pass `rootType: "<registered-type>"`. |
| `ShellChrome.cardIdLine` | `false` | Set `chrome: { cardIdLine: true }` to show UUID line under full-view titles. |
| `ShellChrome.openGlyph` | `false` | Set `chrome: { openGlyph: true }` to show the decorative maximize glyph on icon cells and preview rows. |
| `tabs` close action | `"trash"` (`layoutOptions.close` unset) | Set container `layoutOptions.close = "delete"` to delete the closed child for good instead of leaving it in the trash. |
| Debug overlays | `[]` (`ui.debugModes` unset) | Toggle `"grid"` / `"spacing"` in the `debug` card (`ui.debug.set`). |
| Tool approval policy | `undefined` (every confirming non-`ui` call prompts) | Pass `confirm: { allow: [{ caller, tools }] }` on `BootOptions` / `MountOptions`. |
| Other origins' WebMCP tools | `undefined` (none offered) | Pass `webmcpTools: { fromOrigins: ["https://tools.example"] }` on `BootOptions` / `MountOptions`: `workspace.webmcp.list` / `.call`, the first call to an origin asks the user's consent (`core/browser/webmcpTools.ts`, decision 308). |
| WC URL routing | `"hash"` | Set attribute `routing="none"` on `<chlorofil-workspace>` (uses `NO_HISTORY`, no hash sync). |

## 4. Defaults for no-config ChloroFilOS

### 4.1 Workspace, tree & card defaults

| Setting | Default | Source |
| --- | --- | --- |
| Built-in types (JS mounts) | All 14: `container`, `note`, `link`, `trash`, `templates`, `app`, `assistant`, `query`, `file`, `activity`, `shortcuts`, `approvals`, `debug`, `dock` | `builtins/index.ts`, `builtins/register.ts` |
| Root card | `id: "root"`, `title: "ChloroFilOS Workspace"`, `autoTitle: false`, `type: "container"`, `data: {}`, `children: []` | `core/workspace.ts` (`initialTree`) |
| Root capabilities | `{ canDelete: false, canResize: false, canMove: false }` (other capabilities `true`) | `core/workspace.ts`, `core/model.ts` |
| Default card capabilities | All `true` (`canRename`, `canDelete`, `canResize`, `canMove`, `canDock`, `canMoveOut`, `canCopy`, `canAddChildren`, `canMoveChildren`, `canMoveChildrenOut`) | `core/model.ts` (`DEFAULT_CAPABILITIES`) |
| Default child type (`Plus`) | `"container"` (`DEFAULT_CARD_TYPE`) | `core/model.ts`, `shell-common/containerData.ts` |
| Container child layout & preview | Child layout `"grid"`, thumbnail preview `"icons"` | `shell-common/containerData.ts` |
| `tabs` layout defaults | First child active (`layoutOptions.active` unset); close trashes (`close` unset); `+` new-tab button shown (`newTab !== false`, hidden on `dock` cards) | `shell-common/tabsLayout.ts`, `TabsLayout.tsx` |
| Initial `ui` state | `focusId: "root"`, `expandedRows: ["root"]`, `recent: []`, `pinned: []`, `theme: "dark"` | `core/workspace.ts` (`initialState`) |

### 4.2 Storage, persistence, audit & trash

| Setting | Default | Source |
| --- | --- | --- |
| Workspace and audit keys (local) | `chlorofil:workspace:<id>`, `chlorofil:audit:<id>` | `core/browser/workspaces.ts` |
| Directory keys (local) | `chlorofil:tenant:active`, `chlorofil:tenant:local:workspaces`, `chlorofil:tenant:local:workspaces:active`; device prefs `chlorofil:device` | `core/browser/workspaces.ts` |
| Directory keys (backend) | `chlorofil:tenant:active`, `chlorofil:tenant:<t>:workspaces:opened`, `chlorofil:tenant:<t>:workspaces:active` (`<t>` is `local` until `/me` answers, decision 313) | `core/browser/workspaces.ts` |
| Multi-workspace `maxLoaded` | `5` workspaces (`MAX_LOADED`) | `shell-common/workspacesBoot.ts` |
| Persistence debounce / max wait | `300 ms` trailing / `2000 ms` max wait; flushes on `visibilitychange` (hidden) and `pagehide` | `core/browser/storage.ts` (`createPersistence`) |
| Persisted size warning | `4 MiB` (`4,194,304` UTF-16 code units, `PERSISTED_SIZE_WARNING`) | `core/persistedSize.ts` |
| Audit / undo limits | `200` entries, `1 MiB` (`1,048,576` chars), `1000 ms` coalesce on `workspace.card.setData` | `core/audit.ts` |
| Trash retention & purge | `30` days (`DEFAULT_RETENTION_DAYS`); purged at boot and every `1 h` (`3,600,000 ms`) | `core/trash.ts`, `shell-common/bootParts.ts` |
| Backend poll interval | `30 s` (`POLL_DEFAULT_S`, clamped by `limits.pollMinSeconds` and `>= 1 s`) | `core/browser/http.ts` |

### 4.3 Shell layout, chrome, theme, motion & geometry

| Setting | Default | Source |
| --- | --- | --- |
| Shell layout (`LayoutOptions`) | `{ default: "cards", userCanChange: true }` | `core/model.ts` (`DEFAULT_LAYOUT_OPTIONS`) |
| Navigation panel visibility | Unset (`false` / closed in `cards`; `true` / open in `classic`) | `core/selectors.ts` (`selectPanelOpen`) |
| Navigation panel width | `288px` initial (`min: 240`, `max: 480`) | `core/model.ts` (`PANEL_WIDTH`) |
| Side dock width | `360px` initial (`min: 280`, `max: 640`) | `core/model.ts` (`DOCK_WIDTH`) |
| Bottom dock height (when enabled) | `280px` initial (`min: 200`, `max: 480`) | `core/model.ts` (`DOCK_HEIGHT`) |
| Routing | Browser hash sync (`historySteps`) | `shell-common/boot.ts`, `elements/workspace.ts` |
| Theme | `"dark"` (`"system"` falls back to `"dark"` without `matchMedia`) | `core/workspace.ts`, `core/selectors.ts` |
| `ShellChrome` | `numbers: true`, `cardIds: true`, `crumbTrail: true`, `recent: true`, `cardIdLine: false`, `openGlyph: false`, `dragOpacity: 0.7`, `dragSourceOpacity: 0.3` | `shell-common/strings.ts` (`shellConfigOf`) |
| Transfer (`ShellTransfer`) | `{ import: true, export: true }` | `shell-common/strings.ts` (`shellConfigOf`) |
| Strings & locale | `DEFAULT_SHELL_STRINGS` (English), `locale: undefined` (browser locale) | `shell-common/strings.ts` |
| Motion scale | Unset on mount (inherits `--chlorofil-motion-scale`, fallback `1`; `0` when `prefers-reduced-motion: reduce`) | `shell-common/motion.ts` |
| Single-key shortcuts (`?`) | On (`ui.singleKeys` unset; `false` disables) | `core/model.ts`, `core/browser/keys.ts` |
| Recent cards cap | `10` (`MAX_RECENT`) | `core/model.ts` |

### 4.4 Bento tiles, query & notification defaults

| Setting | Default | Source |
| --- | --- | --- |
| Tile span | `1×2` (`DEFAULT_TILE_SPAN`; `thumbnailSize` shorthand: `compact` `1×1`, `regular` `1×2`, `wide` `2×2`) | `core/tiles.ts` |
| Grid geometry CSS fallbacks | `column: 288px`, `row: 148px`, `gap: 24px` (unset on mount unless configured) | `core/tiles.ts` (`TILE_GEOMETRY`) |
| Tile limits & modes | `maxCols: 3`, `maxRows: 3` (hard max `TILE_SPAN_MAX = 6`), `packing: "ordered"`, `fit: "row"`, `clamp: "shrink"`, `storage: "card"` | `core/tiles.ts` (`tileConfigOf`) |
| Tile scope & resize | `scope: { layouts: ["grid"], docked: true }`, `resize: { handle: true, menu: true, keys: true }` | `core/tiles.ts` (`tileConfigOf`) |
| Tile presets | `Small 1×1`, `Medium 1×2`, `Tall 1×3`, `Wide 2×2`, `Large 2×3`, `Banner 3×1` | `core/tiles.ts` (`DEFAULT_TILE_PRESETS`) |
| Query limits | `QUERY_LIMIT = 100` (query default), `MAX_QUERY_LIMIT = 500` (hard max / export / query cards) | `core/query.ts`, `core/tools/queryTool.ts` |
| Notification preferences | `{ matrix: {}, digest: "instant" }` | `core/notifications.ts` (`DEFAULT_PREFERENCES`) |
