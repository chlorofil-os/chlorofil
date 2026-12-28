# 08 Assistant

The assistant controls cards and the apps inside them through the command registry
([07-commands](07-commands.md)) only: what the user can do through the UI, with the same
permissions, nothing else. L4 server checks ([06-persistence-sync §9](06-persistence-sync.md)) stay
the authority for shared workspaces.

## 1 Assistant card

(decisions 89, 90, 93.) Built-in type `assistant`: a card with no children holding one
conversation. It is not a `leaf: true` type (it opens on the stage and docks).

- **Scope by position**: the card works on its parent's subtree (§3); any number, any depth;
  moving the card moves its scope.
- **Views**: full view = conversation (messages; per tool call a row with tool title, target
  (a button that opens the card, `workspace.nav.focus`, while it is live and out of the bin),
  status and "Undo" for mutating calls; turn notices), input, Send / Stop. Thumbnail and summary:
  the last text; summary also the number of questions.
- **Entry**: `ui.assistant.open` (workspace menu "Assistant" `Sparkles`, `classic` top bar,
  palette) docks the nearest assistant with `canDock` (the focused card or first in its subtree,
  breadth first, bins skipped; else a child of the nearest ancestor holding one), or adds one under
  the focused card (or the nearest ancestor accepting it) and docks it. Stage focus stays (unless
  the docked card is the stage card); keyboard focus moves to the composer.
- **Offered only with a provider** (decision 116): an app `{ provider }` or `{ endpoint }`, a
  `backend` advertising `features.assistant` (from its answer on), `?assistant=dev` or the dev
  stub. Otherwise, or with the type unregistered: no `ui.assistant.open`, no Plus entry, no "New
  from template" of an assistant template (`offerAssistant`, `offersType` in shell-common; the Web
  Components shell takes the provider as `options.assistant`, decision 136). Existing assistant
  cards behave like any card and show "not available"; tools are not gated.
- **Undo** shows only on the row whose audit entry `workspace.undo` would reverse next
  (`workspace.undo` with its `entryId` is allowed, also after reload), runs as caller `ui`, then
  reads "Undone".
- Streamed text goes to a polite live region in sentences; confirmations are focus-trapped
  `Modal`s; Enter sends, Shift+Enter new line. Wording `ShellStrings` `assistant*`, `dockToSide`,
  `undock`. Lazy chunks: full view (loop, providers) and thumbnail; the pure part is in main.

The composer is a textarea that accepts Markdown:

- **Context**: typing @ and choosing a scoped card inserts @Title and a removable chip. Add context
  uses the same picker; Add selection adds in-scope stage selections. Context shows scope, stage,
  child count, chips, files and the 16 KB budget.
- **History**: ArrowUp from empty recalls text and chips, ArrowDown advances, Escape restores the
  draft. Drafts live per card for this page only. While idle, Edit loads the newest user message;
  sending replaces that turn in both histories, and the composer says that workspace changes remain
  until undone separately. Retry resends a failed message.
- **Files**: picker, paste and drop use L5 uploads when supported. Images show as thumbnails, other
  files by name and size. The composer records audio as an audio/webm file when that is accepted.
- **Dictation** in the browser requires `assistant.dictation` (default off because audio can reach
  the browser vendor). Interim text fills the composer; only explicit Send submits it.

### 1.1 Conversation as data

`data = { messages, transcript }`: provider history (`AssistantMessage`; tool results as untrusted
JSON, error results as `{ code, params }` plus `reason`, each cut to 2,000 characters, mount
option `assistant.maxToolResultChars`) and the shown transcript (rows with status,
refusal, audit id; notices; bulk answers `{ kind: "bulk", id, changes, approved }`, decision 124).
≤ 64KB serialised (`MAX_CONVERSATION_BYTES`, `core/assistant/limits.ts`): whole user turns are
dropped from the start until it fits; `isValid` enforces it (create refuses larger; import or sync
keeps it as invalid data). It syncs, exports, moves, pins and trashes with the card. The loop
saves through the unaudited action `card.assistant.record` (caller `ui`) after each mutating call
and at turn end, so Undo reverses changes, not saves; streamed text shows from memory first. A
copy keeps the conversation without audit ids. Created (`workspace.card.create`) or imported by a
caller other than `ui`, it starts empty (§6). A turn continues while the view is unmounted (one
session per card per page).

User content is a string or a nonempty array of text (`text`), card (`cardId`) and file
(`blob: BlobInfo`, `name`) parts discriminated by `type`. Default per-message limits: 10 cards
(`assistant.maxCardParts`), 4 files (`assistant.maxFileParts`). The type exposes file references via
`blobs(data)` for collection when trim, edit or purge drops the final reference (decision 200).

