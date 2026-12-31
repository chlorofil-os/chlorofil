# 06 Persistence, sync and backend contract

Storage adapters, load, export / import, offline shell, the backend contract, access, attachments
and server-side history. Model: [01-model](01-model.md); tools: [07-commands](07-commands.md).

## 1 Storage adapter

### 1.1 Interface

```ts
export interface PersistedState { tree: CardNode; ui: UiState }
export interface StorageAdapter {
  load(): Promise<PersistedState | null>;                // null = nothing stored
  save(state: PersistedState): Promise<void>;            // rejects on failure
  subscribe?(listener: (state: PersistedState) => void): () => void;
  setLive?(live: boolean): Promise<void>;                // stop / restart the live connection
  replace?(state: PersistedState): Promise<void>;        // import (§3.3)
  share?: ShareApi;                                      // L4 (§9.3)
  services?: BackendServices;                            // §8
}
```

The shell picks one at startup: backend config (§8) → `HttpStorageAdapter`
(`core/browser/http.ts`), else `localStorageAdapter` (`core/browser/storage.ts`). Both are core,
framework-free, driven by a store subscription; the shell renders a blank frame until `load()`
resolves.

- **Local**: key `chlorofil:workspace:<id>` (§1.4); `subscribe` on the `storage` event dispatches
  `replaceWorkspace` when the value passes §2.2. The tab takes the other tab's tree, keeps its own
  `ui` pruned of missing cards (pins included, decision 66) except `ui.theme`, which it takes
  (decision 68). Reports only `saved` and `error`.
- **HTTP**: `GET /capabilities` sets the mode. L0/L1 **document mode**: `load` = `GET
  …/document` (ETag), `save` = `PUT` with `If-Match` (`If-None-Match: *` first), `subscribe`
  polls with `If-None-Match` every `max(pollSeconds, limits.pollMinSeconds)` while visible (from
  the capabilities on when they arrive late); a 200 or a 412 merges (§7.3). L2/L3 **sync mode**:
  `save` diffs into the outbox, the engine pushes, pulls and (L3) streams (§7).
