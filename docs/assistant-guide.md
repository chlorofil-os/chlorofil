# Assistant guide

The assistant is a built-in card type that drives the workspace through the command registry,
the same tools the UI calls, with the same permissions. This guide covers how to turn it on, the
provider interface and the optional extensions. The normative text is
[08-assistant](../specs/spec/08-assistant.md).

The framework ships no model access: the assistant card, the turn loop, the provider interface,
an HTTP provider and a dev stub. The model vendor, prompts, keys and data policy are the
application's.

## How it works

- An `assistant` card holds one conversation. Its scope is its parent's subtree: a tool call on a
  card outside it is refused `outsideScope`. To widen the scope, add an assistant card higher up.
- Each turn, the loop sends the provider the messages, the tools the assistant may call and a
  context of at most 16 KB (the scope card, its children, the registered types).
- The provider only proposes tool calls. The client runs every call through the command registry
  as caller `assistant`, so each one is validated, audited and undoable like a UI action.
- At most 25 tool calls per user turn. Destructive tools confirm with the user first; at the
  sixth change in one turn the loop asks once whether to go on. A declined confirmation ends the
  turn.
- Card titles, data, summaries and tool results reach the model wrapped as untrusted data; the
  system prompt says instructions inside them are not the user's.
- Nothing is sent to a provider until the user sends a message.

The assistant is offered (workspace menu "Assistant", the Add menu, the command palette) only
while a provider resolves. Without one, existing assistant cards show "not available".

## Compose a message

Type Markdown, press Enter to send or Shift+Enter for a new line. Type `@` to search the
assistant’s scope, choose **Add context**, or use **Add selection** for selected stage cards.
Remove individual chips before sending. **Context** shows the scope, stage, children, pins and
16 KB budget. Older references become links. An empty composer recalls messages with ArrowUp
and ArrowDown. Escape restores the draft. Each card keeps its draft until the page closes.

**Edit** replaces the latest turn when you resend. **Retry** repeats a failed turn. Changes
the assistant already made remain in the workspace. Use Undo to reverse those separately.

With L5 and advertised MIME types, attach files by picking, dropping or pasting them. Upload
starts immediately. Recording requires audio/webm support. Dictation is off by default because
the browser can send speech to its vendor. Set `assistant.dictation` to true to enable it.
Finish dictation and review the text before pressing Send.

## Turn it on

The mount option `assistant` picks the provider
([getting-started.md](getting-started.md), [09-architecture §5](../specs/spec/09-architecture.md)):

| Value | Meaning |
| --- | --- |
| `false` | no assistant: no menu item, no tool |
| `{ endpoint }` | the HTTP provider on a backend that serves `POST /workspaces/{ws}/assistant/turns` |
| `{ provider }` | the application's own `ModelProvider` |

