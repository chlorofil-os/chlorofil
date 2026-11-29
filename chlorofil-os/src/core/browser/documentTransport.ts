/**
 * Document mode's network (core/sync/document.ts `DocumentTransport`) over the HTTP client: `GET
 * …/document` (conditional with `If-None-Match`), `PUT …/document` (`If-Match`, or
 * `If-None-Match: *` to create it; with `takeMeta`, the body's `meta` names the one tool call
 * behind the save, for the activity feed) and, with `features.import`, `POST …/import`
 * (`If-Match`; an `importAsync` job is polled to its end), bodies returned unparsed. Browser
 * module: nothing runs at import time.
 */
import { exportFile } from "../exportImport";
import { isPlainObject } from "../jsonSchema";
import type { WriteMeta } from "../notifications";
import type { DocumentTransport, Written } from "../sync/document";
import type { Persisted } from "../sync/persisted";
import { ProblemError } from "../sync/problem";
import { backendLink, type HttpClient, problemOf } from "./httpClient";

const JOB_POLL_MS = 1000;
/** Polls of an `importAsync` job before it counts as failed (about two minutes). */
const JOB_POLLS = 120;

/** A rev as an ETag, or null when `body` carries none. */
function etagOf(body: unknown): string | null {
  return isPlainObject(body) && typeof body["rev"] === "string" ? `"${body["rev"]}"` : null;
}

/**
 * An `importAsync` job (202) polled until it succeeds or fails; after `JOB_POLLS` polls without an
 * end it is a failure (504 "The import did not finish").
 */
async function jobOutcome(client: HttpClient, job: unknown): Promise<Written> {
  const id = isPlainObject(job) && typeof job["id"] === "string" ? job["id"] : null;
  if (id === null) return { etag: null };
  for (let poll = 0; poll < JOB_POLLS; poll++) {
    await new Promise((resolve) => setTimeout(resolve, JOB_POLL_MS));
    const res = await client.request("GET", `/jobs/${encodeURIComponent(id)}`);
    if (!res.ok) return { refused: await problemOf(res) };
    const body: unknown = await res.json();
    const status = isPlainObject(body) ? body["status"] : null;
    if (status === "succeeded" && isPlainObject(body)) return { etag: etagOf(body["result"]) };
    if (status === "failed" && isPlainObject(body)) {
      const problem = isPlainObject(body["problem"]) ? body["problem"] : {};
      const { type, title, status: code } = problem;
      return {
        refused: {
          type: typeof type === "string" ? type : "about:blank",
          title: typeof title === "string" ? title : "Import failed",
          status: typeof code === "number" ? code : 422,
        },
      };
    }
  }
  return { refused: { type: "about:blank", title: "The import did not finish", status: 504 } };
}

/**
 * `POST …/import` of `tree` as an export file (spec 06-persistence-sync §3, §8) with `If-Match:
 * etag`: the new ETag (the header, else the body's `rev`), "stale" (412), or the Problem of any
 * other refusal.
 */
export async function importTree(
  client: HttpClient,
  tree: Persisted["tree"],
  etag: string,
): Promise<Written | "stale"> {
  const res = await client.request("POST", `${client.wsPath}/import`, {
    body: exportFile(tree, new Date()),
    headers: { "If-Match": etag },
  });
  if (res.status === 412) return "stale";
  if (!res.ok) return { refused: await problemOf(res) };
  const body: unknown = await res.json().catch(() => null);
  if (res.status === 202) return jobOutcome(client, body);
  return { etag: res.headers.get("ETag") ?? etagOf(body) };
}

/**
 * The tool calls behind the next save (core/browser/services.ts `takeSaveMeta`): `meta` when
 * exactly one; `restore` when the save did not land.
 */
export type TakeMeta = () => { readonly meta?: WriteMeta; readonly restore: () => void };

/** The transport of `client`. */
export function createDocumentTransport(
  client: HttpClient,
  takeMeta?: TakeMeta,
): DocumentTransport {
  const path = `${client.wsPath}/document`;
  return {
    ...backendLink(client),
    async getDocument(etag) {
      const headers: Record<string, string> = etag ? { "If-None-Match": etag } : {};
      const res = await client.request("GET", path, { headers });
      if (res.status === 304) return "same";
      if (res.status === 404) return "missing";
      if (!res.ok) throw new ProblemError(await problemOf(res));
      return { body: (await res.json()) as unknown, etag: res.headers.get("ETag") };
    },
    async putDocument(doc, etag) {
      const headers: Record<string, string> = etag
        ? { "If-Match": etag }
        : { "If-None-Match": "*" };
      const ui: { -readonly [K in keyof Persisted["ui"]]: Persisted["ui"][K] } = { ...doc.ui };
      delete ui.toolApprovals;
      const wireDoc: Persisted = { tree: doc.tree, ui };
      const taken = etag ? takeMeta?.() : undefined;
      const body = taken?.meta ? { ...wireDoc, meta: taken.meta } : wireDoc;
      const res = await client.request("PUT", path, { body, headers }).catch((error: unknown) => {
        taken?.restore();
        throw error;
      });
      if (!res.ok) taken?.restore();
      if (res.status === 412) return "stale";
      if (!res.ok) return { refused: await problemOf(res) };
      const answer: unknown = await res.json().catch(() => ({}));
      return { etag: res.headers.get("ETag") ?? etagOf(answer) };
    },
    importDocument: (tree, etag) => importTree(client, tree, etag),
  };
}