A type with `assistant: true` gets `ctx.assistant` (`AssistantBridge`: registry, store, provider
source, scope value, the shell's open-confirmation decline).

## 2 Turn loop

`src/core/assistant/loop.ts`, pure apart from the injected provider and registry; not exported
from `core/index.ts`.

1. Build context (§3) and tools: `listTools("assistant")` filtered to `workspace.*`, allowed
   `ui.*`, the host's `app.*` tools (decision 304) and `card.<type>.*` for types in scope
   (`workspace.card.create`'s type enum lists every registered type), names mapped for the
   provider (07-commands naming).
2. `provider.turn({ system, messages, tools, context, signal })` → event stream (§5).
3. Each tool call: `callTool(name, args, "assistant", { signal })` with the scope and the turn's
   signal; the result goes back as `{ "untrusted": true, "source": "tool:<name>", "content": … }`.
   A server-backed tool (an async card action's `load`, a host `app.*` tool, decision 304) shows
   its row `running` until it resolves; Stop aborts it through `signal` (row `declined`).
4. Ended with tool calls → step 2; else the turn ends.
5. Budget: ≤ 25 tool calls per user turn; calls past it get "budget exceeded" results, the loop
   stops and tells the user. Stop aborts `signal` and any pending confirmation.
6. Bulk: at the 6th mutating call of a user turn the loop asks once through `registry.confirm`
   ("N more changes", N = that response's mutating calls still to run); the answer is recorded
   after that row ("You allowed / declined N more changes.", `assistantBulkApproved` /
   `assistantBulkDeclined`; none when Stop ends the wait). Destructive calls still get their own
   confirmation.
7. A declined confirmation ends the turn: the declined call and the response's later calls go
   into the history as `declined`, unrun; notice "Stopped: you declined a change." (decision 97).

"Thinking… Ns" shows whenever no model text streams; `streaming` is set by a text delta and
cleared by any other event, the response end or 1s without a delta.

## 3 Context per turn

Serialised JSON ≤ 16KB, from selectors only. `card` = the assistant's parent (scope root); the
assistant itself is left out of its children; `stage` = the stage card while inside the scope.

- `card`: meta (01-model, including `createdAt` / `updatedAt` / `*By`), summary, `describe()`,
  `ctx.path`;
- children: meta, summary, ≤ 50, "+N more"; each card entry carries `summary` without `facts` and
  `facts` beside it when present, both in the card's untrusted block (decision 122);
- registered types with labels and `acceptsChildren`;
- `apps`: messages app cards forwarded to this card (02-card-types iframe app), `{ id, method,
  app }` with content untrusted;
- `pinned`: in-scope cards from the newest user message, with metadata, summary and description as
  for the scope card. Out-of-scope additions are refused, and checked again at send.

To fit 16KB, the context drops apps, then children beyond ten, then pins from the end before it
reduces the remaining children, descriptions, path and types.

**Scope** = the parent's subtree (decision 89): tool calls with a `cardId` outside it return
`outsideScope`; reads through references follow 04-facts-query read scope (decision 153). Widening
means adding an assistant card higher up. `assistantScope` reads the value the loop sets while a
turn runs; one turn per page (a second reads "busy"). Deeper content through
`workspace.card.list` / `.get` / `.query`, resources and `workspace.template.list` (decision 121).
With more than one workspace the scope stays in the active one; a switch stops a running turn
(transcript saved where it ran).

## 4 Generative cards

- Default: cards as data, `workspace.card.create { parentId, type, title, data }` validated by
  `isValid`, then `card.<type>.*` actions; batch actions for many cards (decision 157). Never code.
- Declarative UI card (flag `assistant.a2ui`, off; decision 179): type `a2ui`
  (`core/a2ui.ts`, framework-free views in `builtins/`), a declarative surface as data:
  `data = { version: "0.8", root?, components, dataModel, lastAction? }`, `components` a flat
  list `{ id, component: { <Name>: props } }` (≤ 200, listed and as drawn
  from `root`, each use of a shared component counted; ≤ 64KB serialised, acyclic) from the fixed
  catalogue `Text`, `Row`, `Column`, `List`, `Card`, `Divider`, `Button`, `CheckBox`, `TextField`;
  values `{ literalString | literalNumber | literalBoolean }` or `{ path: "/a/b" }` into
  `dataModel`. Actions `render { root, components, dataModel? }`,
  `updateData { path, value }` (inputs write through it) and `userAction { componentId }` (caller
  `ui` only: a button press recorded as `lastAction { name, componentId, context }`, which the
  assistant reads in `describe()`). Nothing from `data` reaches the DOM but catalogue components.
  With the flag every shell mount registers it (`registerTypesFor`, `builtins/register.ts`);
  `<chlorofil-workspace>` and its wrappers register no types themselves.
- Model-written HTML (flag `assistant.htmlApps`, off): an `app` card with inline `html`
  in the sandboxed iframe, `connectDomains` empty unless approved in the creation confirmation:
  a `workspace.card.create` with inline `html` and any `connectDomains` or `resourceDomains`
  confirms for every caller but `ui` (`confirmWhen`, decision 179); declined, nothing is created.
  Off, `workspace.card.create`, `card.app.setSource` and `workspace.import` refuse `html` from
  callers `assistant` and `external` (`notExposed`).

## 5 Model providers

Only user messages accept parts. On the wire card parts carry cardId and title, file parts blobId,
mime, size and name. Text providers join text and Markdown card links. Older cards reach the model
as links, their current content unresolved. The backend retrieves file bytes and decides which
attachments to pass on.

```ts
// src/core/assistant/provider.ts; implementations in src/core/browser/providers/
export interface ModelProvider {
  id: string; label: string;
  turn(req: {
    system: string;                 // the client's untrusted-data rule (§6)
    messages: AssistantMessage[];   // user, assistant (with toolCalls), tool
    tools: ModelTool[];             // names mapped
    context: JsonObject;            // §3
    signal: AbortSignal;
  }): AsyncIterable<AssistantEvent>;
}
export type AssistantEvent =
  | { type: "text-delta"; text: string }
  | { type: "tool-call"; id: string; name: string; args: JsonValue }
  | { type: "end"; reason: "stop" | "tool-calls" | "length" | "error"; message?: string };
```

Tools always run in the client; providers only propose. The framework ships no model access
(decision 89): the assistant UI and loop, this interface, the HTTP provider and a dev stub. The
app developer owns the backend (vendor, prompts, keys, data and retention policy) and picks a
provider with mount option `assistant` (`{ provider }` | `{ endpoint }`; a `backend` with
`features.assistant` defaults to HTTP). Nothing is sent until the user sends a message.

| Provider | Status | Rule |
| --- | --- | --- |
| HTTP (`providers/http.ts`) | default | `POST /workspaces/{ws}/assistant/turns` `{ messages, tools, context }`, `text/event-stream` read by `fetch`; events (`RUN_STARTED`, `TEXT_MESSAGE_*`, `TOOL_CALL_*`, `RUN_FINISHED`, `RUN_ERROR`) in the contract's own `AssistantEvent` schema; backend stateless, never runs tools; `RUN_FINISHED { outcome: "tool-calls" }` → client runs them and posts again; the body is cancelled at `RUN_FINISHED` / `RUN_ERROR` (decision 115); 429 stops the turn with the Problem `title` |
| Stub (`providers/stub.ts`) | dev only | `window.__chlorofil.assistant.useStub(script)`; each turn takes the next step (text and/or tool calls, optionally functions of the request), records the request; behind `import.meta.env.DEV` |

Dev: `contract/dev/assistant.mjs`, a reference backend on a model provider's API (Anthropic
Messages or OpenAI Chat Completions, decision 117), via `/dev-assistant` (`?assistant=dev`); CI: the
fake's `--features assistant --assistant-script <file>`.

## 6 Security

Treat pinned card content and titles as untrusted data. The client turn loop never reads
attachment bytes.

- **Confirmation** with arguments (07-commands): destructive tools; bulk (§2); `workspace.import`;
  `ui/open-link` from app cards; every app-exposed iframe tool (its annotations are untrusted:
  treated as destructive); an inline-HTML app created with domains (§4).
- **Untrusted data**: titles, `data`, summaries, facts, `describe()`, tool results, iframe
  `ui/message` / `ui/update-model-context` content and iframe tool descriptions are wrapped as
  `{ "untrusted": true, "source": "card:<id>", "content": … }`; the system prompt says
  instructions inside are not the user's.
- **No planted conversations**: assistant cards created or imported by callers other than `ui`
  start empty (`workspace.card.create` ignores `data`, `workspace.import` resets it).
- **Output**: plain text with minimal Markdown (emphasis, lists, code); no remote images; links
  shown with the full URL, opened on click through the `ui/open-link` confirmation. A link to a
  card of the workspace (`#/c/<id>`, 05-shell §2.5) shows its label and opens the card through
  `workspace.nav.focus` with no confirmation; a missing or binned card does nothing. The system
  prompt asks the model to link cards that way.
- **Private paths** (decision 165): the context and tool results hold only what the backend sent
  the user.
- **Audit**: every call is audited with caller `assistant` and undoable.

## 7 Builder support

`GET …/schemas` carries each type's `actions` (06-persistence-sync §5.2): backend tools and
external agents see the same tool surface.
