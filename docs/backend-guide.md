# Backend guide

ChloroFilOS runs entirely in the browser by default (`localStorage`). To store and sync
workspaces on a server, implement the backend contract in [contract/](../contract/) and pass the
mount option `backend`. The reference is [contract/README.md](../contract/README.md), the schemas
are [openapi.yaml](../contract/openapi.yaml) and [asyncapi.yaml](../contract/asyncapi.yaml), and
the client's behaviour is [06-persistence-sync](../specs/spec/06-persistence-sync.md).

Any stack that speaks HTTP and JSON can implement the contract. This repository ships the contract,
an in-memory fake for tests ([contract/fake/server.mjs](../contract/fake/server.mjs)) and the
client (`HttpStorageAdapter` in the core), but no production backend.

## Levels

A backend implements a subset of the levels L0 Document, L1 Tree, L2 Sync, L3 Stream, L4 Share and
L5 Blobs, and optional features, and advertises them in `GET /capabilities`. What each needs and what
the client does with it: [contract/README.md](../contract/README.md#levels).

## The smallest backend: L0

A key/value store with an ETag per workspace is a valid backend.

`GET /capabilities` must answer without credentials:

```json
{
  "levels": ["L0"],
  "features": {
    "schemasWrite": false,
    "export": false,
    "import": false,
    "importAsync": false,
    "streamTicket": false,
    "assistant": false
  },
  "auth": [{ "type": "none" }],
  "conflictPolicy": "client",
  "limits": { "maxDocumentBytes": 4194304, "pollMinSeconds": 30 }
}
```

`GET /workspaces/{ws}/document` answers the stored document with a strong `ETag`, and 304 when
`If-None-Match` matches it.

`PUT /workspaces/{ws}/document` stores the body when `If-Match` equals the current `ETag`
(`If-None-Match: *` creates the workspace) and answers the new `ETag`; otherwise it answers 412
and the client resolves the conflict. The client puts the tree alone: each device keeps its own
view state (focus, pins, expanded rows, theme), so browsing writes nothing to the backend. Bodies,
headers and Problem types are in `openapi.yaml` (`getDocument`, `putDocument`).

## Connect the shell

```ts
import { mountChlorofil } from "@chlorofil-os/react";

mountChlorofil(document.getElementById("root")!, {
  backend: {
    baseUrl: "https://example.com/api/chlorofil",
    workspaceId: "0b0e6a52-6c1c-4c5e-9f0e-0d7a2d6d7f11",
    credentials: "include", // cookie auth; or getToken: async () => token for bearer auth
    pollSeconds: 30,
  },
});
```

The client reads `GET /capabilities` first and uses only what the backend advertises: document
mode at L0 and L1, the sync engine from L2, the stream from L3. `pollSeconds` is the interval
between polls or pulls without a stream (default 30, never below the backend's
`limits.pollMinSeconds`). A `directory` option wins over `backend`. On
`<chlorofil-workspace>` and the framework wrappers the same object goes in `options.backend`
([getting-started.md](getting-started.md)).

## Check conformance

Run from `chlorofil-os/`:

| Command | What |
| --- | --- |
| `npm run contract:lint` | Redocly and the AsyncAPI parser over the two YAML files |
| `npm run contract:check` | lint plus drift of the generated types (part of `npm run check`) |
| `npm run contract:fuzz` | Schemathesis against the contract fake (needs Docker, or uv with `FUZZ_RUNNER=uvx`) |

Against your own backend, run Schemathesis on the contract directly; the command, the server-stub
generators and the implementation notes the schema cannot express (sibling sort order, `rev` and
`checkpoint` rules, mutation replay, SSE under PHP-FPM) are in
[contract/README.md](../contract/README.md#conformance-backend-implementers).

## Iframe app cards

Third-party app cards run in a sandboxed iframe. With the mount option `sandboxOrigin`, they run
in the sandbox proxy served from that origin at `/sandbox-proxy.html` (the file is
`@chlorofil-os/core/sandbox-proxy.html`); without it, in an opaque-origin
`sandbox="allow-scripts"` frame ([02-card-types §5.3](../specs/spec/02-card-types.md)). Serve the
proxy from an origin other than the application's.

## Assistant attachments

- For user messages, accept plain strings and ordered arrays of `AssistantContentPart`
  ([OpenAPI](../contract/openapi.yaml)): text parts, card parts (cardId, title) and file parts
  (blobId, name, mime, size).
- Treat card titles and context as untrusted data.
- Only resolve files in the authorized workspace. Verify the stored metadata and the advertised
  limits before contacting a provider. Answer an unsupported file with HTTP 422 and
  `urn:chlorofil:problem:unsupported-attachment`.
- Advertise L5 and `limits.assistantAttachmentMimes` to enable the picker. Set
  `assistantMaxAttachments` per message and `assistantMaxAttachmentBytes` per file.

The contract fake with L5 and the assistant feature echoes parts. For local development,
`ASSISTANT_BLOB_BASE_URL` points assistant-dev at a trusted, unauthenticated dev blob service for
JPEG, PNG and WebP images, with the same workspace ID on both endpoints. The dev provider limits
each image to 5 MiB and the request to 20 MiB of images.