- **`ui` stays on the device** in both modes (decision 327). Document mode `PUT`s the tree alone (no
  `ui`; `ui` is optional in the contract's `WorkspaceDocument`), and a save that changes only `ui`
  writes only the cache, no `PUT`. `load` and every adopted or merged server document use the
  device's cached `ui`, pruned to the tree; the server document's `ui` (pruned, `toolApprovals`
  dropped) only when the device has none: its first load, or a document written by an older
  client. `ui.theme` is device `ui` like the rest: another device's theme never applies. The
  local adapter is unchanged: `ui` is stored with the tree.
- **Cache** (decision 268): IndexedDB, database `chlorofil-cache`, store `records`, keys `[scope,
  key]`; scope `chlorofil:cache:<origin-hash>:<ws>[:<principal>]` (document mode: records `etag`,
  `server`, `pending`, device `ui`; a cache without `ui` takes the cached document's) or `…:sync` (sync mode: one record per shadow card `s:<id>` and per outbox
  entry `o:<mutationId>` with its place in the outbox, plus `checkpoint`, `title`, device `ui`).
  - A change writes only the records it touched, the changes of one turn in one transaction. `load`
    reads the cache before the mode starts and resolves offline; pending edits survive reload.
  - A failed write sets `SyncStatus.cacheFailed` (§1.3) and the next write rewrites the cache whole;
    the first that succeeds clears it. No IndexedDB (not a browser): the cache lives in
    memory.
  - `<principal>` = `u<hash of /me id>`, else `t<hash of bearer token>`, none for cookie auth
    without `/me` or no auth; resolved after `/capabilities`, recorded in `localStorage` under
    `…:<ws>:principal` (the only `localStorage` entry under the prefix) and reused when
    unresolvable. Other principals' caches and audit logs for that origin and workspace are deleted.

### 1.2 Debounced persistence

(decisions 43, 54.) No action saves synchronously. One trailing timer per loop: 300ms after the
last change, max wait 2s (a crash loses ≤ 2s of edits); only the latest state is saved. Flush now on
`visibilitychange` → hidden, `pagehide`, before import, before Export and before applying any
external state. Sync mode: the debounce times the diff into the outbox; `save` writes the outbox
before resolving, so local edits rebase on top of remote state. Local `storage` event: flush first;
if that write lands, ignore the event, else apply the value now stored (last write wins). Audit and
undo record at dispatch. The boot attaches the loop before it resolves, so every change after load is
saved; unmount flushes and stops it (decision 267).

### 1.3 Save failure and sync status

Save failure (quota, disabled storage): persistent `role="alert"` banner "Not saved — storage
full or unavailable. Export your workspace." under the stage title bar (`cards`) or in the top bar
(`classic`); `<html data-save-failed>`. HTTP: network failure is `offline`; 4xx other than
409/412 is `error` with the Problem `title`. A backend's device cache that could not be written
(`cacheFailed`, §1.1; decision 268): `role="status"` banner `cacheFailed` "This device's offline
copy could not be saved. Changes not yet synced may not survive a reload." in the same place, until
a cache write succeeds; the save failure outranks it, it outranks the size warning (05-shell §10).

```ts
export interface SyncStatus {         // WorkspaceState.sync, not persisted; absent = saved
  state: "saved" | "syncing" | "offline" | "conflict" | "error";
  pending: number;
  conflicts: { id: CardId; title: string; fields: string[] }[]; // MERGE_FIELDS names + place
  lastSyncedAt?: string;
  message?: string;                   // Problem title for "error"
  loginUrl?: string;                  // after a 401 (§5.1)
  cacheFailed?: boolean;              // the device cache's last write failed (§1.1)
  rejected?: { id: CardId; title: string; code: string; message: string }[]; // one-shot, §7.1
  dropped?: { id: CardId; title: string }[];                                // one-shot, §7.3
  access?: { roles: Record<CardId, Role | null> };                          // L4, §9.1
  gone?: "deleted" | "lost";          // the backend no longer serves the workspace (§7.1 step 4)
}
```

`setSyncStatus` is dispatched only by the persistence loop, which saves only on `tree` / `ui`
changes. The adapter exposes `onStatus(listener)` and `resolveConflict(id, "mine" | "theirs")`;
`createPersistence(store, adapter)` forwards both. Events: `chlorofil-sync-status` on every
change, `chlorofil-save-error` on entering `error`. Indicator (workspace menu, `classic` top bar):
`Check` "Saved", `RefreshCw` "Syncing…", `CloudOff` "Offline — N changes pending",
`AlertTriangle` "N conflicts" (opens the conflict dialog), the banner for `error` (with "Sign in"
on `loginUrl`). The polite live region announces `offline`, `conflict` and `error` only.

### 1.4 Workspaces and tenants

(decisions 105–108, 143, 248–252.) Always on.

- Keys: `chlorofil:tenant:active`, `chlorofil:tenant:<t>:workspaces` (the tenant's directory),
  `chlorofil:tenant:<t>:workspaces:active`, `chlorofil:workspace:<id>`, `chlorofil:audit:<id>`,
  `chlorofil:device`; the older `chlorofil:workspace`, `chlorofil:workspaces` and
  `chlorofil:workspaces:active` are not read (no migration). First boot stores tenant `local` and
  one seeded workspace.
- `WorkspaceDirectory` (`list(tenantId?)`, `create`, `rename`, `remove`, `adapterFor`, `lastActive`,
  `setLastActive`; optional `principal`, `tenant`, `activateTenant`, `retitled`, `subscribe`,
  `subscribePrincipal`, `tenants` (the tenant and member operations), `manages`) is local (one
  tenant `local`) or the backend's (§5.5): each backend workspace has its own adapter, audit stays
  local; only the active one is live.
- A workspace switch flushes the active slice, a tenant switch every loaded slice; a failed flush
  refuses it `notSaved`. A tenant switch then unloads them and opens the new tenant's last active
  workspace (an empty tenant opens its empty state, no workspace created; decision 319).
- The backend directory (decision 313) reads the user and tenants from `GET /me`, keeps the active
  tenant on `chlorofil:tenant:active` (the first of `me.tenants` when the stored one is gone), lists
  `GET /workspaces?tenant=` and creates with `tenantId`; without a signed-in user it stays on tenant
  `local`, unscoped. Where the backend offers `directoryEvents` it follows the user stream
  (`directory.changed`, `membership.changed`, §9.6), re-listing on each and on the first connect;
  `user.reset` (events were lost) lists and reads `/me` again. A first `/me` that fails is asked
  again (1 s → 30 s, at once on `online`), but not after a 401, 404 or 501.
- Backend unreachable: it lists one workspace, the device's last active one (of the tenant chosen
  last), else the configured `workspaceId`, opened from its adapter's cache; with neither the boot
  fails (Try again). The first `/me` answer sets the scoping and the tenant, then it lists again;
  the boot opens that tenant, with no lost-access notice when it leaves `local` (decision 321).
- Another tab's directory and device prefs apply (theme rule included); each tab keeps its own
  active tenant and workspace.

## 2 Load

### 2.1 Shape changes

No stored version, no migrations (decisions 60, 61): a shape change resets stored data to the
initial workspace. Dev builds (`src/main.tsx`, parameter removed after use): `?reset` removes
every `chlorofil:*` key; `?workspace=<name>` loads `/test/e2e/out/workspaces/<name>.json` checked as an
import into the active workspace, UI state and audit cleared (missing or invalid → console warning,
normal boot); `?maxLoaded=<n>` sets `maxLoaded` (decision 250).

### 2.2 Load checks

Missing → initial workspace. Not JSON or not the current shape (every required `PersistedState`,
`CardNode`, `UiState` field with its type, §3.1 tree rules, no defaults filled) → initial
workspace and one `console.warn`. `getItem` throws → initial workspace and the save banner. Then:
`data` per type; `ui.dismissedActions` must be a string array (unknown ids dropped); `ui.singleKeys`
only `false`; `ui.debugModes` an array of debug modes (decision 216); a second trash card fails;
`binned` `{ bin, from, index ≥ 0, at: ISO }` exactly on bin items (01-model §4: `"trash"` on the
trash's direct children, `"archive"` on an archive owner's binned children; `from` need not exist).
Placement rules are not load checks (decision 95). Each slice loads on first open with the root-type
check, the seed rule and, after load, its purge.

Seed: only the first workspace, which the boot creates in an empty directory: fresh, or stored by
the directory with a root without children (a backend's `POST /workspaces`), which is seeded in
place and saved at once (decision 267); without a backend also the only listed workspace when
nothing valid is stored for it (a fixed directory's, decision 250). Any other listed workspace is
never seeded. A backend directory opens the configured `workspaceId` first on a device that has no
last active workspace, and creates the first workspace of an empty listing under that id (a new
id when the backend answers 409) (decision 329).

## 3 Export and import

### 3.1 JSON

- **Export** (`Download`): `chlorofil-<title slug>-YYYY-MM-DD.json`, the workspace's title
  (always several workspaces, decision 250; `chlorofil-workspace-YYYY-MM-DD.json` for an empty
  slug) = `{ format: "chlorofil.workspace", exportedAt, tree }`; no `ui`, no version; flushed
  first; a file result (decision 167) the shell downloads for caller `ui`. Blobs export as
  references (§10).
- **Import** (`Upload`, root empty state): `importNotJson`, `format` check, `parseTree` (unique
  ids, root `"root"`, complete nodes); the root's type must be one of the mount's `rootTypes` for
  an import as a new workspace, the open root's type for one into the current workspace (01-model
  §9, decision 298), else refused; a non-object `file` is `invalidImport`; failures show the first
  error (`importFailed`). Confirm "Replace the current workspace (N cards) with the imported
  one (M cards)?" → flush → `replaceWorkspace` with fresh UI state (focus root, nothing recent /
  pinned / expanded but root), device prefs kept, undo cleared. Replace, never merge (decision 14);
  placement rules unchecked (decision 95).
- Multi-workspace (decision 108): `into: "new" | "current"` (default `new`, "Import as new
  workspace"): a new workspace with the title and root type of the file's root, ids kept. An
  import as new asks `workspace.directory.create` and is refused with it (a directory that does
  not manage workspaces, decision 324); the confirmation then offers only "into the current
  workspace". `transfer: { import: false }` / `{ export: false }` refuse import / both exports
  for every caller (decision 325).

### 3.2 Markdown

`workspace.export.markdown` (decision 100): whole workspace as one outline
`chlorofil-workspace-YYYY-MM-DD.md`, a file result (decision 167): downloaded for caller `ui` only,
the text in `structuredContent.file.text` for all. Card = heading at its depth (root `#`), past
depth 6 a list item `- title: text`; then `describe(data)`. Titles escape `[`, `]`, `\`, leading
`#`. Link cards become links to the target heading's GitHub-style anchor (repeats `-1`, `-2`),
plain text when not exported. Bins and the templates card are left out. No subtree export.

### 3.3 With a backend

Export stays client-side. Import calls `StorageAdapter.replace`: with `features.import`, `POST
…/import` with `If-Match` (document mode on its ETag, then a `PUT` of the tree, for the dock cards
an export file leaves out; sync mode reads the ETag from `GET …/document`, imports, rereads from
no checkpoint); else the normal save path.

## 4 Offline shell and Web Push

The framework registers no service worker and ships no manifest (decision 147). Against the
host's worker: `push` (`{ title, body, cardId?, workspaceId? }`) → `showNotification`;
`notificationclick` posts `{ type: "chlorofil:open", cardId, workspaceId }` to an open window
(`onNotificationOpen` → `workspace.nav.focus`), else opens `#/w/<ws>/c/<id>` (`#/c/<id>` without
a `workspaceId`). `subscribePush` (`core/browser/push.ts`,
`capabilities.notifications.webPush.vapidPublicKey`) runs only from the settings' "Turn on push".

## 5 Backend contract

Assistant attachments require L5. An absent `limits.assistantAttachmentMimes` disables upload.
`assistantMaxAttachments` applies per message, the smaller of `assistantMaxAttachmentBytes` and
`maxBlobBytes` per file. Unsupported attachments return 422 `unsupported-attachment`.

### 5.1 Conventions

No backend technology is chosen (decision 33). `contract/openapi.yaml` (OpenAPI 3.1),
`contract/asyncapi.yaml` (AsyncAPI 3), `contract/README.md`. The YAML wins for wire shapes, this
file for client behaviour. Unversioned (decision 61; `info.version` `"0.0.0"`). Clients ignore
unknown fields, events and features.

| Concern | Rule |
| --- | --- |
| Errors | RFC 9457, `type` = `urn:chlorofil:problem:<slug>`; clients branch on `type` only |
| Auth | declared, not mandated; `capabilities.auth`: `none`, `bearer`, `cookie` (`cookieName`, `csrf: { cookie, header }`), any with `loginUrl`; the 401 link is the `loginUrl` of the scheme in use (`bearer` with `getToken`, `cookie` with `credentials: "include"`), else of the first scheme that has one (decision 272); `/capabilities` is public |
| Concurrency | strong `ETag: "<rev>"`; `If-Match` on writes; stale 412 `precondition-failed` (`currentRev`, `null` when missing); absent 428 |
| Patch | JSON Merge Patch on `PATCH …/cards/{id}`; `data` holds no null-valued members |
| Ids | client UUIDs; retried create: same content 200, different 409 `id-conflict` |

Code: `src/core/contract/` (generated types + hand-written CloudEvent types), `src/core/sync/`
(pure: flatten, orderKey, diff, merge, outbox, connection, engine, `createDocumentMode`, cache
records; I/O only through `SyncTransport` / `DocumentTransport` / `BackendLink` and `CacheStore`),
`src/core/browser/` (transports, `httpClient`, `cacheDb` (IndexedDB), `shareClient`,
`services`).

### 5.2 Capability levels

Paths under `/workspaces/{ws}/…` (decision 37). Each operation has `x-chlorofil-level`; an
unadvertised one is 501 `not-implemented`. The client uses only advertised levels and features.

| Level | Requires | Operations |
| --- | --- | --- |
| L0 Document | — | `GET /capabilities`; `GET`/`PUT …/document` |
| L1 Tree | L0 | `GET`/`POST /workspaces`; `GET`/`DELETE /workspaces/{ws}`; `GET …/cards/{id}?depth`; `POST …/cards`; `PATCH`/`DELETE …/cards/{id}`; `POST …/cards/{id}/move`; `GET …/schemas`; `GET /tenants`, `GET`/`PATCH /tenants/{tenantId}`, `POST /tenants` (feature `tenantCreate`) |
| L2 Sync | L1 | `GET …/sync/pull?checkpoint&limit` → `{ changes, checkpoint, hasMore }`; `POST …/sync/push` → `{ applied, conflicts, rejected }` |
| L3 Stream | L2 | `GET …/sync/stream` (SSE); `POST …/sync/stream-ticket` |
| L4 Share | L1 | grants, links, `POST /links/{token}`, `GET …/cards/{id}/permissions`, `GET …/people` (§9); tenant members (§5.5) |
| L5 Blobs | L0 | `POST …/blobs`, `GET`/`DELETE …/blobs/{blobId}` (§10) |

`GET /capabilities` → `levels`, `features`, `auth`, `conflictPolicy` (`client` | `server-lww`),
`limits` (`maxDocumentBytes`, `maxCardDataBytes`, `maxPushMutations`, `maxPullLimit`, `maxDepth`,
`tombstoneRetentionSeconds`, `mutationIdRetentionSeconds`, `streamMaxSeconds`, `pollMinSeconds`;
`assistantMaxRequestBytes`, `assistantMaxTools`; L5 `maxBlobBytes`; `history`
`historyRetentionSeconds`). Features: `schemasWrite`, `export`, `import` (replace, `If-Match`),
`importAsync` (202 + `GET /jobs/{id}`), `streamTicket`, `assistant` (08-assistant §5), `activity`,
`notifications`, `history` (§11), `directoryEvents` (§9.6), `tenantCreate` (§5.5). `GET /me` needs an auth scheme other
than `none`.

**Schemas**: `GET …/schemas` returns per type `acceptsChildren`, `allowedParents`, `maxChildren`,
`maxPerParent`, `singleton`, `privatePaths` (§9.4) and `actions` (`title`, `description`,
`inputSchema`, `outputSchema?`, `annotations`) as published by `PUT …/schemas`; stored, never
run. Published once per capabilities fetch; network, 5xx, 429, 412 retry 1s → 60s ±20% until it
lands; other refusals are final (decision 125).

### 5.3 Activity, notifications, watches

Wire details in `contract/README.md`. `activity` (L1+, auth ≠ `none`): `GET
…/activity?cursor&limit&cardId&actor&since`, entries `{ id, at, actor: { id?, name?, kind: user |
assistant | external | app | system }, operation: create | update | move | delete | replace,
tool?, auditId?, cardIds, summary, undoable }`, newest first, readable cards only;
`activity.appended` on the stream. Push mutations carry `meta: { tool, auditId?, caller }`
(`noteWrite`), one entry per `auditId`; a `PUT …/document` carries `meta` only when exactly one
audited tool call wrote cards since the last save (decision 127). `notifications` (auth ≠
`none`): connectors in `capabilities.notifications`, inbox `/me/notifications`, user stream `GET
/me/stream` with replay or `user.reset` (decision 128), `POST …/notifications` with `deliverAt` /
`key` (scheduled, `…/notifications/scheduled[/{key}]`; many in one `POST …/notifications/batch`, a
receipt or problem per item, decision 306), user and workspace channels, preferences
(`digest`, `quietHours`; decision 131), push subscriptions, watches `/me/watches` (decisions 103,
130). Server kinds: `share.granted`, `link.redeemed`, `sync.conflict`, `sync.rejected`,
`card.changed`, `card.deleted`; others are the application's.

### 5.4 Problems and server tree rules

| Status | Slugs |
| --- | --- |
| 400 / 401 / 403 | `validation-failed` (`errors: [{ pointer, detail }]`), `tenant-required` / `unauthenticated` / `forbidden`, `not-member` |
| 404 / 405 | `not-found` (tombstones, unknown blobs) / `method-not-allowed` (`Allow`) |
| 409 | `id-conflict`, `parent-not-found`, `move-cycle`, `type-not-accepted`, `card-immovable`, `card-undeletable`, `root-immutable`, `last-owner`, `last-admin`, `card-kept`, `parent-closed`, `parent-full`, `singleton-exists` |
| 410 / 412 / 428 | `checkpoint-expired`, `link-expired`, `workspace-gone` (decision 300) / `precondition-failed` / `precondition-required` |
| 413 / 415 / 429 / 500 / 501 | `payload-too-large` / `unsupported-media-type` / `rate-limited` / `server-error` / `not-implemented` |

Enforced on create, move (a reorder is a move) and push (decision 95). Cycle, root, `canMove`,
`canDelete` and record flags always; type rules only for types published by `PUT …/schemas`
(else the client reducer guards). Trash, archive and restore are not moves (01-model §6): a card
going into the trash or an archive (`binned`) is not checked, and a restore checks only the
arrival. `card-undeletable`: `canDelete: false`, except a bin item (01-model §3) and the `dock`
card, which core deletes once empty (02-card-types §4). `card-kept`: card `canMoveOut: false` or parent
`canMoveChildrenOut: false` on a leave. `card-immovable`: parent `canMoveChildren: false`.
`parent-closed`: into a `canAddChildren: false` or locked card (the `dock` card under the root,
and a `link` into the `dock` card, its tab, are taken). `parent-full`: `maxChildren` /
`maxPerParent`, counting live children (bin items left out). `singleton-exists`: `singleton`, one
outside the bins. `type-not-accepted`: `allowedParents`,
`acceptsChildren`. `canCopy` is not a server rule.

### 5.5 Workspaces and tenants

Needs L1 (decisions 107, 251, 298, 311). L0 keeps its configured workspace in tenant `local` (one
`console.info`).

- **Workspaces**: `GET /workspaces?tenant=` (every page), `POST /workspaces` `{ id, title,
  tenantId, rootType? }`, rename by `PATCH …/cards/root`, `DELETE /workspaces/{ws}` (`If-Match`
  optional; root `owner` or tenant `admin` at L4, else any writer; cards tombstoned, then 410
  `workspace-gone` on every `/workspaces/{ws}…` call). `Workspace` carries `tenantId` (required),
  `rootType` and the caller's root `role`. A deleted workspace's id stays taken
  (`POST /workspaces` 409 `id-conflict`).
- **Tenants**: `GET /tenants`, `POST /tenants { name }` (L1, optional: absent = tenants provisioned
  by the backend; the creator its admin), `GET` / `PATCH /tenants/{t}`
  (`PATCH /tenants/{tenantId}`: a merge patch with `If-Match`, admin). Ids are opaque and
  server-assigned. `GET /me` adds `tenants: [{ id, name, role }]`.
- **Members** (L4): `GET` / `POST /tenants/{t}/members`, `PATCH` /
  `DELETE /tenants/{t}/members/{userId}` (`member | admin`; `last-admin` when the last admin would
  go). A member is `{ userId, name, email?, role }`, added by a `user` or `email` principal (upsert),
  changed or removed without `If-Match`; removing one also removes their `user` grants and redeemed
  links in the tenant's workspaces. A tenant admin's root `owner` shows as permissions source
  `tenant-admin`.
- `POST /workspaces` without `tenantId` from a caller in more than one tenant is 400
  `tenant-required`; a tenant that is unknown or that the caller is not in is 403 `not-member`.
  Paths under `/workspaces/{ws}/…` stay flat. A cross-workspace move refuses a taken card id
  (`id-conflict`); ids are unique per workspace.

## 6 Wire model

### 6.1 Card record

(decision 36.)

```ts
interface CardRecord {
  id: CardId; parentId: CardId | null;  // null only for "root"
  orderKey: string;                     // §6.3
  type: string; title: string; autoTitle: boolean;
  data: unknown;                        // opaque JSON
  capabilities: Partial<CardCapabilities>;
  tile?: TileOverride;                  // own span, shape, breakpoints (01-model §1.2, decision 214)
  binned?: { bin: "trash" | "archive"; from: CardId; index: number; at: string }; // 01-model §4
  rev: string;                          // server-assigned, new on every write
  createdAt: string; createdBy?: string; // server-assigned on create (decision 150)
  updatedAt: string; updatedBy?: string; // server-assigned on every write
  deleted?: true;                       // tombstone: id, rev, updatedAt only
}
```

- **Meta** (decision 150): the four meta fields are read-only on the wire (sent values ignored);
  `*By` is the server principal id, absent without identity. Pulled values replace the client's
  local stamps (01-model). In document mode meta rides each `CardNode` as the client stamped it.
  Meta is not a merge field.
- **`data`**: size-checked (`limits.maxCardDataBytes`) and private-path stripped (§9.4) only. A
  client whose type rejects it renders it invalid and never writes it.
- **References** (decision 151): `{ ref: CardId }` values inside `data`; the server neither parses
  nor rewrites them; ids survive moves, so references need no write. Grants: §9.5.
- **Flatten / unflatten** (pure): depth-first, `children` dropped, `orderKey` from the shadow;
  back: drop tombstones, sort siblings by `(orderKey, id)` in UTF-16 units, attach from `root`,
  orphans dropped (hung under the synthetic root at L4); unchanged subtrees keep their objects.
- **Shadow**: `Map<CardId, { parentId, orderKey, rev, record }>`, the last acknowledged state.
- **Tombstones**: one per deleted card and descendant, kept ≥ `tombstoneRetentionSeconds`; an
  older checkpoint gets 410 / `workspace.reset`; ids never reused.

### 6.2 Stream

SSE, one CloudEvents 1.0 structured envelope per event, `id` = checkpoint (decision 34):
`card.upserted`, `card.deleted`, `card.moved`, `workspace.reset`, `activity.appended`. Bearer
backends issue single-use tickets (`?ticket=`); a new `EventSource` resumes with
`?lastEventId=<checkpoint>`.

### 6.3 Order keys

Base-62 fraction strings, alphabet `0-9A-Za-z`, never ending in `0`; ties by `id`.
`keyBetween(a, b)`: both null → `"V"`; append: strip leading `z`s from `a` (n), empty → `a + "1"`,
else `"z".repeat(n) + next(rest[0])`; prepend: strip leading `0`s from `b` (n), first digit `d ≥
2` → `"0".repeat(n) + prev(d)`, more digits → `"0".repeat(n) + "1"`, else `"0".repeat(n + 1) +
"z"`; between: over the common prefix (`a` padded with `0`s), `db − da > 1` → `⌊(da + db) / 2⌋`,
`b` longer → `b[0]`, else `digit(da) + mid(a.slice(1), +∞)`. A key over 64 characters, or no room
between equal kept keys, re-keys the parent's children evenly from `"V"` in one batch. Per changed
parent the kept children are the longest run already in order (ties: earlier children); the rest
get keys between neighbours, so one `move` writes one record. Server: opaque, binary collation.

## 7 Sync

### 7.1 Engine

Checkpoint replication in core, no library (decision 35).

1. **Start**: load cache, pull until `hasMore: false`, tree = shadow + outbox, open the stream.
2. **Edit**: `save` appends `{ mutationId, baseRev, record, meta? }`; mutations of a card not in
   flight coalesce (latest record, first `baseRev`); a sent mutation never coalesces again.
   A coalesced move or delete goes last in the outbox, after what it depends on; deleting a card
   the server never had drops its create and the creates queued inside it.
3. **Push**: one batch in flight, ≤ `maxPushMutations`, stopping before a card's second mutation;
   retries reuse `mutationId`s. `applied` → shadow, `alsoDeleted` → tombstones, later mutations
   take the new `rev`. `conflicts` → §7.2. `rejected` → drop it and creates queued under it,
   restore from shadow, `SyncStatus.rejected`, error toast: `move-cycle` "Moved elsewhere:
   {title}", `parent-not-found` / `not-found` "Card was deleted: {title}", other "{title} was not
   synced: {Problem title}", several "{n} changes could not be synced." (`syncRejected*`).
   A push refused as a whole for its content (400 `validation-failed`, 413): the mutations its
   `errors` point at, or the only one sent, count as `rejected`; else the next push sends half as
   many.
4. **Lost workspace** (push or pull 404): the next push recreates it by `PUT …/document`
   `If-None-Match: *` from the local tree and pulls from none (decision 79). A 410
   `workspace-gone` (decision 314) is not this: the engine stops for good, clears its device
   cache and reports `SyncStatus.gone: "deleted"`; a 403 `not-member` reports `gone: "lost"`
   (§9.6). Neither is ever recreated.
5. **Pull / stream**: records replace shadow entries; own and late echoes skipped; unsent edits of
   a tombstoned card dropped with the delete notice; rebuilt tree delivered with the outbox on
   top. Without L3: pull per poll interval while visible, on `online` and `visibilitychange`.
6. **Reconnect**: errors → `offline`, backoff 1s → 60s ±20%, at once on `online`; pull, then push.
7. **Reset** (`workspace.reset`, 410 `checkpoint-expired`; a 410 is told apart by its problem
   type, decision 314): drop the checkpoint and pull from none; the old shadow shows until that read
   is complete and replaces it; the outbox stays and is pushed again.
8. **One trash**: on every client the smallest-id trash stays, the others' items move to its end
   keeping `binned`, the others are deleted; a direct child without `binned` gets `{ bin: "trash",
   from: root, index: 0, at }` (`at` the latest in the tree or `1970-01-01T00:00:00.000Z`); queued
   as mutations; no `onDelete`. A cross-client move cycle shows the server place until rejected.

### 7.2 Conflicts

Per card and field in the client (decision 38); `server-lww` backends never return conflicts.
Three-way merge of base (shadow at `baseRev`), local, current over `MERGE_FIELDS` (`title`,
`autoTitle`, `data` as a whole, `capabilities`, `tile`, `binned`) plus place. One side changed → it
wins; equal → none; both differ → server value applied, card in `SyncStatus.conflicts`, dialog "Keep
mine" (re-queue with `baseRev = current.rev`) or "Keep theirs" (default). Current tombstoned or
null → delete wins. `mergeRecord` (`core/sync/outbox.ts`, place = `(parentId, orderKey)`) and
`mergeTrees` (`core/sync/merge.ts`, place = parent + sibling order).

### 7.3 Document mode

On 412 or a changed poll: flatten base, local and current, merge (keeping the device's `ui`, §1.1),
`PUT` the tree with the new ETag. Sibling order follows the side that reordered, the other side's
additions after their predecessor; a merged cycle takes the server parent; orphans dropped; a
result failing §2.2 → server's. Into the trash
without `binned` → `{ bin: "trash", from: root, index: 0, at: now }`; out → removed. Overridden
local edits go to `SyncStatus.dropped` (warning toast "`<title>` was deleted on another device; your
change to it was not kept."). A 4xx other than 409/412 is a sticky `error` until the next save; 5xx
and 429 back off. A save during delivery merges onto it and is redelivered; a GET 404 keeps the last
document as base and the next save recreates it (decision 77). Co-editing inside one card's `data`
(CRDT) is out of scope.

## 8 Client

- Config (mount option `backend`): `{ baseUrl, workspaceId, credentials?: "include" }` or
  `getToken()`, and `pollSeconds` (default 30, ≥ `pollMinSeconds`, ≥ 1; decision 82). Audit under
  `chlorofil:audit:<workspaceId>[:<principal>]`. 401 → `error` "Sign in required" + `loginUrl`
  (§5.1).
- Types: `openapi-typescript` → `src/core/contract/openapi.ts` (`contract:types`; drift fails
  `contract:check`); no `openapi-fetch` (decision 39).
- `services` (`core/browser/services.ts`): `me`, `people`, `activity` / `onActivity`,
  `noteWrite` / `metaFor`, `takeSaveMeta`, `notifications` (inbox, channels, preferences, push,
  `watches`, `onEvent`), `history` (§11), `blobs` (§10), `capsVersion` / `onCapabilities`
  (decision 129; React `useBackendCapsVersion`). Provision tools check availability per call.

## 9 Access

### 9.1 Roles

`viewer` (read), `editor` (+ write, create, delete, move), `owner` (+ share). A grant covers the
subtree; effective role = highest of grants on the card and its ancestors and redeemed links.
Pull, stream and `GET …/cards` return readable cards only. Without a role on the root the client
builds a synthetic root (`core/sync/synthetic.ts`: id `root`, `container`, all capabilities
false, title from `GET /workspaces/{ws}`, never sent; it takes no cards and no dock). Document mode:
`GET …/document` is 403 without a role on the root.

`SyncStatus.access` (decision 80): `GET …/cards/{id}/permissions`, cached, for the root and its
children, the focused card and its children, and a redeemed link's card; the focused card again on
focus, poll, `visibilitychange`, `online`. Cards are read-only until answered; the mount's `ready`
waits for the root's answer (09-architecture §5.1, decision 267). A lost role (none,
403, 404) or a push rejected `forbidden` / `not-found` → forget roles, ask again, reread from no
checkpoint.

### 9.2 Read-only

With roles (no role = `viewer`), the registry runs the reducer on the side and refuses `readOnly`
any change to a view-only card at its old or new place, any tool; purge and Empty trash skip such
items. The refusal precedes `canCall` for non-UI tools' card arguments. `effectiveCapabilities`
feeds titles, tile drag, `ui.card.beginRename`, `ui.movePicker.open` (Copy mode stays on).
`ctx.setData` returns `readOnly`; `FullContext.readOnly` exposes it.

### 9.3 Share

(decisions 19, 40.) Below L4: Share copies `origin + pathname + "#/w/<ws>/c/<uuid>"`; "Link copied"
tooltip / `aria-label` for 2s, announced; without the clipboard API a "Copy link" `Modal` (local:
"works only in a browser profile holding this workspace"); card-menu row 3 is Copy link. L4:
`ui.share.open` and `workspace.share.*`; the Share dialog shows title, path and role (read-only
without `actions.share`), **People** (grants, role select, Remove; inherited rows "from `<ancestor
title>`"; add by email; `last-owner` inline), **Link access** (role, expiry, Revoke; "Create link"
viewer / editor → `#/s/<token>` copied, shown once), **Copy link**; it dispatches nothing to the
store. `ShareApi`: `available`, `permissions`, `grants`, `grant` (upsert), `revokeGrant`,
`links`, `createLink(card, role, expiresAt | null)`, `revokeLink`, `redeem(token)` → `{ cardId } |
"expired" | { workspaceId, cardId }` (the last for a link to another workspace).

`#/s/<token>` (`createHashSync`, L4): redeem, focus the card once loaded (≤ 10s), replace the hash
with `#/w/<ws>/c/<uuid>`; 404 / 410 → root + "This link has expired"; another `workspaceId` → redeem
there when listed, else "Card not found". `GET …/people?cardId`: `user` principals with access,
groups expanded, by name; 403 without read (decision 110).

### 9.4 Private paths

(decision 165.) `privatePaths: { path: JSON Pointer; level: "editor" | "owner" }[]` (01-model),
published by `PUT …/schemas`, enforced at L4 for published types. For a caller whose effective
role is below `level` the backend removes the value at `path` from every answer (`GET …/cards`,
pull, stream, `GET …/document`, `GET …/export`, history) and keeps the stored value on that
caller's writes (a value sent there is ignored); the merge sees the stripped value on every side.
No roles → no stripping. Summaries and facts never derive from private paths.

### 9.5 References and grants

(decisions 151, 153.) The store holds exactly the readable cards: a reference reads a target
outside the reader's scope only with a grant on it. With roles (L4) a target absent from the store
resolves `noAccess`; without roles, `missing` (04-facts-query §4). Backlinks cover readable cards.

### 9.6 Lost access and deleted workspaces

(decisions 252, 300.) The user stream (`GET /me/stream`, SSE; AsyncAPI `userStream`; offered with
feature `notifications` or `directoryEvents`) sends, with `directoryEvents`, `directory.changed {
tenantId }` (a workspace of the tenant was created, deleted or retitled, or the tenant renamed:
re-list) and `membership.changed { workspaceId?, tenantId, role | null }` (the user's root role, or
with no `workspaceId` the tenant role, changed; decision 311).

Lost access (`role: null`, a 403 or 404 on a listed workspace, or `not-member`) drops the entry and
its slice (`membershipSet`, 01-model §9); an active one moves to the most recently opened remaining
workspace with "You no longer have access". A 410 `workspace-gone` also removes the workspace's
stored document, outbox, checkpoint and audit log; the notice reads "This workspace was deleted".
The sync engine reports both as `SyncStatus.gone` (§7.1 step 4); the boot unloads the slice without
a flush and never loads the id again in the page (decision 314). The client never re-creates or
seeds a workspace under a dropped id.

- L3 stream: a tombstone of the root (the root goes only with its workspace) is not applied: the
  engine pulls at once and so meets the 410 (decision 321).
- A 404 on the sync of a listed workspace stays decision 79's recreate (a backend that lost it);
  lost access is the listing's, `role: null`'s or a 403's.
- Losing the last workspace of a tenant opens the tenant's empty state (decision 319: no
  active workspace, `tenantEmptied`, then `emptiedBecause` with the reason; the shell's dialog says
  it and creates one, 05-shell §1.3); losing the tenant activates the next one in `me.tenants`.
- Document mode (§7.3) reads a `GET` or `PUT …/document` refused 410 `workspace-gone` or 403
  `not-member` the same way: it stops for good, a deleted workspace's cache is cleared and the
  status reports `gone` (decision 320).

## 10 Attachments

(decision 164.) L5 Blobs: immutable bytes per workspace. `POST /workspaces/{ws}/blobs` (raw body,
`Content-Type`; > `limits.maxBlobBytes` → 413) → 201 `BlobInfo { id, mime, size }`, server UUID.
`GET …/blobs/{blobId}` → bytes, strong `ETag`, immutable caching. `DELETE` → 204; unknown → 404. At
L4 any role in the workspace may read, `editor` anywhere in it may write.

- The leaf type `file` holds `{ blob: BlobInfo, name }` (02-card-types §4), is created after the
  upload lands and is offered only while L5 is advertised (never with the local adapter, which has
  no blob store); without it existing `file` cards show the blob unavailable. Copies share the
  blob id. Export / import carry references, not bytes.
- `services.blobs`: `upload`, `read`, `url`, `remove`; full views reach it as `ctx.blobs` (03-views
  §1.1). An upload over `maxBlobBytes` is refused `fileTooLarge` before it is sent.
- The client deletes a blob once it is orphaned (decision 200): no card in its store holds it (a
  type's `blobs(data)`, 02-card-types §2.1; live, binned and archived alike) and no snapshot in this
  device's undo history (07-commands §7) does. An undoable delete or a Replace deletes nothing at
  once. It checks when a purge removes cards (a permanent delete while the workspace has a trash,
  Empty trash or the expiry purge): their blobs and those their undo entries recorded (the
  file a Replace swapped out), the purged cards' own snapshots no longer counting; and when undo
  entries leave the history (the cap or size limit, a coalesced `setData`, the log cleared by an
  import): the blobs only they held.

## 11 History

(decision 162.) Feature `history` (L1+): `GET …/cards/{id}/history?subtree&cursor&limit` → `{
items: CardVersion[], next? }`, newest first, kept ≥ `historyRetentionSeconds`; `CardVersion = {
rev, at, actor, operation, fields, record }` (`actor`, `operation` as in activity; `fields` the
changed merge fields; `record` stripped per §9.4); `subtree` covers descendants at write time.
Without it (or locally) `workspace.card.history` reads the local audit log (this device only).
`workspace.card.history.restore` (07-commands §7.3) writes a version's `title`, `autoTitle`,
`data`, `capabilities` to the live card as a new audited, undoable write; place stays; tombstoned
cards are not restorable.

## 12 Tooling

Dev-only (decisions 85, 86): `openapi-typescript` (types), `@redocly/cli` (lint),
`@asyncapi/parser` (validate), Schemathesis Docker image (conformance, also the fake),
openapi-generator (external stubs). Scripts `contract:types`, `contract:lint`, `contract:check` (in
`check`), `contract:fuzz`. Each create operation in `openapi.yaml` has `links` to the get, update
and delete of what it made (decision 301), for Schemathesis's stateful phase in `contract:fuzz`. The
fake serves two tenants, `acme` and `globex` (decision 312).
