/**
 * Contract level L5 Blobs over the HTTP client (spec 06-persistence-sync §10, decision 164):
 * `services.blobs` (`upload`, `read`, `url`, `remove`) and the `ctx.blobs` a full view gets
 * (`blobAccessOf`, refusals instead of rejections). Platform `fetch` only. Browser module: nothing
 * runs at import time.
 */
import {
  BLOBS_UNAVAILABLE,
  type BlobInfo,
  type BlobStore,
  fileTooLarge,
  isBlobInfo,
} from "../blobs";
import { messageOf, NOT_FOUND, type Refusal, refuse } from "../refusal";
import { ProblemError } from "../sync/problem";
import type { BlobAccess } from "../view";
import { type HttpClient, problemOf } from "./httpClient";

/** `services.blobs`: the backend's blob store while it advertises L5. */
export interface BlobsApi extends BlobStore {
  readonly attachments?: () =>
    | { mimes: readonly string[]; maxFiles: number; maxBytes: number }
    | undefined;
  /**
   * `POST …/blobs` with the bytes of `file` (its type as `Content-Type`): the stored blob. Rejects
   * with a ProblemError (413 over `limits.maxBlobBytes`), fetch's TypeError on the network.
   */
  readonly upload: (file: Blob) => Promise<BlobInfo>;
  /** `GET …/blobs/{id}`: the bytes; rejects as `upload` (404 for an unknown blob). */
  readonly read: (id: string) => Promise<Blob>;
  /** The blob's URL (for a backend whose auth rides cookies; bearer auth needs `read`). */
  readonly url: (id: string) => string;
}

/** The blob API of `client`'s workspace; `remove` treats an unknown blob (404) as removed. */
export function createBlobsApi(client: HttpClient): BlobsApi {
  const path = (id: string) => `${client.wsPath}/blobs/${encodeURIComponent(id)}`;
  const available = () => client.caps()?.levels.includes("L5") === true;
  const maxBytes = () => {
    const max = client.caps()?.limits.maxBlobBytes;
    return typeof max === "number" && max > 0 ? max : undefined;
  };
  return {
    available,
    maxBytes,
    attachments: () => {
      const limits = client.caps()?.limits;
      if (!available() || !limits?.assistantAttachmentMimes?.length) return undefined;
      return {
        mimes: limits.assistantAttachmentMimes,
        maxFiles: limits.assistantMaxAttachments ?? 4,
        maxBytes: Math.min(limits.assistantMaxAttachmentBytes ?? Infinity, maxBytes() ?? Infinity),
      };
    },
    async upload(file) {
      const res = await client.request("POST", `${client.wsPath}/blobs`, { body: file });
      if (!res.ok) throw new ProblemError(await problemOf(res));
      const info: unknown = await res.json();
      if (!isBlobInfo(info)) {
        throw new ProblemError({ type: "about:blank", title: "Not a BlobInfo", status: 502 });
      }
      return info;
    },
    async read(id) {
      const res = await client.request("GET", path(id));
      if (!res.ok) throw new ProblemError(await problemOf(res));
      return res.blob();
    },
    url: (id) => `${client.base}${path(id)}`,
    async remove(id) {
      const res = await client.request("DELETE", path(id));
      if (!res.ok && res.status !== 404) throw new ProblemError(await problemOf(res));
      void res.body?.cancel();
    },
  };
}

/** A failed blob request as a refusal: 413 `fileTooLarge`, 404 `notFound`, else `failed`. */
function refusalOf(error: unknown, max: number | undefined, size: number): Refusal {
  if (error instanceof ProblemError) {
    if (error.problem.status === 413) return fileTooLarge(max ?? size);
    if (error.problem.status === 404) return NOT_FOUND;
  }
  const message = messageOf(error);
  return refuse("failed", message, { message });
}

/**
 * `ctx.blobs` over `api` (spec 03-views §1, decision 164): an upload over `maxBytes` is refused
 * before anything is sent, one while L5 is not advertised `blobsUnavailable`.
 */
export function blobAccessOf(api: BlobsApi): BlobAccess {
  return blobAccessFor(() => api);
}

/**
 * `blobAccessOf` over the blob API `current` returns at each call (more than one workspace: the
 * active one's); none is `blobsUnavailable`.
 */
export function blobAccessFor(current: () => BlobsApi | undefined): BlobAccess {
  return {
    available: () => current()?.available() === true,
    maxBytes: () => current()?.maxBytes(),
    async upload(file) {
      const api = current();
      if (!api?.available()) return BLOBS_UNAVAILABLE;
      const max = api.maxBytes();
      if (max !== undefined && file.size > max) return fileTooLarge(max);
      return api.upload(file).catch((error: unknown) => refusalOf(error, max, file.size));
    },
    async read(id) {
      const api = current();
      if (!api?.available()) return BLOBS_UNAVAILABLE;
      return api.read(id).catch((error: unknown) => refusalOf(error, undefined, 0));
    },
  };
}
