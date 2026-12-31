# 07 Command registry

Every state change is a tool call. The registry is an in-process MCP server without transport;
the assistant that uses it is 08-assistant, the iframe protocol that feeds it 02-card-types.

## 1 Purpose and layering

- `core/commands.ts` (registry), `core/commandTypes.ts` (types): zero dependencies, no framework,
  no DOM.
- Every caller goes through it: toolbar, palette, keys, `ctx` functions, inbound DOM events,
  assistant, iframe app cards, external bridges (§4).
- A tool is schema + validation + scope + confirmation + dispatch. The reducer (01-model) is the
  only state transition; a handler never edits state. Client-only tools dispatch UI actions or
  call shell hooks.
- JSON-RPC envelopes exist only at the edges (§9); inside the app calls are function calls.
- Shapes follow MCP revision 2026-07-28: tool `name`, `title`, `description`, `inputSchema`
  (JSON Schema 2020-12), `outputSchema`, `annotations` (`readOnlyHint`, `destructiveHint`,
  `idempotentHint`); result `content`, `structuredContent`, `isError`; `listChanged`. Unknown tool
  is a protocol error (`-32602` at an edge); validation and business failures are `isError`.

## 2 Shapes

```ts
type Caller = "ui" | "assistant" | `iframe:${CardId}` | `card:${CardId}` | "external";
type CallerKind = "ui" | "assistant" | "iframe" | "card" | "external";

interface ToolDef<S extends ObjectSchema, R extends JsonValue> {
  name: string;  title: string;
  description: string;                       // ≤ 500 chars
  inputSchema: S;                            // §10 subset, object at top level
  outputSchema?: JsonSchema;
  annotations: ToolAnnotations;
  exposedTo: CallerKind[];
  sync?: true;                               // callable via callToolSync
  canCall?(args: FromSchema<S>, env: ToolEnv): true | Refusal;
  confirmWhen?(args: FromSchema<S>): boolean; // confirm from every caller but ui
  handler(args: FromSchema<S>, env: ToolEnv): R | Promise<R> | ToolFile;
  _meta?: {
    "chlorofil/action"?: WorkspaceAction["type"];
    "chlorofil/operationId"?: string;        // 06-persistence-sync operation
    "chlorofil/clientOnly"?: true;
    "chlorofil/unaudited"?: true;            // card action with audited: false
  };
}

interface ToolEnv {
  caller: Caller;  state: WorkspaceState;    // snapshot at call time
  dispatch(a: WorkspaceAction): WorkspaceState; // same object = rejected
  scope?: CardId;  inScope(id: CardId): boolean;
  callId: string;                            // "" inside canCall
  newId(): string;  now(): Date;  flags: Flags;
  signal?: AbortSignal;                      // CallOptions.signal (decision 304)
  current(): WorkspaceState;                 // the store now, after an await (decision 304)
}

interface ToolFile { file: { name: string; mime: string } & ({ blob: Blob } | { text: string }) }
interface ToolResult {
  content: { type: "text"; text: string }[]; // ≥ 1; JSON of structuredContent when present
  structuredContent?: JsonValue;
  file?: ToolFile["file"];                   // decision 167
  isError?: boolean;
}

interface CallOptions { signal?: AbortSignal }
type ConfirmAnswer = boolean | "session" | "always";
type ConfirmHandler = (request: ConfirmRequest, options?: CallOptions) => Promise<ConfirmAnswer>;
interface AutoAllowPolicy { allow?: readonly { caller: CallerKind; tools: readonly string[] | "*" }[] }
function approvalKey(caller: Caller, tool: string): string; // `${callerKind(caller)}:${tool}`
interface CommandRegistry {
  listTools(caller: Caller): ToolDescriptor[];          // memoised
  callTool(name: string, args: JsonValue, caller: Caller, options?: CallOptions): Promise<ToolResult>;
  callToolSync(name: string, args: JsonValue, caller: Caller): ToolResult;
  checkCall(name: string, args: JsonValue, caller: Caller): true | Refusal;
  listResources(caller: Caller): ResourceDescriptor[];
  readResource(uri: string, caller: Caller): ResourceContents;
  register(def: ToolDef): () => void;                   // throws on invalid name/description/schema
  onListChanged(l: () => void): () => void;
  setConfirmHandler(h: ConfirmHandler | null): void;    // null: confirmations decline
  confirm(req: ConfirmRequest): Promise<boolean>;       // outside a call (ui/open-link)
  onToolCalled(l: (call: ToolCall) => void): () => void;
  onToolPending(l: (call: PendingCall) => void): () => void; // { caller, tool, args, outcome }
  sessionApprovals(): readonly string[];
  setSessionApproval(key: string, allowed: boolean): void;
  policyApprovals(): readonly string[];
}

interface RegistryOptions {
  audit?: AuditLog;  dev?: boolean;          // dev: check structuredContent vs outputSchema
  assistantScope?(state: WorkspaceState): CardId;      // default the focused card
  newId?(): string;  now?(): Date;  flags?: Partial<Flags>;
  autoAllow?: AutoAllowPolicy;               // host policy pre-approvals (decision 265)
  workspaces?: CallBinding;                  // { active, storeOf, auditOf } (decision 105)
}
createCommandRegistry(store: WorkspaceStore, options?: RegistryOptions): CommandRegistry;
```

**One error model.** Expected outcomes are values: a refused or failed call is a result with
`isError` and a `Refusal` (§4.2); every `ctx` function returns its outcome. Only programming errors
throw: `ToolNotFound`, `ReentrantCall` (mutating call from a store listener), misused
`callToolSync` (not `sync`, or needs confirmation), invalid registration. A handler fails with
`ToolError(refusal)`; the registry turns it into the error result.

**File results (decision 167).** A handler returning exactly `{ file }` (`ToolFile`) gives a
result with `file` and `structuredContent` `{ file: { name, mime, size, text? } }` (`size` in
bytes, text as UTF-8; `text` for a text file), its JSON as the content; no `outputSchema` check.
Every shell downloads the `file` of a `ui` call; other callers get the result only.

