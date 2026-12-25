# Backend guide

ChloroFilOS runs entirely in the browser by default (`localStorage`). To store and sync
workspaces on a server, implement the backend contract in [contract/](../contract/) and pass the
mount option `backend`. This guide is the short path; the reference is
[contract/README.md](../contract/README.md), the schemas are
[openapi.yaml](../contract/openapi.yaml) and [asyncapi.yaml](../contract/asyncapi.yaml), and the
client's behaviour is [06-persistence-sync](../specs/spec/06-persistence-sync.md).

The contract is backend-agnostic: any stack that speaks HTTP and JSON implements it. This
repository ships the contract, an in-memory fake for tests
([contract/fake/server.mjs](../contract/fake/server.mjs)) and the client (`HttpStorageAdapter` in
the core). It ships no production backend.

## Levels

A backend implements a subset and advertises it in `GET /capabilities`. Operations of a level it
does not advertise answer 501. Every operation in `openapi.yaml` carries its level as
`x-chlorofil-level`.

| Level | Needs | Operations | What the client does with it |
| --- | --- | --- | --- |
| L0 Document | | `GET /capabilities`; `GET` / `PUT /workspaces/{ws}/document` with `ETag`, `If-Match`, 412 | loads and saves the whole workspace; polls with `If-None-Match` |
| L1 Tree | L0 | workspaces list, create, get, delete; card get, create, merge-patch, delete, move; `GET /workspaces/{ws}/schemas` | per-card REST for tools and partial reads; more than one workspace |
| L2 Sync | L1 | `GET /workspaces/{ws}/sync/pull`, `POST /workspaces/{ws}/sync/push` | outbox, checkpoint pull, per-card conflicts |
| L3 Stream | L2 | `GET /workspaces/{ws}/sync/stream` (SSE) | live updates, resume by `Last-Event-ID` |
| L4 Share | L1 | grants, link tokens, `GET /workspaces/{ws}/cards/{id}/permissions` | the Share dialog; roles |
| L5 Blobs | L0 | `POST /workspaces/{ws}/blobs`; `GET` / `DELETE /workspaces/{ws}/blobs/{blobId}` | `file` cards: upload, download, delete on purge |

Optional features at any level, each a flag under `features` in the capabilities: `schemasWrite`,
`export`, `import`, `importAsync`, `streamTicket`, `assistant`, `activity`, `notifications`,
`history`. What each needs is in [contract/README.md](../contract/README.md#levels).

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
and the client resolves the conflict. Request and
response bodies, headers and Problem types are in `openapi.yaml` (`getDocument`, `putDocument`).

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
`limits.pollMinSeconds`). A mount with `storage` set ignores `backend`. On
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

## Work on the client without a backend

- **The contract fake** keeps state in memory and implements every level and feature:
  `node contract/fake/server.mjs --port 4011 --levels L0,L1,L2,L3` (its header comment lists the
  options: `--levels`, `--features`, `--auth bearer`, limits). The browser suites run against it.
  It is a test double, not a reference backend.

## Iframe app cards

Third-party app cards run in a sandboxed iframe. With the mount option `sandboxOrigin`, they run
in the sandbox proxy served from that origin at `/sandbox-proxy.html` (the file is
`@chlorofil-os/core/sandbox-proxy.html`); without it, in an opaque-origin
`sandbox="allow-scripts"` frame ([02-card-types §5.3](../specs/spec/02-card-types.md)). Serve the
proxy from an origin other than the application's.

## Versioning

The contract is unversioned: no version in the path, headers or bodies, and `info.version` is a
placeholder. Clients use only the levels and features a backend advertises and ignore unknown
fields, events and features ([contract/README.md](../contract/README.md#no-versioning)).

## Assistant attachments

For user messages, accept plain strings and ordered arrays of `AssistantContentPart`
([OpenAPI](../contract/openapi.yaml)). Text parts contain text, card parts carry cardId and
title, and file parts carry blobId, name, mime and size. Treat card titles and context as
untrusted data. Only resolve files in the authorized workspace. Verify the stored metadata
and the advertised limits before contacting a provider. Respond with HTTP 422 and
`urn:chlorofil:problem:unsupported-attachment` when a file is unsupported.

Advertise L5 and `limits.assistantAttachmentMimes` to enable the picker. Set
`assistantMaxAttachments` per message and `assistantMaxAttachmentBytes` per file.
The contract fake with L5 and the assistant feature echoes parts. For local development,
`ASSISTANT_BLOB_BASE_URL` points assistant-dev at a trusted, unauthenticated dev blob
service for JPEG, PNG and WebP images. Use the same workspace ID on both endpoints.
The dev provider limits each image to 5 MiB and the request to 20 MiB of images.
