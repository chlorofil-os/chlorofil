# ChloroFilOS backend contract

Backend-agnostic API contract for storing and syncing ChloroFilOS workspaces. Any backend —
PHP/Laravel, Node, Go, Python, a BaaS behind a thin function layer — implements it; the client is
`HttpStorageAdapter` in the framework-free core ([06-persistence-sync §1.1, §5](../specs/spec/06-persistence-sync.md)).

| File | What |
| --- | --- |
| [openapi.yaml](openapi.yaml) | OpenAPI 3.1. Source of truth for HTTP operations, schemas, Problem types (`x-chlorofil-problem-types`), example `securitySchemes`. |
| [asyncapi.yaml](asyncapi.yaml) | AsyncAPI 3.0. SSE events on `GET /workspaces/{ws}/sync/stream` and `GET /me/stream`, CloudEvents 1.0 envelopes. Reuses `CardRecord`, `ActivityEntry` and `Notification` from openapi.yaml. |
| [redocly.yaml](redocly.yaml) | Redocly lint rules for openapi.yaml (`npm run contract:lint`). |
| [schemathesis.toml](schemathesis.toml) | Schemathesis settings for `npm run contract:fuzz`. |
| [fake/server.mjs](fake/server.mjs) | The contract fake: in-memory test double, Node built-ins only. |
| [dev/assistant.mjs](dev/assistant.mjs) | Reference assistant backend for development (`createAssistantTurn`) on a model provider's API (Anthropic Messages, OpenAI Chat Completions); Node built-ins only. |

openapi.yaml and asyncapi.yaml are hand-written YAML; no tooling is needed to edit them. The repo's dev tooling, run from `chlorofil-os/`: `npm run contract:lint` (Redocly + AsyncAPI parser),
`npm run contract:types` (regenerates `src/core/contract/openapi.ts` after a YAML change),
`npm run contract:check` (lint + types drift, part of `npm run check`), `npm run contract:fuzz`
(Schemathesis against the fake; needs Node and Docker, or uv with `FUZZ_RUNNER=uvx`). Rationale and client behaviour are
in [06-persistence-sync §5](../specs/spec/06-persistence-sync.md).

## Levels

A backend implements a subset and advertises it in `GET /capabilities`. Every operation in
openapi.yaml carries `x-chlorofil-level`; operations of an unadvertised level answer 501
`urn:chlorofil:problem:not-implemented`.

| Level | Requires | Operations | Client behaviour |
| --- | --- | --- | --- |
| L0 Document | — | `GET /capabilities`, `GET`/`PUT /workspaces/{ws}/document` (ETag, If-Match, 412) | Whole-document load/save; polling with If-None-Match |
| L1 Tree | L0 | workspaces list/create/get/delete, card get (`depth`), create, merge-patch, delete (tombstones), move; `GET /schemas` | Same as L0 plus per-card REST for tools and partial reads; more than one workspace per user (below) |
| L2 Sync | L1 | `GET /sync/pull`, `POST /sync/push` | Outbox, checkpoint pull, per-card conflicts |
| L3 Stream | L2 | `GET /sync/stream` (SSE), `POST /sync/stream-ticket` (feature) | Live updates, resume by `Last-Event-ID` |
| L4 Share | L1 | grants, link tokens, `GET /cards/{id}/permissions` | Share dialog manages access |
| L5 Blobs | L0 | `POST /workspaces/{ws}/blobs`, `GET`/`DELETE /workspaces/{ws}/blobs/{blobId}`; `limits.maxBlobBytes` | `file` cards: upload, download, delete on purge |

Optional features (any level): `schemasWrite`, `export`, `import`, `importAsync` (the fake:
`--features export`, `--features import,importAsync`), `streamTicket`,
`assistant` (the fake: `--features assistant --assistant-script <file>`), `activity` (L1+) and
`notifications` (both need an auth scheme other than `none`; the fake: `--features
activity,notifications` with `--auth bearer` or L4), `history` (L1+; the fake: `--features
history`), `directoryEvents` (auth other than `none`; the fake: `--features directoryEvents`) and
`tenantCreate` (L1; the fake advertises it at L1).

**Document `ui`.** The client's `PUT …/document` body is `tree` (plus `meta`), never `ui`: view
state (focus, pins, expanded rows…) stays on each device (plan decision 327). `ui` stays optional
and opaque: a server stores one an older client sends and answers it on `GET`, and the client reads
it only to seed a device that has none.