**`callTool` steps:** resolve name → check `options?.signal?.aborted` (`declined`, `"cancelled by
the caller"`) → caller visibility (`notExposed`) → validate args (§10; `invalidArguments` with JSON
Pointer) → scope (§4) → locks (§4) → `canCall` → confirmation (the handler gets the signal; an
abort while the dialog is open returns `declined` "cancelled by the caller" at once and closes the
dialog in every shell, decision 307; rechecks `signal?.aborted` after the answer) → audit "before"
capture → `handler` → dev `outputSchema` check → audit entry → `chlorofil-tool-called` event →
return. A mutating dispatch that returns the same state is `rejected`.

## 3 Naming

- Shell: `workspace.<noun>.<verb>` (data, navigation) and `ui.<noun>.<verb>` (presentation, never
  persisted beyond `ui` state). Card types: `card.<type>.<action>`, with a required `cardId` (or
  `cardIds` for batch actions, §6.2) added by the registry.
- Host tools (decision 304): an application registers its own tools through the mount's
  `commands.register` as `app.<noun>.<verb>`; a handler may be async (it may call the
  application's API), reads `env.signal` to stop when the caller aborts and `env.current()` for
  the state after an await. One `exposedTo` ∋ `assistant` is offered to the assistant like
  `workspace.*` (08-assistant §2); scope, confirmation and audit apply as to any tool. An async
  handler that settles after its call's signal aborted, having changed nothing, gives `declined`
  "cancelled by the caller".
- Characters `[A-Za-z0-9_.-]`, ≤ 60, no `__`. Provider adapters map `.` ↔ `__`
  (`core/assistant/names.ts`).
- Resources: `chlorofil://focus`, `chlorofil://card/{id}`, `…/summary`, `…/path` (§8).

## 4 Callers, scope and confirmation

| Caller | Who | Sees | Scope | Confirms |
| --- | --- | --- | --- | --- |
| `ui` | toolbar, keys, palette, `ctx`, inbound events | `exposedTo` ∋ `ui` | workspace; capability, lock and grant checks | none; UI dialogs run first |
| `assistant` | 08-assistant turn loop | `workspace.*` but `nav.back`/`forward`, `card.setData`, `trash.purge`, `template.setScope`, `directory.open`/`delete`, `tenant.open`; `card.<type>.*`; `ui.theme.set`, `ui.panel.toggle`, `ui.layout.set`, `ui.pins.*`, `ui.notify`, `ui.notify.dismiss` | its scope (08-assistant) | destructive, bulk (> 5 mutating calls per turn), `workspace.import`, `ui/open-link`, app-exposed iframe tools, `confirmWhen` (an inline-HTML app with domains, decision 179) |
| `iframe:<id>` | an app card's frame | own type's `card.*` exposed to `iframe`, plus `PROVISION_TOOLS` | own card | destructive tools of its type |
| `card:<id>` | a view's `ctx.call` (decision 111) | `PROVISION_TOOLS` only | own card | as `iframe` |
| `external` | WebMCP, other bridges | `exposedTo` ∋ `external` | workspace | every mutating call |

- `PROVISION_TOOLS` (`core/callerPolicy.ts`): `workspace.notify`, `workspace.notify.batch`
  (decision 306), `workspace.notify.cancel`, `workspace.people.list`; a closed list. A card's call
  naming no `cardId` gets its own (`withOwnCard`).
- Scope covers `cardId`, `cardIds`, `parentId`, `newParentId`. A template lies in every scope as
  the source of `workspace.template.use` (only `parentId` checked); `workspace.card.copy`, `.get`,
  `.list` keep the check, so scoped callers find templates through `workspace.template.list`
  (decision 121).
- Permissions are the user's: a viewer is refused `readOnly`; a locked card or subtree (decision
  158) is refused `locked` for every caller. At L2+ the server's checks remain the authority.
- `confirmWhen(args)` adds confirmation for every caller but `ui` (`workspace.notify` to
  `recipients.workspace`).
- `ConfirmRequest { tool, title, caller, card?: { id, number, title }, args, remember?: true }`:
  dialog with the title, caller, card; args as JSON behind a closed "Details" (strings cut at
  200 chars, "show all"); `ui/open-link` names its URL in the sentence. Cancel is the default;
  when `remember` is set, "Allow for this session" (`"session"`) and "Always allow" (`"always"`)
  also appear; declined → `declined`. A call whose `CallOptions.signal` aborts while its dialog is
  open is `declined` ("cancelled by the caller") and the dialog closes unanswered in every shell
  (the shell-common dialog controller, decision 307).
- A call binds to the workspace active when it starts: state, dispatches (with that
  `workspaceId`) and audit entry; an unloaded workspace meanwhile → `notFound` (decision 105).

### 4.1 Confirmation rule

Confirmation is decided by caller and annotations (plus `confirmWhen`), not per tool.

**Pre-approval (decision 265).** Any non-`ui` caller (`external`, `assistant`, `iframe`, `card`)
may be pre-approved, keyed by `approvalKey(caller, tool)` = `<CallerKind>:<tool>`:

1. **Host policy** (`RegistryOptions.autoAllow` / `BootOptions.confirm`):
   `{ allow: [{ caller, tools }] }`, where `tools` is `string[]` or `"*"`. Static per mount; can
   pre-approve destructive and `confirmWhen` calls.
2. **Session** (in-memory `Set<string>` in the registry, lost on reload): added when the dialog
   answers `"session"`, or via `ui.toolApprovals.set`.
3. **Always** (device pref `ui.toolApprovals`, persisted locally in `UiState` / `DevicePrefs`, kept
   on import, never exported, never synced, and never leaves the device, even with a backend in
   one-workspace mode): added when the dialog answers `"always"`, or via `ui.toolApprovals.set`.

`askThenExecute` looks up **policy → session → always** after `onToolPending`, before the confirm
handler; a hit runs the call without a dialog and records `approval` on its `AuditEntry`.
`callToolSync` keeps throwing for calls that need confirmation, even pre-approved ones.
`ConfirmRequest.remember` is set only when the tool is not `destructiveHint` and `confirmWhen` is
not triggered (and session/always never skip the dialog for destructive or `confirmWhen` calls).
`registry.confirm()` requests (assistant bulk, `ui/open-link`) are never rememberable and never
auto-allowed.

### 4.2 Refusals

```ts
// core/refusal.ts — pure data
interface Refusal {
  kind: "refusal";  code: RefusalCode;  reason: string;      // default English
  params: Record<string, string | number>;
  byType?: true;                                            // reason from the type's messages
}
```