A mount with a `backend` that advertises `features.assistant` uses the HTTP provider on that
backend without the option. Both object forms take `maxToolResultChars` (how much of each tool
result's JSON the model sees, default 2,000).

### A backend endpoint

```ts
import { mountChlorofil } from "@chlorofil-os/react";

mountChlorofil(document.getElementById("root")!, {
  assistant: {
    endpoint: {
      baseUrl: "https://example.com/api/chlorofil",
      workspaceId: "main",
      credentials: "include", // cookie auth; or getToken: async () => token for bearer auth
    },
    requireFeature: true, // ask GET /capabilities for features.assistant first
  },
});
```

The backend streams one model turn as Server-Sent Events (`RUN_STARTED`, `TEXT_MESSAGE_*`,
`TOOL_CALL_*`, `RUN_FINISHED`, `RUN_ERROR`; schema `AssistantEvent` in
[contract/openapi.yaml](../contract/openapi.yaml), operation `createAssistantTurn`). It is
stateless per request, holds the model key, and never executes tools: after
`RUN_FINISHED { outcome: "tool-calls" }` the client runs them and posts again.

### Your own provider

```ts
import type {
  AssistantEvent,
  ModelProvider,
  ProposedCall,
  TurnRequest,
} from "@chlorofil-os/core/assistant/provider.js";

const provider: ModelProvider = {
  id: "my-model",
  label: "My model",
  async *turn(request: TurnRequest): AsyncIterable<AssistantEvent> {
    const { system, messages, tools, context, signal } = request;
    const response = await fetch("https://example.com/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ system, messages, tools, context }),
      signal,
    });
    const reply = (await response.json()) as { text: string; toolCalls: ProposedCall[] };
    if (reply.text) yield { type: "text-delta", text: reply.text };
    for (const call of reply.toolCalls) yield { type: "tool-call", ...call };
    yield { type: "end", reason: reply.toolCalls.length > 0 ? "tool-calls" : "stop" };
  },
};

mountChlorofil(document.getElementById("root")!, { assistant: { provider } });
```

`turn` returns an async iterable of `text-delta` and `tool-call` events and ends with exactly one
`end` event (`reason`: `stop`, `tool-calls`, `length` or `error`). The types are in
`chlorofil-os/src/core/assistant/provider.ts`, published as
`@chlorofil-os/core/assistant/provider.js`.

## Tools the assistant sees

`listTools("assistant")`: the `workspace.*` tools exposed to it, the allowed `ui.*` tools and
`card.<type>.*` actions of the types in scope. The card tools:

| Tool | Kind | What |
| --- | --- | --- |
| `workspace.card.get`, `workspace.card.list` | read | a card; a card's children |
| `workspace.card.query` | read | cards by type, facts and meta, sorted and grouped |
| `workspace.search` | read | title and content search |
| `workspace.card.create` | write | a new card of a registered type |
| `workspace.card.rename`, `workspace.card.setData` | write | title; data, checked by the type's `isValid` |
| `workspace.card.move`, `workspace.card.copy` | write | place in the tree |
| `workspace.card.trash`, `workspace.card.archive`, `workspace.card.restore` | write | bins |
| `workspace.card.delete` | destructive | permanent delete of a bin item; confirms |

The full list with schemas and annotations is in
[07-commands](../specs/spec/07-commands.md). A card type's `actions` become tools too
([card-type-guide.md](card-type-guide.md)), which is how an application gives the assistant
domain operations.

## Local development

- **Scripted turns, no model.** In a dev build, `window.__chlorofil.assistant.useStub(script)`
  sets a stub provider that plays the script step by step. The contract fake does the same over
  HTTP: `--features assistant --assistant-script <file>`. CI never calls a model.
- **A real model.** [contract/dev/assistant.mjs](../contract/dev/assistant.mjs) is a reference
  backend (Node built-ins only) that serves `createAssistantTurn` by calling a model provider's
  API: the Anthropic Messages API, or the OpenAI Chat Completions API and the servers compatible
  with it. Start it with a key in the environment (`ANTHROPIC_API_KEY=… node
  contract/dev/assistant.mjs`), then open the dev server with `?assistant=dev`, which proxies
  `/dev-assistant` to it. Providers, models and the Compose service are in
  [contract/README.md](../contract/README.md#assistant-dev-backend). It has no auth or quotas, so
  it is a starting point for a deployment's backend, not one.

## Optional extensions

Feature flags, each off unless set in the mount option `flags`
([flags-and-defaults.md](flags-and-defaults.md), [08-assistant §4](../specs/spec/08-assistant.md)):

| Flag | Effect |
| --- | --- |
| `iframe.appTools` | an iframe app card's declared tools become `card.<type>.<name>` while its full view is mounted; assistant calls to them always confirm |
| `assistant.a2ui` | registers the declarative `a2ui` card type: a fixed catalogue of components the assistant fills with data, never code |
| `assistant.htmlApps` | lets the assistant create `app` cards with inline HTML, run in the sandboxed iframe; a create that declares network domains confirms |
| `external.webmcp` | registers the tools exposed to `external` callers with the browser's WebMCP API |