**Card meta.** Every live `CardRecord` carries `createdAt` / `createdBy` (set on
create) and `updatedAt` / `updatedBy` (set on every write); they are read-only and
server-assigned, values a client sends are ignored, and `*By` (the principal id) is absent without
identities. In document mode (L0) the stamps ride each `CardNode` as the client stamped them; a
node without them gets the server's. The fake stamps every write with the bearer user. References
(`{ ref: CardId }`) are plain JSON inside `data`: the server neither parses nor
rewrites them.

**Bins.** `binned { bin: "trash" | "archive", from, index, at }` rides a record
like `title`: `trash` on exactly the trash card's direct children, `archive` on the children an
archive owner keeps in its archive (`from` need not exist; `index` among `from`'s live children).
The server stores it as given; a merge patch with `binned: null` removes it (a restore).

**Card history (feature `history`).** `GET
/workspaces/{ws}/cards/{id}/history?subtree&cursor&limit` → `{ items: CardVersion[], next? }`,
newest first: one `CardVersion { rev, at, actor, operation, fields, record }` per write you apply
(`actor` and `operation` as in activity, `fields` the merge fields it changed plus `place`,
`record` the card after it), kept at least `limits.historyRetentionSeconds`; `subtree` covers the
cards that were below the card at write time; only cards the caller can read (L4). The client's
`workspace.card.history` reads it when advertised and restores a version through a normal write.
The fake keeps the newest 10000 versions per workspace.

**Blobs (L5).** `POST /workspaces/{ws}/blobs` stores the raw body (its
`Content-Type`, required, is the blob's `mime`; none is 400) and answers 201 `BlobInfo { id, mime, size }` with a server
id; a body over `limits.maxBlobBytes` is 413 `payload-too-large`. `GET …/blobs/{blobId}` answers
the bytes with that `Content-Type`, a strong `ETag` (304 on `If-None-Match`) and immutable
caching; `DELETE` is 204, an unknown blob 404. At L4 any role in the workspace reads, `editor`
anywhere in it writes. Cards hold the `BlobInfo` in their `data` (the built-in `file` type);
export and import carry it, not the bytes. The client deletes a blob when a purge removes the
last card holding it. The fake: `--levels …,L5`, `--max-blob-bytes <n>` (default 10 MiB).

**Private data paths (L4).** `PUT /schemas` may publish per type `privatePaths: {
path: JSON Pointer, level: "editor" | "owner" }[]`. For a caller whose effective role on a card
is below `level`, remove the value at `path` from every record you answer with (card reads, pull,
stream, document, export, history) and keep the stored value when that caller writes the card
(a value it sends there is ignored). The fake does both, and requires `editor` on the root for a
schemas write at L4.

### Activity, notifications, people, watches

- **Identity:** `GET /me` → `{ id, name, email?, avatarUrl? }` (the `user` principal grants name).
  **People directory** (L4, provision): `GET /workspaces/{ws}/people?cardId` → `{ items: { id,
  name, avatarUrl? }[] }`, the users with access to the workspace or the card (grants on it and its
  ancestors, redeemed links), groups expanded; any role that can read the card, else 403.
- **Activity** (`activity`): `GET /workspaces/{ws}/activity?cursor&limit&cardId&actor&since`,
  newest first; `activity.appended` on the workspace stream. Record the writes you apply; a push
  mutation's optional `meta: { tool, auditId?, caller }` names the client's tool call (group
  mutations by `auditId` into one entry, map `caller` to the actor kind: `ui` user, `assistant`,
  `external`, `iframe:`/`card:` app); a `PUT …/document` body carries the same `meta` when one
  tool call made the save (never store it).
- **Notifications** (`notifications`): declare connectors in `capabilities.notifications`
  (`kind` open, `connect: none | form | oauth`, `configSchema` in the [07-commands §10](../specs/spec/07-commands.md) subset,
  `secretFields`, `targets`) and `webPush.vapidPublicKey`; never name providers. Inbox
  `/me/notifications` (+ `/read`, `DELETE …/{id}`), per-user SSE `GET /me/stream` (ticket `POST
  /me/stream-ticket`; `notification.created`, `.read`, `.deleted`, `watch.changed`,
  `watch.deleted` to every open stream of the user; keep the user's recent events and replay
  those after `Last-Event-ID` / `lastEventId`, or send one `user.reset` when you cannot),
  `POST /workspaces/{ws}/notifications` fanned out by recipient preferences. Scheduled
  delivery is the provision apps build reminders on: hold until `deliverAt` and deliver with no
  client connected; a `key` names the pending one (unique per workspace; posting it again
  replaces; `DELETE …/notifications/scheduled/{key}` cancels, 404 when none; `?cardId` limits it
  to one about that card); a key is free again after delivery. `POST
  /workspaces/{ws}/notifications/batch` takes up to 500 such bodies as `{ items }` and answers 200
  `{ results }`, one `{ receipt }` or `{ problem }` per item in order, each item handled on its own
  in array order (a body that breaks the schema is one 400). Channels `/me/notification-channels`
  (validate `config` against the connector's schema; `…/connect/{kind}` returns your OAuth
  `redirectUrl`, which ends back at the client's `returnUrl`), the same under
  `/workspaces/{ws}/notification-channels` for `share` holders; a webhook delivery is signed with
  `X-Chlorofil-Signature: sha256=<hex HMAC-SHA256 of the raw body under the channel secret>`.
  Preferences: matrix kind → channel id (`inApp`, `webPush`, channel ids) → on/off, `*` the
  default kind; `digest` (`hourly` / `daily`: one delivery per user channel, not in-app or Web
  Push, at the next full hour / midnight); `quietHours` (hold Web Push and channel deliveries
  until they end; the inbox still fills). Workspace channels and channel tests are never held. Web Push subscriptions: `POST`/`DELETE
  /me/push-subscriptions` (`?endpoint=` on delete); payload `{ title, body, cardId?,
  workspaceId? }`. Your own kinds: `share.granted`, `link.redeemed`, `sync.conflict`,
  `sync.rejected`, `card.changed`, `card.deleted`; every other kind is the application's.
- **Card watches** (`notifications`): `POST /me/watches` `{
  workspaceId, cardId, subtree }` (201, or 200 updating `subtree` of the caller's watch on that
  card; read access needed, else 403), `DELETE /me/watches/{id}`, `GET
  /me/watches?workspace&cursor&limit` (newest first; `inaccessible: true` on a watch whose card
  the caller can no longer read). Match every write you apply (one per activity entry) against
  the workspace's watches: a watch on X matches when the write's cards include X, or with
  `subtree` any card under X where the write found it (a move: before or after). Send one
  notification per write and watcher through your usual fan-out (inbox, stream, push, channels,
  preferences, digest): `card.changed` with the card written (or the watched one), or
  `card.deleted` when the watched card was deleted permanently, then remove that watch; never to
  the writer, nothing for an `inaccessible` watch. Send each change to a user's watches on their
  stream: `watch.changed` (post, `inaccessible` turning on or off) and `watch.deleted` (delete,
  removal after the card's delete).
- **The fake** implements all of it in memory (watches are matched on every write, also without
  `--features activity`): `--groups crew=c+d` for group principals; every
  delivery (inbox, Web Push with its payload, each channel, signed webhook bodies) is logged at
  `GET /_fake/deliveries` (`DELETE` clears) instead of leaving the process; the `slack` connector's
  OAuth runs through `GET /_fake/oauth/authorize`; `ticket-desk` is a kind no client knows.
  Digest and quiet hours hold deliveries on a timer; test hooks: `GET /_fake/held` (what is held),
  `POST /_fake/flush` (release it all now; a digest is logged with `digest` and its
  `notificationIds`, a delivery held by quiet hours with `quiet: true`), `POST
  /_fake/user-streams/close[?user=][&forget=true]` (end the open user streams so clients resume;
  `forget` drops the kept events, so the resume gets `user.reset`).

Feature `assistant` ([08-assistant §5](../specs/spec/08-assistant.md)): `POST /workspaces/{ws}/assistant/turns` streams one model turn
as SSE (`AssistantEvent`). The backend holds the model key and
vendor choice, is stateless per request, and never executes tools — the client runs them through
its command registry ([07-commands](../specs/spec/07-commands.md)). It touches no workspace state, so it is available at any level
(`x-chlorofil-level: L0` + `x-chlorofil-feature: assistant`, like `export`/`import`).

`GET /schemas` also carries each type's card `actions` (JSON Schemas + MCP annotations) when the
client published them with `PUT /schemas`. The server stores them and never runs them: card
`data` is opaque. A backend that wants to offer an MCP server of its own can therefore expose only
the `workspace.*` tools that map to its L1/L4 operations ([07-commands §9](../specs/spec/07-commands.md)).

Smallest valid backend: L0 with `auth: [{type: none}]` — a key/value blob store with an ETag.

### More than one workspace

On an L1 backend the client always works with several workspaces (decision 250; no mount option):
it lists the caller's workspaces with `GET /workspaces` (every page, `next`; `?tenant=`, below),
creates one with `POST /workspaces` (`{ id, title, tenantId?, rootType? }`), renames one it has not
loaded with `PATCH /workspaces/{ws}/cards/root` (`If-Match`, `application/merge-patch+json`) and
deletes one with `DELETE /workspaces/{ws}` (L1; `If-Match` optional; `owner` on the root at L4,
else any writer; the workspace's cards are tombstoned, 204). `Workspace.title` is the root card's
title. Card ids are unique per workspace, not across workspaces. Each workspace gets its own
storage adapter; only the active one keeps the stream (or poll) open, the others push their outbox
and idle, then pull from their checkpoint when opened again. `POST /links/{token}` answering
another `workspaceId` makes the client open that workspace. An L0 backend keeps the configured
workspace (the client logs one `console.info`). The fake implements `DELETE /workspaces/{ws}`.

### Tenants

Every workspace belongs to one tenant ([06-persistence-sync §5.5](../specs/spec/06-persistence-sync.md),
decisions 248–252, 311): `Workspace.tenantId` (required) and `rootType`, `GET /workspaces?tenant=`,
`POST /workspaces { id, title, tenantId?, rootType? }` (400 `tenant-required` without `tenantId` for
a caller in more than one tenant, 403 `not-member` into a tenant the caller is not in). Tenants (L1):
`GET /tenants`, `GET` / `PATCH /tenants/{tenantId}` (merge patch, `If-Match`, admin), `POST
/tenants { name }` only with feature `tenantCreate` (else the backend provisions them). Members (L4):
`GET` / `POST /tenants/{tenantId}/members` (a `user` or `email` principal and `member | admin`,
upsert), `PATCH` / `DELETE /tenants/{tenantId}/members/{userId}`; 409 `last-admin` when the last
admin would go; a removed member loses their user grants and redeemed links in the tenant's
workspaces. A tenant admin is an implicit `owner` of every root in the tenant (permissions source
`tenant-admin`). `GET /me` lists `tenants: [{ id, name, role }]`. A deleted workspace answers 410
`workspace-gone` on every `/workspaces/{ws}…` call, and its id stays taken. Feature
`directoryEvents` puts `directory.changed { tenantId }` and `membership.changed { workspaceId?,
tenantId, role | null }` on `GET /me/stream` (asyncapi.yaml).

The fake (decision 312) serves tenants `acme` and `globex`, each with admin `admin`; a user in no
tenant joins `acme` as `member` on their first request. `--tenants acme=a:admin+b,globex=c`
replaces the named tenants' members (role `member` unless `:admin`). `npm run contract:fuzz` runs
it with `--tenants acme=fuzz:admin --features …,directoryEvents`.

## Conformance (backend implementers)

External tools, not dependencies of this repo. The repo
runs the same check against its fake with `npm run contract:fuzz`.

```sh
# Property-based conformance against a running backend, all operations it advertises
docker run --rm --network host -v "$PWD/contract:/contract:ro" schemathesis/schemathesis:4.31.0 \
  run /contract/openapi.yaml --url "$BASE_URL" \
  --checks all --header "Authorization: Bearer $TOKEN" \
  --include-operation-id getCapabilities --include-operation-id getDocument --include-operation-id putDocument
# Drop the --include-operation-id filters once the backend advertises L1+.
# Stateful sequences (create → patch → move → delete): openapi.yaml carries OpenAPI links, so
# Schemathesis runs them too; the client's suites `backend-*-criteria` and `sync-criteria` cover
# the client side.

# Server stubs, if wanted
openapi-generator generate -i contract/openapi.yaml -g php-laravel   -o out/laravel
openapi-generator generate -i contract/openapi.yaml -g go-server     -o out/go
openapi-generator generate -i contract/openapi.yaml -g python-fastapi -o out/fastapi
```

Schemathesis flags change between major versions; check `schemathesis run --help` for the
installed one.

Implementation notes that the schema cannot express:

- Sort siblings by `(orderKey, id)` with byte comparison (MySQL: `ascii_bin`/`utf8mb4_bin`
  collation; PostgreSQL: `COLLATE "C"`).
- `rev` must change on every write; `checkpoint` must be monotonic per workspace and unique per
  change (a per-workspace sequence number is enough).
- Remember processed `mutationId`s for `limits.mutationIdRetentionSeconds` and return the original
  outcome on replay.
- SSE under PHP-FPM holds one worker per open stream: set `limits.streamMaxSeconds` low (e.g. 60–300)
  and disable proxy buffering (`X-Accel-Buffering: no` on nginx).

## Frontend work without a backend

The contract fake (`contract/fake/server.mjs`) keeps state in memory and implements every level
and feature:

```sh
node contract/fake/server.mjs --port 4011 --levels L0,L1,L2,L3
```

Point the client at `http://127.0.0.1:4011`. It is a test double, not a reference backend; its
header comment lists the options.

## Assistant dev backend

The framework ships no model access: a deployment's backend implements
`createAssistantTurn` with its own model vendor, prompts, keys and data policy.
[dev/assistant.mjs](dev/assistant.mjs) (Node built-ins only) is a reference
implementation for local development: it serves that operation by calling a model provider's API
with the request's tools as native tool definitions, streams the text as it arrives and sends
the proposed tool calls once the model's turn ended normally. It never runs a tool, keeps no
state, and has no auth or quotas of its own, so it is not a deployment.

| Provider | API | Needs |
| --- | --- | --- |
| `anthropic` | Anthropic Messages API | `ANTHROPIC_API_KEY`; model `ASSISTANT_MODEL` (default `claude-opus-5-5`), `ASSISTANT_EFFORT` (default `medium`), `ANTHROPIC_BASE_URL` |
| `openai` | OpenAI Chat Completions API, also served by other vendors and local model servers | `ASSISTANT_MODEL`; `OPENAI_API_KEY` (optional for a local server), `OPENAI_BASE_URL` (default `https://api.openai.com/v1`) |

`ASSISTANT_PROVIDER` (or `--provider`) picks one; unset, it is the one whose key is set.
`ASSISTANT_MAX_TOKENS` and `ASSISTANT_TIMEOUT` (seconds per model call, default 300) apply to
both. Every call is billed by the provider. The key stays in the backend process: it is never
sent to the browser or logged.

- **Host:** `ANTHROPIC_API_KEY=… node contract/dev/assistant.mjs` (binds `127.0.0.1:4013`; it has
  no auth, so keep it on loopback), a dev server (`npm run dev`, which proxies `/dev-assistant`
  to `CHLOROFIL_DEV_ASSISTANT`, default `http://127.0.0.1:4013`), then open the app with
  `?assistant=dev`.
- **Compose:** `docker compose --profile dev-assistant up -d assistant-dev` with the key in the
  shell environment or the gitignored `.env`; the `web` service proxies to it.
- **One request:** `node contract/dev/assistant.mjs once request.json` prints the SSE.
- **Another origin:** the server sends no CORS headers unless `ASSISTANT_ALLOW_ORIGIN` names the
  one origin allowed to call it, and it accepts only `application/json` bodies.
- CI never calls a model: the fake's `--features assistant --assistant-script <file>` answers
  scripted turns (`test/e2e/assistant-dock-criteria.mjs`).

## No versioning

ChloroFilOS is 0.x and the contract is unversioned. Changes are made in place.

- `info.version` in both files is the fixed placeholder `"0.0.0"`, kept only because OpenAPI and
  AsyncAPI require the field. It carries no meaning and is never bumped or read.
- No version in the base path (e.g. `https://example.com/api/chlorofil`), in headers or in
  bodies; `GET /capabilities` has no contract version and there is no version negotiation. The
  client uses only the levels and features a backend advertises.
- Card records, documents and export files carry no schema or data version field.
- Clients ignore unknown fields, event types and features.