`RefusalCode` (closed, `REFUSAL_CODES`):

| Group | Codes |
| --- | --- |
| registry | `unknownTool`, `notExposed`, `invalidArguments`, `outsideScope`, `declined`, `failed`, `refused`, `rejected`, `unmounted`, `readOnly`, `locked` `{ cardId }` |
| cards, types | `notFound`, `idTaken` `{ cardId }` (decision 283), `notRenamable`, `blankTitle`, `notMovable`, `notDockable`, `notCopyable` `{ cardId }`, `intoItself`, `notDeletable`, `unknownParentType`, `unknownType`, `notAccepted`, `acceptsNone`, `invalidData`, `notEditable`, `notResizable` `{ cardId, direction? }`, `wrongType`, `storedDataInvalid`, `noAction`, `actionInvalidResult`, `actionFailed`, `privatePath` (decision 165) |
| links, import | `linkTargetMissing`, `linkToSelf`, `invalidImport`, `alreadyThere` |
| placement (decision 95) | `cannotLeave` `{ cardId }`, `childrenLocked`, `childrenKept`, `childrenClosed` `{ parentId }`, `parentNotAllowed` `{ parent, child }`, `parentFull` `{ parent, max }` / `{ parent, child, max }`, `singletonExists` `{ child }` |
| bins (decisions 83, 159) | `trashExists`, `alreadyInTrash` `{ cardId }`, `notInTrash` `{ cardId }`, `intoTrash`, `trashNotEmpty`, `alreadyArchived` `{ cardId }`, `intoArchive`, `noArchive` |
| nav, history, pins, shell | `atTop`, `noSiblings`, `firstSibling`, `lastSibling`, `nothingBack`, `nothingForward`, `nothingToUndo`, `nothingToRedo`, `undoOutsideScope`, `changedSince`, `notNewest`, `notPinned`, `alreadyPinned`, `firstPin`, `lastPin`, `layoutFixed`, `titleNotOnScreen`, `notOnScreen`, `clipboardUnavailable`, `notATemplate` `{ cardId }`, `templateOutOfScope` `{ cardId }` (decision 303), `notDocked` `{ cardId }` |
| workspaces, tenants (decisions 108, 253) | `notSaved`, `lastWorkspace`, `notAllowed`, `lastOwner`, `lastAdmin`, `notMember` |
| files (decision 164) | `blobsUnavailable`, `fileTooLarge` `{ max, limit }` |

- `alreadyInTrash` / `alreadyArchived`: the card or an ancestor is in the trash / an archive;
  `intoTrash` / `intoArchive`: a destination in a bin; `noArchive`: `archive` with no archive owner
  above the card; `notInTrash`: a restore or permanent delete of a card that is not a direct bin
  item; `locked` `{ cardId }`: the locked card or the locking ancestor (decision 158); `privatePath`:
  a write of a private path below its grant level (01-model §8).
- An error result carries `reason` as text and `{ code, params, byType? }` as
  `structuredContent`. `checkCall` returns the same refusal; there is no `registry.canCall`.
- Shells word a refusal `strings.refusals[code](params)`, else `reason`; a `byType` refusal shows
  its `reason`. Controls hide for permanent codes; Plus drops types refused `parentFull` (by
  `maxPerParent`) or `singletonExists`, is disabled for a full `maxChildren` (01-model §6).

### 4.3 Permission matrix

`registry.toolPermissions()` (decision 273) lists what each caller may do and what it asks, from the
rules above, for every tool at least one non-`ui` caller sees. Each row is
`{ title, tool, group, kind, cells }`: `kind` is `read` (`readOnlyHint`), `destructive`
(`destructiveHint`) or `write`; `cells` holds one cell per `AGENT_CALLERS` kind (`external`,
`assistant`, `iframe`, `card`, judged by `visibleTo` and `needsConfirmation`):

| State | When |
| --- | --- |
| `hidden` | the caller is not offered the tool |
| `runs` | no confirmation and no `confirmWhen` |
| `asksSometimes` | no confirmation by caller and annotations, but the tool has `confirmWhen` |
| `asksEveryTime` | confirms and `destructiveHint` (never remembered) |
| `policy` | confirms (or `confirmWhen`) and the host policy allows it, wildcard included |
| `session` / `always` | confirms and that pre-approval holds `key` |
| `asks` | confirms, rememberable, no pre-approval; `key` = `approvalKey` |

Order: policy, then a destructive tool asks every time, then session, then always (§4.1). `group`
(`toolGroup`) names what a tool works on, in `TOOL_GROUPS` order: `find` (search, watch, get, list,
query), `items`, `type:<type>` for a card type's own actions (`card.<type>.*`), `trash`, `history`,
`templates`, `notices`, `people`, `navigation`, `transfer`, `workspaces`, `other`. Rows sort by
group, title, then tool name. `ui.toolPermissions.list` (§5.3)
returns them; the approvals card shows them (05-shell §5.6).

## 5 Tool catalogue

Ann.: R/D/I = read-only / destructive / idempotent. Exposed: U A F E = ui, assistant, iframe,
external (+ `card` by the provision list). "client" = no backend operation of its own.
Output schemas shells read are exported and checked with `conforms`: `CREATE_OUTPUT` `{ id, number }`,
`MOVE_OUTPUT` `{ id, parentId, number }`, `UNDO_OUTPUT` `{ undid: { id, tool, title } }`,
`SEARCH_OUTPUT`, `PIN_OUTPUT` (shell-common).

Registration (decision 99): core (`registerWorkspaceTools`, `registerCardTypeTools`,
`core/tools/*`) registers `workspace.card.*`, `.trash.*`, `.nav.*`, `.search`, `.undo`,
`.history.list`, `.template.*`, `.directory.*` (with a directory) and `card.<type>.*`; a headless
boot has them and purges after load. The shell (`shell-common/tools/`) registers `ui.*`
(`registerUiTools`; headless: no-op hooks), `workspace.export*` / `.import`
(`registerTransferTools`), share (`registerShareTools`, L4), notify, watch and people tools.

### 5.1 Workspace tools

| Tool | Input | Ann. | Action / operation | Exp. | Notes |
| --- | --- | --- | --- | --- | --- |
| `workspace.card.get` | `cardId` | R | — / `getCard` | U A E | meta, summary, `describe()`, `path`; `data` for `ui` only |
| `workspace.card.list` | `parentId`, `depth?` 1–2 | R | — / `getCard` | U A E | metas and summaries, never `data` |
| `workspace.card.query` | `cardId?`, 04 §3.2 fields, `format?` `json`\|`csv`, `columns?` | R | — / client | U A E | `{ items: { meta, summary, location }[], total, groups? }`; with `format` a `ToolFile` (decision 167): CSV a header and one row per item, `columns` `{ fact }`\|`{ meta }`\|`{ location: true }` + `label?` (default id, number, type, title, location, then the facts found), JSON the result; `limit` default then 500; not in palette |
| `workspace.card.create` | `parentId`, `type?`, `title?`, `data?`, `index?`, `id?` | — | `addChild` / `createCard` | U A E | `isValid` on `data`; a type with `fromFile` needs `data` and L5 (`blobsUnavailable`, decision 164); `id` (decision 283): a UUID that becomes the card's id, refused `idTaken` `{ cardId }` while a card of the workspace has it (a binned one included), so a repeated create adds nothing; `CREATE_OUTPUT` |
| `workspace.card.rename` | `cardId`, `title` 1–200 | I | `rename` / `patchCard` | U A E | |
| `workspace.card.move` | `cardId` \| `cardIds`, `newParentId`, `index?` | I | `move` / `moveCard` | U A E | `MOVE_OUTPUT` (first card) |
| `workspace.card.copy` | `cardId` \| `cardIds`, `newParentId?`, `index?` | — | `copy` / `createCard` each | U A E | default: source's parent, just after it; `CREATE_OUTPUT` |
| `workspace.card.delete` | `cardId` \| `cardIds` | D | `delete` / `deleteCard` | U A E | permanent; `{ id, title, deleted }`; with a trash removes the blobs it orphans (06 §10) |
| `workspace.card.setData` | `cardId`, `data` | I | `setData` / `patchCard` | U | `ctx.setData`, `chlorofil-set-data` |
| `workspace.card.setTile` | `cardId`, `cols?` 1–6, `rows?` 1–6, `shape?`, `breakpoint?` | I | `setTile` (or the parent's `setData`) / `patchCard` | U A E | decision 214: one axis omitted keeps its current value, all of `cols`, `rows`, `shape` omitted resets the span at `breakpoint` (at `base`: the span and every breakpoint entry; the shape stays); `shape` (decision 257) one of the type's `tileShapes`, not stored when it equals the layer below; `breakpoint` (decision 260) a configured name or `base`, omitted = the grid's active one (`base` without breakpoints), the span goes in that breakpoint's `bp` entry; `tiles.storage` `card` → `CardNode.tile`, `parent` → the parent's `layoutOptions.childSpans` / `childShapes` (a card's own `tile`, which would come first, moves there and is cleared, one undo step); `{ id, cols, rows, shape, breakpoint }` the result there; a shape outside `tileShapes` or an unknown breakpoint `invalidArguments`; refused: the root or `resizable: false` `notResizable`, in a bin, locked (the parent too with `parent`), the parent's grid outside `tiles.scope.layouts` or `spans: "off"` `layoutFixed`, outside the type's `tileSpans`, the container's and the mount's maxima `invalidArguments` `{ details }`, a parent whose data cannot keep `childSpans` `notEditable` |
| `workspace.card.setPosition` | `cardId`, `x?` 0–999, `y?` 0–999 | I | the parent's `setData` / `patchCard` | U A E | decision 255: a `canvas` child's cell in the parent's `layoutOptions.positions`; one omitted keeps its drawn value, both omitted remove the entry (auto-place, 03-views §3.1); a set raises the tile (`z` = highest other + 1, nothing when already alone on top); prunes entries of non-children; leaf cards take no cell and count for no placement (decision 156); `{ id, x, y, z }` the drawn position after; refused: the root, a leaf or a parent whose layout is not `canvas` `layoutFixed`, the card or the parent in a bin or locked, a viewer `readOnly`, a parent whose data cannot keep `positions` `notEditable` |
| `workspace.card.trash` | `cardId` \| `cardIds` | — | `trash` / `moveCard`+`patchCard` | U A E | undoable; `MOVE_OUTPUT`; `external` (decision 297): how a client removes a card when the workspace has a trash, confirmed like its other writes |
| `workspace.card.archive` | `cardId` \| `cardIds` | — | `archive` / `moveCard`+`patchCard` | U A | into the nearest archive owner (`noArchive`); undoable; `MOVE_OUTPUT` |
| `workspace.card.restore` | `cardId` \| `cardIds` | — | `restore` / same | U A E | from any bin; fallback the bin owner (root for the trash); `MOVE_OUTPUT`; `external` with `workspace.card.trash` (decision 297) |
| `workspace.card.history` | `cardId`, `subtree?`, `limit?` ≤ 50 | R | — / `getHistory` | U A E | §7.3 |
| `workspace.card.history.restore` | `cardId`, `entryId` | — | `applyRecords` / `patchCard` | U A | §7.3 |
| `workspace.trash.empty` | — | D | `applyRecords` / `deleteCard` each | U A | dialog first; `{ deleted }`; empty trash → `refused`; removes orphaned blobs |
| `workspace.trash.purge` | — | D I | `applyRecords` / client | U | boot and hourly; `{ deleted }`; not in palette; removes orphaned blobs |
| `workspace.search` | `query`, `limit?` ≤ 50, `content?` | R | — / client | U A E | switcher, content matches |
| `workspace.nav.focus` | `cardId`, `open?` | I | `focus` / client | U A E | `open` refused `notResizable`; on the docked card `{ id, docked: true }`; on a leaf focuses its parent, `{ id, reveal }` (05-shell §2.10) |
| `workspace.nav.zoomOut` | — | — | `focus` / client | U A | `atTop`, `notResizable` |
| `workspace.nav.sibling` | `offset` −1\|1 | — | `focus` / client | U A | `noSiblings`, `firstSibling`, `lastSibling` |
| `workspace.nav.back` / `.forward` | — | — | `history.back()` / `.forward()` | U | `nothingBack` / `nothingForward` (Navigation API; assumed possible without it) |
| `workspace.export` | — | R | — / `exportWorkspace` | U A | `ToolFile` `chlorofil.workspace` (decision 167); `refused` with `transfer.export` false (decision 325) |
| `workspace.export.markdown` | — | R | — / client | U A | `ToolFile` Markdown (decision 167); `refused` with `transfer.export` false (decision 325) |
| `workspace.import` | `file`, `into?` `new`\|`current` | D | `replaceWorkspace` / `importWorkspace` | U A | `refused` with `transfer.import` false (decision 325); `into: "new"` refused as `workspace.directory.create` is (decision 324); non-object → `invalidImport`; `ui` without `file` opens the picker (`null`); `{ cards }` |
| `workspace.undo` | `entryId?` | — | `applyRecords` / client | U A | §7.2 |
| `workspace.redo` | — | — | `applyRecords` / client | U A | §7.2 (decision 284) |
| `workspace.history.list` | `limit?` ≤ 50 | R | — / client | U A | entries without snapshots, plus `cards` `{ id, title }[]`, `undoable` |
| `workspace.template.use` | `templateId`, `parentId`, `index?` | — | `copy` / `createCard` each | U A E | `notATemplate`, `templateOutOfScope` `{ cardId }` (decision 303); one entry under this tool |
| `workspace.template.list` | `depth?` 1–2, `parentId?` | R | — / `getCard` | U A E | `{ templates: { meta, summary, describe, scope?, children? }[] }`; no scope but `parentId`'s, which keeps the templates usable there (decision 303) |
| `workspace.template.setScope` | `templateId`, `under?` `CardId[]`, `parentTypes?` `string[]` | I | `setData` / `patchCard` | U | sets the template's `TemplateScope` in the templates card's data; neither field clears it (02-card-types §4, decision 303) |
| `workspace.share.copyLink` | `cardId` | R | — / client | U A | clipboard; the assistant card shows a Copy button |
| `workspace.share.grant` | `cardId`, `email` \| `userId`, `role` | — | — / `createGrant` | U A | L4 |
| `workspace.share.revoke` | `cardId`, `grantId` | D | — / `deleteGrant` | U A | L4 |
| `workspace.share.createLink` | `cardId`, `role`, `expiresAt?` | — | — / `createLinkToken` | U A | L4 |
| `workspace.notify` | `recipients` `{ principals?, workspace? }`, `kind`, `level`, `text` 1–500, `cardId?`, `action?`, `deliverAt?`, `key?` | — | — / `createNotification` | U A E +card F | `{ status, id?, key?, deliverAt?, replaced?, recipients }`; `confirmWhen` workspace |
| `workspace.notify.batch` | `items` 1–500 of the `workspace.notify` input | — | — / `createNotifications` | U A E +card F | decision 306: one request; `{ results: ({ receipt } \| { problem: { type, title, status, detail? } })[], failed }` in item order; `confirmWhen` any item to the workspace; a card's or a frame's items default `cardId` to its card, another `outsideScope`; each item's `cardId` must exist (`notFound`) |
| `workspace.notify.cancel` | `key` | D | — / `cancelScheduledNotification` | U A E +card F | own card's only from card/frame |
| `workspace.webmcp.list` | `origin?` | R | — / client | U A | decision 308, with mount option `webmcpTools`: `{ tools: { origin, name, title, description, inputSchema, readOnly, consented }[] }`, the tools other origins expose to this page (§9) |
| `workspace.webmcp.call` | `origin`, `name`, `args?` | — | — / client | U A | decision 308: runs another origin's tool; the first call to an origin in a session asks consent (`declined`); a tool without `readOnlyHint` confirms for the assistant; unknown `notFound`, remote error `refused` `{ origin, name }`; `{ origin, name, result }` |
| `workspace.watch` | `cardId`, `watching`, `subtree?` | I | — / `putWatch` / `deleteWatch` | U A | `{ watching, subtree, id? }` |
| `workspace.people.list` | `cardId?` | R | — / `listPeople` | U A F +card | `{ items: { id, name, avatarUrl? }[] }`; `[]` without backend |
| `workspace.tenant.list` | — | R | — / `getMe` | U A E | `{ tenants: [{ id, name, role, active? }] }`; locally `[local]` (decisions 253, 315) |
| `workspace.tenant.get` | `tenantId?` | R | — / `getTenant` | U A E | `{ tenant: { id, name, role, active? } }`; the active one by default; `notMember` |
| `workspace.tenant.open` | `tenantId` | — | — | U | the tenant switch (decision 313): flushes every loaded slice (`notSaved`), opens its last active workspace; `notMember` |
| `workspace.tenant.create` | `name` 1–200, `open?` | — | — / `createTenant` | U A | feature `tenantCreate` (else `refused`, decision 315); the caller its admin; opened unless `open: false` |
| `workspace.directory.list` | `tenantId?` | R | — | U A E | `{ workspaces: [{ id, tenantId, title, rootType?, role?, createdAt, openedAt, pending?, active? }] }`; the active tenant by default; `notMember` |
| `workspace.directory.create` | `title?`, `open?`, `tenantId?`, `rootType?` | — | — | U A | refused without L1 or while the directory does not manage workspaces (`manages()` false; with `.rename` and `.delete`, decision 324); `rootType` one of the mount's `rootTypes` (decision 298), else `invalidArguments`; `notAllowed` without the tenant role; `notMember`; in another tenant opened after a tenant switch (decision 315) |
| `workspace.directory.rename` | `workspaceId`, `title` | I | — | U A | the root's title; `refused` while the directory does not manage workspaces (decision 324) |
| `workspace.directory.open` | `workspaceId` | — | — | U | `notSaved`, `notFound` |
| `workspace.directory.delete` | `workspaceId` | D | — | U | `lastWorkspace` for the tenant's last one (only one lost or deleted elsewhere leaves the tenant empty, decision 319), `notAllowed` (root `owner` or tenant `admin` at L4); active → most recently opened other |
| `workspace.members.list` | `scope` `workspace`\|`tenant`, `workspaceId?`, `tenantId?` | R | — / `listGrants` / `listTenantMembers` | U A | `{ members: [{ id, name, email?, role, inherited? }] }`; without L4 the user alone (locally `[local]`); workspace scope on a loaded workspace (decision 316), else `notFound` |
| `workspace.members.invite` | `scope`, `email`, `role`, `workspaceId?`, `tenantId?` | — | — / `createGrant` / `addTenantMember` | U A | L4 (else `refused`); workspace roles `viewer`\|`editor`\|`owner` on the root, tenant roles `member`\|`admin` (else `invalidArguments`); `notAllowed` |
| `workspace.members.setRole` | `scope`, `userId`, `role`, `workspaceId?`, `tenantId?` | I | — / `createGrant` / `updateTenantMember` | U A | L4; `lastOwner`, `lastAdmin`, `notAllowed`, `notMember` |
| `workspace.members.remove` | `scope`, `userId`, `workspaceId?`, `tenantId?` | D | — / `deleteGrant` / `deleteTenantMember` | U A | L4; `lastOwner`, `lastAdmin`, `notMember` (no own root grant, not in the tenant), `notAllowed` |

- Notify, watch and people tools without `features.notifications` (or a backend) are refused
  `refused` with `params.problem`; a backend 403 likewise.
- Directory and tenant tools are not audited and not undoable (decision 108); member tools are
  audited by the backend (they change no tree, so no local audit entry; decision 316), not
  undoable (decision 253). Workspace-scope members are the root's grants through `ShareClient`
  (06-persistence-sync §9.3); `workspaceId` / `tenantId` default to the active ones. Backend
  problems of the directory, tenant and member tools map to refusals: `last-owner` `lastOwner`,
  `last-admin` `lastAdmin`, `not-member` `notMember`, `forbidden` `notAllowed`, others `refused`
  `{ problem }`; a network failure is `failed`.
- Palette: "Switch to workspace ▸ {title}", "New workspace…", "Switch to tenant ▸ {name}" (more
  than one tenant).
- `workspace.card.copy` is not idempotent and not offered by a backend MCP server (`copyData` and
  ref re-pointing read `data`).
- Bin rules (decision 159): `delete` is permanent on a direct bin item (trash or archive), on the
  empty trash card, or anywhere without a trash; elsewhere `notInTrash`. Permanent deletes run
  `onDelete`; `archive` never does, and archive bins have no purge.
- Placement (decision 95; 01-model §6): `create` at an index is one arrival (no `canMoveChildren`
  check); `move` to the same place changes nothing; reorder needs `canMove`, the parent's
  `canMoveChildren`; leave also `canMoveOut`, `canMoveChildrenOut` and arrival; `copy` checks
  `canCopy` on every copied card and arrival.

### 5.2 Id lists

(decision 157) Tools marked `cardId | cardIds` take 1–500 ids (exactly one of the two). The call
is all-or-nothing: every id passes scope, lock and `canCall`, else the first refusal with its
`cardId`. One registry call: it may dispatch several reducer actions (one per card, each checked
first on the state the ones before it leave), and audit and undo still see one entry and one step.
Ids keep the given order on arrival.

### 5.3 UI tools

All client-only, exposed U unless noted; none logged.

| Tool | Input | Ann. | Notes |
| --- | --- | --- | --- |
| `ui.notify` | `level`, `text` 1–500, `action?` `{ label, tool, args? }`, `sticky?`, `cardId?`, `source?` | — | U A; `{ id }` |
| `ui.notify.dismiss` | `id` | — | U A |
| `ui.inbox.open`, `ui.notifications.open` | — | R I | registered by a shell with that surface |
| `ui.activity.open` | — | I | every shell: focuses the activity card, creating it under the root first (decision 187); refused `unknownType` without the type |
| `ui.shortcuts.open` | — | I | every shell: focuses the shortcuts card, creating it under the root first (decision 204); refused `unknownType` without the type |
| `ui.approvals.open` | — | I | every shell: focuses the tool approvals card, creating it under the root first (decision 265); refused `unknownType` without the type |
| `ui.debug.open` | — | I | every shell: focuses the debug card, creating it under the root first (decision 216); refused `unknownType` without the type |
| `ui.panel.toggle` | `open?` | — | U A |
| `ui.panel.setSection` | `section` `pinned`\|`recent`\|`cards`, `collapsed` | I | |
| `ui.panel.setWidth` | `width` 240–480 | I | decision 206 |
| `ui.pins.add` / `.remove` / `.move` | `cardId`, `index?` / `cardId` / `cardId`, `index` | — / I / I | U A |
| `ui.layout.set` | `layout` `cards`\|`classic` | I | U A; `layoutFixed` |
| `ui.tree.setExpanded` | `cardId`, `expanded` | I | |
| `ui.actions.dismiss` | `cardId` | I | |
| `ui.theme.set` | `mode` | I | U A |
| `ui.singleKeys.set` | `on` | I | |
| `ui.toolApprovals.list` | — | R | `{ policy, session, always }` sorted `<CallerKind>:<tool>` keys (decision 265) |
| `ui.toolApprovals.set` | `key`, `scope` `session`\|`always`, `allowed` | I | grants or revokes session or `ui.toolApprovals` pre-approval (decision 265) |
| `ui.toolPermissions.list` | — | R | `{ rows }`: the permission matrix of §4.3, `ui` only, `clientOnly` (decision 273) |
| `ui.debug.set` | `mode` `grid`\|`spacing`, `on` | I | device pref `ui.debugModes` (decision 216) |
| `ui.card.dock` / `.undock` | `cardId`, `position?` / `cardId?`, `position?` | I | `position` `side`\|`bottom` only with the bottom slot (decision 239); `notDockable`; `unknownType` `{ type: "dock" }` without the dock type (decision 323); decision 247: `ui.card.dock {cardId, position?}` adds a link to the slot's dock card and activates it (already docked there: activates; in the other slot: moves); `ui.card.undock {cardId?, position?}` deletes one link: `cardId` (X) wherever docked, else the active tab of `position`'s slot (unnamed: side, else bottom); `notDocked` `{ cardId }`; both logged as the link's create / delete (one entry, undoable) |
| `ui.dock.activate` | `cardId`, `position?` | I | makes X's tab active in its slot (the dock card's `layoutOptions.active`), not logged; `notDocked` `{ cardId }` |
| `ui.dock.setWidth` | `width` 280–640 | I | |
| `ui.dock.setHeight` | `height` 200–480 | I | only with the bottom slot (decision 239); there `ui.card.dock` / `.undock` and `ui.dock.activate` also take `position?` |
| `ui.assistant.open` | — | — | while a model provider resolves (decision 116) |
| `ui.switcher.open` | `query?` | — | leading `>`: command mode |
| `ui.selection.set` | `cardIds`, `mode?` `replace`\|`add`\|`toggle` | I | decision 157, 03-views §3.3; siblings only |
| `ui.selection.clear` | — | I | focus change, Escape |
| `ui.cardMenu.open`, `ui.settings.open`, `ui.share.open` | `cardId` | R | |
| `ui.movePicker.open`, `ui.copyPicker.open` | `cardId`, `cardIds?` | R | `cardIds`: the selection a bulk Move to… / Copy to… takes (05-shell §4.10) |
| `ui.card.beginRename` | `cardId` | — | |
| `ui.linkPicker.open` | `parentId` | R | `canCall` = add-child check for `link` |
| `ui.file.add` | `parentId`, `type?` | — | with a backend only (decision 164): picks a file, uploads it (`fileTooLarge`, `blobsUnavailable`), then `workspace.card.create` with the type's `fromFile` data; `type` default the first type with `fromFile`; `{ added, id?, number? }` |
| `ui.file.download` | `cardId` | R | with a backend only (decision 199): the first blob the card's type declares (`blobs`; none → `wrongType`), read from the store and returned as a file named after the card's title, downloaded for the `ui` call (decision 167); the `file` type's card-menu Download |

## 6 Card-type actions

### 6.1 Single-card actions

- `CardTypeDef.actions` register as `card.<type>.<name>`, `exposedTo` all kinds (`iframe` for app
  types only), `sync: true`.
- Handler dispatches `runCardAction { id, name, args }`. The reducer runs `run(data, args)` →
  `{ data, result }` purely, without mounting a view, checks `isValid`, replaces `data`; `result`
  returns as `structuredContent` through a per-dispatch side channel.
- Views call their own actions through `ctx.callAction`; `ctx.setData` stays for free-form editors.
- `CardActionDef` flags: `batch: true` (§6.2), `whileLocked: true` (runs on a locked card, the way
  to unlock; 01-model §5), `audited: false` (`chlorofil/unaudited`).
- Async actions (decision 304): a single-card action may declare
  `load(data, args, { cardId, signal? }): Promise<JsonValue>`, the server-backed half
  (a fetch of the application's API). Its tool is not `sync`: after the checks the handler awaits
  `load`, then repeats the card's checks (gone `notFound`, binned, locked, another type) and runs
  `run(data, args, loaded)` on the card's data at that moment; `runCardAction` carries `loaded`, so
  the reducer's run is the same pure run. `run` stays pure and synchronous; `load` never writes. An
  aborted call (`env.signal`, the assistant's Stop) is `declined` "cancelled by the caller" and
  changes nothing; a `load` that throws or resolves a non-JSON value is `actionFailed`. A batch
  action takes no `load` (registration refuses it).
- The audit entry's `before` of any call is the state before its first change (§7), so a change
  made while an async handler awaited is not undone with it.
- Operation: none of its own; syncs as `patchCard` of `data`. Client-only unless the backend runs
  `@chlorofil-os/core`.

### 6.2 Batch and wake

- `batch: true` (decision 157): the tool takes `cardIds` (same type) and the action runs
  `run(items: { id, data }[], args) → { data: Record<CardId, D>, create?: NewCard[], result }`
  where `NewCard = { parentId, type, title?, data? }`. One registry call: `runCardAction` on
  every changed card, then one `addChild` per created card; audit and undo see one entry and one
  step; every created card passes the create checks; any refusal refuses the whole call.
- `onWake: "<action>"` (decision 163): when a card's `Summary.wakeAt` passes, a loaded client
  calls `card.<type>.<action>` on it with `{ now }`, caller `ui`, audited, once per `wakeAt` value
  per client; the action must be idempotent for that value.

### 6.3 Built-in actions

| Tool | Input | Ann. |
| --- | --- | --- |
| `card.note.append` | `text` | — |
| `card.note.replace` | `text` | D I |
| `card.link.retarget` | `targetId` | I |
| `card.trash.setRetention` | `days` 1–365 | I |
| `card.app.getState` | — | R |
| `card.app.setState` | `state`, `summary?` | I |
| `card.app.setSource` | `src` \| `html`, `connectDomains`, `resourceDomains` | D, not `iframe` |
| `card.assistant.record` | `messages`, `transcript` | I, `ui` only, `audited: false` |

`card.note.append` inserts one newline unless the note is empty or either side has whitespace at
the join. `container` has no actions.

## 7 Audit, undo and history

### 7.1 Audit log

```ts
// core/audit.ts
interface AuditEntry {
  id: string; at: string; caller: Caller; tool: string; args: JsonValue;
  before: CardSnapshot[]; after: CardSnapshot[]; undoneBy?: string;
  redoneBy?: string;                         // on an undo entry, the redo that reversed it (§7.2)
  approval?: "session" | "always" | "policy"; // set only when pre-approval skipped dialog (decision 265)
}
```

- Every mutating call whose dispatch changed state appends an entry with the snapshots of every
  touched card (create/copy: `before` empty; delete: the subtree). `ui`-state tools, tools with
  `chlorofil/unaudited`, directory tools and permanent bin deletes are not logged.
- `workspace.import` is not logged and clears the log (memory and storage).
- `workspace.card.setData` from the same caller on the same card within 1s coalesces (first
  `before`, latest `after`).
- Limits: 200 entries and 1MB serialised per workspace per device, oldest dropped
  (`MAX_AUDIT_ENTRIES`, `MAX_AUDIT_LENGTH`). Keys: `chlorofil:audit:<id>`, with a backend
  `chlorofil:audit:<workspace>[:<principal>]` (other principals' logs deleted on load); same
  debounced loop as the workspace; not exported, not synced.
- Each workspace has its own log; a call records into its bound workspace's.

### 7.2 Undo

- `workspace.undo` (Ctrl/Cmd+Z): the newest entry of this device not yet undone (or `entryId`,
  which must be that one: `notNewest`). Every touched card's snapshot must equal the entry's
  `after`, and a card the entry created must not have gained children since, else `changedSince`
  ("Changed since; cannot undo"). Dispatches `applyRecords` with `before` (deleted cards return
  with their ids, created ones are removed).
- A new forward mutation: persisted, synced, logged as `workspace.undo`, not itself undoable.
  Refusals: `nothingToUndo`, `undoOutsideScope`, `changedSince`, `notNewest`.
- `workspace.redo` (Ctrl/Cmd+Shift+Z, decision 284): the newest undo of this device not yet
  redone, while every entry logged after it is an undo or a redo (any other change ends redo:
  `nothingToRedo`). Applies the entry that undo reversed again: every touched card's snapshot must
  equal the entry's `before`, and a card the entry deleted must not have gained children since the
  undo, else `changedSince` ("Changed since; cannot redo"). Dispatches `applyRecords` with
  `after`. The undo entry gets `redoneBy`, the entry loses `undoneBy` and is undoable again;
  repeated redos apply the undone entries in the order they were undone. Logged as
  `workspace.redo`, itself neither undoable nor redoable. `{ redid: { id, tool, title } }`.
  Refusals: `nothingToRedo`, `undoOutsideScope`, `changedSince`. Two tabs' logs merge so that a
  redo in either holds.

### 7.3 Card history

(decision 162)

- `workspace.card.history { cardId, subtree?, limit? }` → `{ entries: { id, at, by?, caller,
  tool, cards: { id, title }[], changes: { cardId, fields: string[] }[] }[] }`, newest first;
  from the backend's history when it serves one (06-persistence-sync), else the local audit log.
- `workspace.card.history.restore { cardId, entryId }` writes the card's snapshot after that
  entry (title, `autoTitle`, data, capabilities; not its place) as a new version: one
  `applyRecords`, logged and undoable. `entryId` is a local audit entry id or a backend
  `CardVersion.rev` (06-persistence-sync §11). Card gone → `notFound`; entry not touching it →
  `invalidArguments`.

## 8 Resources

| URI | Contents (`application/json`) | Readable by |
| --- | --- | --- |
| `chlorofil://focus` | `{ id, path: PathEntry[] }` | `ui`, `assistant`, `external` |
| `chlorofil://card/{id}` | meta, summary, `describe()`, `data` (≤ 16KB, else truncated with a flag) | `ui`, `assistant` (in scope), `external`, `iframe:{id}` own id |
| `chlorofil://card/{id}/summary` | `Summary` | as above |
| `chlorofil://card/{id}/path` | `PathEntry[]` (04 §2) | as above |

`listResources` returns `focus` and the three templates. Reads are memoised selectors; nothing is
stored.

## 9 Edges

- **Iframe bridge** (02-card-types, app card): JSON-RPC 2.0 over `postMessage`; `tools/list`,
  `tools/call`, `resources/read` map 1:1 with caller `iframe:<id>`.
- **WebMCP** (flag `external.webmcp`, off; decisions 179, 264; module `core/browser/webmcp.ts`,
  started by the boot):
  - With a page model context (`document.modelContext`, else `navigator.modelContext`), each tool
    exposed to `external` is registered through
    `registerTool({ name, description, inputSchema, outputSchema?, annotations, execute }, { signal })`,
    its `annotations: { readOnlyHint, consequentialHint, untrustedContentHint }` with
    `consequentialHint = !readOnlyHint` and `untrustedContentHint: true`, following the tool list
    (`onListChanged`; removed or changed tools abort their `AbortController`, and app-exposed tools
    come and go).
  - `execute(input, client)` parses string JSON (non-objects fall back to `{}`), passes
    `client?.signal` to `callTool` as caller `external` (every mutating call confirms; an abort
    while its dialog is open closes the dialog, decision 307) and always resolves an MCP result
    (`isError: true` on refusal or thrown error).
  - Rejected `registerTool` calls are caught: `NotAllowedError` logs one console info line and stops
    the edge; other errors warn naming the tool. Without a model context: a no-op and one console
    info line.
  - Sources: Chrome WebMCP imperative API (`developer.chrome.com/docs/ai/webmcp/imperative-api`,
    `webmachinelearning.github.io/webmcp`).
- **Other origins' WebMCP tools** (mount option `webmcpTools: { fromOrigins, source? }`, absent
  = off; decision 308; module `core/browser/webmcpTools.ts`, registered by the boot):
  - Tools come from the page model context's `getTools({ fromOrigins })`, else its `tools` array (a
    `ToolSource`), else the host's `source` (an object with either); each carries `origin`, `name`,
    `title?`, `description`, `inputSchema?`, `annotations?`. The list is read on every
    `workspace.webmcp.list` and `.call` (so a `toolchange` needs no listener).
  - Only tools whose `origin` is in `fromOrigins` and is not the page's own are offered;
    `fromOrigins` entries that are not secure origins (`https:`, or `http://localhost` /
    `127.0.0.1`) are dropped with one console warning.
  - A call runs `tool.execute(args, { signal })`, else `executeTool(tool, args, { signal })`, with
    `args` an object (never a JSON string); a result `{ content, structuredContent?, isError? }` maps
    to `structuredContent`, else the joined text; any other value is taken as is.
  - Consent is per origin and per session (in-memory, lost on reload): the first call asks through
    `registry.confirm` with title "Use tools of <origin>", never rememberable or
    auto-allowed.
- **Known WebMCP limits** (G8): the declarative form API (not in the WebMCP spec yet),
  `chlorofil://` resources (§8, no WebMCP equivalent) and `requestUserInteraction` (unresolved in
  the WebMCP spec) are not built; Chrome's API carries no destructive hint (decision 297).
- **Backend MCP server** (optional, outside the HTTP contract): only `workspace.*` tools that map
  to backend operations; `card.<type>.*` only when the backend runs `@chlorofil-os/core` with the
  type definitions.

## 10 JSON Schema subset

`core/jsonSchema.ts`, own validator, 2020-12 keywords only: `type` (one or an array), `properties`,
`required`, `additionalProperties` (boolean), `items` (one schema), `enum`, `const`, `minLength`,
`maxLength`, `pattern`, `format` (`uuid`, `date`, `date-time`, `uri`, `email`, simple patterns),
`minimum`, `maximum`, `minItems`, `maxItems`, `uniqueItems`, `oneOf` (of `const`/`type` branches),
`description`, `title`, `default` (documentation only). Any other keyword (incl. `$ref`) fails
registration. Errors `{ pointer, message }[]`, first 5.
