/**
 * Attachments (spec 06-persistence-sync §10, decision 164): a type made from a file (`fromFile`)
 * is created only while a blob store is advertised and with data; the blobs cards hold
 * (`blobs`); a purge (a permanent delete with a trash, emptying it, the expiry purge, also run
 * per workspace in the background) removes the
 * blobs no card holds any more, a copy keeps one alive, an undoable delete keeps them; byte sizes
 * in words; `suggestTitle` sees the new card's data; `ctx.blobs` and its unmount refusal. Orphans
 * (decision 200): no card and no undo entry holds them; removed when entries leave the history
 * (cap, coalescing, clear) and by a purge, which also takes the blobs its cards' entries recorded.
 */
import { describe, expect, it } from "vitest";
import { type AuditEntry, MAX_AUDIT_ENTRIES } from "@/core/audit";
import {
  blobRefs,
  type BlobInfo,
  type BlobStore,
  collectHistoryOrphans,
  fileTooLarge,
  formatBytes,
  historyBlobRefs,
  isBlobInfo,
  orphanBlobIds,
} from "@/core/blobs";
import { contextBuilderFor } from "@/core/context";
import { isPlainObject } from "@/core/jsonSchema";
import { ROOT_ID } from "@/core/model";
import { isRefusal } from "@/core/refusal";
import { type CardTypeDef, registerCardType } from "@/core/registry";
import type { BlobAccess } from "@/core/view";
import { apply, build, card, harness, registerTestTypes, STAMP, stampAt } from "./fixtures";

registerTestTypes();

interface Doc {
  readonly blob: BlobInfo | null;
  readonly name: string;
}

const VIEW = { mount: () => ({ update: () => undefined, unmount: () => undefined }) };

const docType: CardTypeDef<Doc> = {
  type: "doc",
  label: "Doc",
  icon: { name: "file" },
  defaultData: () => ({ blob: null, name: "" }),
  isValid: (data): data is Doc =>
    isPlainObject(data) &&
    typeof data["name"] === "string" &&
    (data["blob"] === null || isBlobInfo(data["blob"])),
  acceptsChildren: false,
  blobs: (data) => (data.blob ? [data.blob] : []),
  fromFile: (blob, name) => ({ blob, name }),
  suggestTitle: ({ data }) =>
    isPlainObject(data) && typeof data["name"] === "string" && data["name"] ? data["name"] : "Doc",
  summarize: (data) => ({ text: data.name }),
  views: { thumbnail: VIEW, full: VIEW },
};
registerCardType(docType);

const blob = (id: string) => ({ id, mime: "text/plain", size: 3 });

/** A blob store recording what it was asked to remove; `available` as given. */
function store(available = true) {
  const removed: string[] = [];
  const api: BlobStore = {
    available: () => available,
    maxBytes: () => 1024,
    remove: (id) => {
      removed.push(id);
      return Promise.resolve();
    },
  };
  return { api, removed };
}

const code = (result: { readonly structuredContent?: unknown }) => {
  const content = result.structuredContent;
  return isPlainObject(content) ? content["code"] : undefined;
};

const createdId = (result: { readonly structuredContent?: unknown }): string => {
  const content = result.structuredContent;
  if (!isPlainObject(content) || typeof content["id"] !== "string") throw new Error("not created");
  return content["id"];
};

describe("BlobInfo and sizes", () => {
  it("checks a BlobInfo", () => {
    expect(isBlobInfo(blob("b1"))).toBe(true);
    expect(isBlobInfo({ id: "", mime: "x/y", size: 1 })).toBe(false);
    expect(isBlobInfo({ id: "b", mime: "x/y", size: 1.5 })).toBe(false);
  });

  it("words byte sizes and the limit refusal", () => {
    expect(formatBytes(1)).toBe("1 byte");
    expect(formatBytes(512)).toBe("512 bytes");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(5 * 1024 * 1024)).toBe("5 MB");
    const refusal = fileTooLarge(5 * 1024 * 1024);
    expect(refusal.code).toBe("fileTooLarge");
    expect(refusal.reason).toBe("Files may be at most 5 MB");
    expect(refusal.params).toEqual({ max: 5 * 1024 * 1024, limit: "5 MB" });
  });
});

describe("creating a type made from a file", () => {
  it("is refused blobsUnavailable without a blob store or while it is not advertised", () => {
    const args = { parentId: ROOT_ID, type: "doc", data: { blob: blob("b1"), name: "a.txt" } };
    expect(code(harness(build()).registry.callToolSync("workspace.card.create", args, "ui"))).toBe(
      "blobsUnavailable",
    );
    const off = store(false);
    const { registry } = harness(build(), () => off.api);
    expect(code(registry.callToolSync("workspace.card.create", args, "ui"))).toBe(
      "blobsUnavailable",
    );
  });

  it("needs data, and is named after the file", () => {
    const { api } = store();
    const { registry, store: ws } = harness(build(), () => api);
    const bare = registry.callToolSync(
      "workspace.card.create",
      { parentId: ROOT_ID, type: "doc" },
      "ui",
    );
    expect(code(bare)).toBe("invalidData");
    const made = registry.callToolSync(
      "workspace.card.create",
      { parentId: ROOT_ID, type: "doc", data: { blob: blob("b1"), name: "report.pdf" } },
      "ui",
    );
    expect(made.isError).toBeUndefined();
    const node = card(ws.getState(), createdId(made));
    expect(node.title).toBe("report.pdf");
    expect(node.autoTitle).toBe(true);
    expect([...blobRefs(ws.getState().tree)]).toEqual(["b1"]);
  });
});

describe("purges remove unreferenced blobs", () => {
  /** A workspace with a trash and doc `d1` holding `b1`, on a recording blob store. */
  function withDoc(trash: boolean) {
    const blobs = store();
    const h = harness(
      build(...(trash ? [["bin", ROOT_ID, "trash"] as const] : [])),
      () => blobs.api,
    );
    const made = h.registry.callToolSync(
      "workspace.card.create",
      { parentId: ROOT_ID, type: "doc", data: { blob: blob("b1"), name: "a.txt" } },
      "ui",
    );
    return { ...h, removed: blobs.removed, id: createdId(made) };
  }

  it("deleting a trashed doc for good removes its blob", () => {
    const { registry, removed, id } = withDoc(true);
    registry.callToolSync("workspace.card.trash", { cardId: id }, "ui");
    expect(removed).toEqual([]);
    const gone = registry.callToolSync("workspace.card.delete", { cardId: id }, "ui");
    expect(gone.isError).toBeUndefined();
    expect(removed).toEqual(["b1"]);
  });

  it("a copy keeps the shared blob alive", () => {
    const { registry, removed, id } = withDoc(true);
    const copy = registry.callToolSync("workspace.card.copy", { cardId: id }, "ui");
    expect(copy.isError).toBeUndefined();
    registry.callToolSync("workspace.card.trash", { cardId: id }, "ui");
    registry.callToolSync("workspace.trash.empty", {}, "ui");
    expect(removed).toEqual([]);
  });

  it("emptying the trash removes the blob of the last holder", () => {
    const { registry, removed, id } = withDoc(true);
    registry.callToolSync("workspace.card.trash", { cardId: id }, "ui");
    registry.callToolSync("workspace.trash.empty", {}, "ui");
    expect(removed).toEqual(["b1"]);
  });

  it("the expiry purge removes the blob of an expired trash item", () => {
    const state = apply(
      build(["bin", ROOT_ID, "trash"]),
      {
        type: "addChild",
        id: "d1",
        parentId: ROOT_ID,
        cardType: "doc",
        data: { blob: blob("b1"), name: "a.txt" },
        stamp: STAMP,
      },
      { type: "trash", id: "d1", stamp: stampAt("2026-01-01T00:00:00.000Z") },
    );
    const blobs = store();
    const { registry } = harness(state, () => blobs.api);
    const purged = registry.callToolSync("workspace.trash.purge", {}, "ui");
    const content = purged.structuredContent;
    expect(isPlainObject(content) && content["deleted"]).toBe(1);
    expect(blobs.removed).toEqual(["b1"]);
  });

  it("an undoable delete (no trash) keeps the blob", () => {
    const { registry, removed, id } = withDoc(false);
    const gone = registry.callToolSync("workspace.card.delete", { cardId: id }, "ui");
    expect(gone.isError).toBeUndefined();
    expect(removed).toEqual([]);
  });
});

describe("orphans (decision 200)", () => {
  /** A doc snapshot `id` holding `blobId`, as an undo entry records it. */
  const snapshot = (id: string, blobId: string) => ({
    id,
    parentId: ROOT_ID,
    index: 0,
    title: "Doc",
    autoTitle: false,
    type: "doc",
    data: { blob: blob(blobId), name: "a.txt" },
    capabilities: {},
    createdAt: STAMP.at,
    createdBy: STAMP.by,
    updatedAt: STAMP.at,
    updatedBy: STAMP.by,
  });

  const entry = (id: string, before: string[][], after: string[][]): AuditEntry => ({
    id,
    at: STAMP.at,
    caller: "ui",
    tool: "workspace.card.setData",
    args: {},
    before: before.map(([card = "", b = ""]) => snapshot(card, b)),
    after: after.map(([card = "", b = ""]) => snapshot(card, b)),
  });

  it("are the candidates no card and no undo entry holds, skipping snapshots of gone cards", () => {
    const tree = apply(build(), {
      type: "addChild",
      id: "d1",
      parentId: ROOT_ID,
      cardType: "doc",
      data: { blob: blob("b1"), name: "a.txt" },
      stamp: STAMP,
    }).tree;
    const entries = [entry("e1", [["d2", "b2"]], [["d2", "b4"]])];
    expect([...historyBlobRefs(entries)]).toEqual(["b2", "b4"]);
    expect(orphanBlobIds(["b1", "b2", "b3", "b3"], tree, entries)).toEqual(["b3"]);
    expect(orphanBlobIds(["b1", "b2", "b3"], tree, entries, new Set(["d2"]))).toEqual(["b2", "b3"]);
    expect(orphanBlobIds([], tree, entries)).toEqual([]);
  });

  /** A harness with a recording blob store whose undo history's orphans are collected. */
  function collected(trash: boolean) {
    const blobs = store();
    const h = harness(
      build(["n", ROOT_ID, "note"], ...(trash ? [["bin", ROOT_ID, "trash"] as const] : [])),
      () => blobs.api,
    );
    const off = collectHistoryOrphans(
      h.audit,
      () => h.store.getState().tree,
      () => blobs.api,
    );
    const made = h.registry.callToolSync(
      "workspace.card.create",
      { parentId: ROOT_ID, type: "doc", data: { blob: blob("b1"), name: "a.txt" } },
      "ui",
    );
    const id = createdId(made);
    const setBlob = (blobId: string) =>
      h.registry.callToolSync(
        "workspace.card.setData",
        { cardId: id, data: { blob: blob(blobId), name: "a.txt" } },
        "ui",
      );
    return { ...h, removed: blobs.removed, id, setBlob, off };
  }

  it("a Replace keeps the old blob while its undo entry is in the history", () => {
    const { registry, removed, setBlob, off } = collected(false);
    expect(setBlob("b2").isError).toBeUndefined();
    for (let i = 0; i < MAX_AUDIT_ENTRIES - 2; i += 1) {
      registry.callToolSync("workspace.card.rename", { cardId: "n", title: `N${i}` }, "ui");
    }
    expect(removed).toEqual([]);
    registry.callToolSync("workspace.card.rename", { cardId: "n", title: "last" }, "ui");
    expect(removed).toEqual([]);
    registry.callToolSync("workspace.card.rename", { cardId: "n", title: "after" }, "ui");
    expect(removed).toEqual(["b1"]);
    off();
  });

  it("a coalesced setData orphans the blob between its first and last value at once", () => {
    const { removed, setBlob, store: ws, id } = collected(false);
    setBlob("b2");
    setBlob("b3");
    expect(removed).toEqual(["b2"]);
    expect([...blobRefs(ws.getState().tree)]).toEqual(["b3"]);
    expect(card(ws.getState(), id).data).toEqual({ blob: blob("b3"), name: "a.txt" });
  });

  it("an undo keeps both blobs; clearing the history removes those only it held", () => {
    const { registry, removed, setBlob, audit, store: ws } = collected(false);
    setBlob("b2");
    expect(registry.callToolSync("workspace.undo", {}, "ui").isError).toBeUndefined();
    expect([...blobRefs(ws.getState().tree)]).toEqual(["b1"]);
    expect(removed).toEqual([]);
    audit.clear();
    expect(removed).toEqual(["b2"]);
  });

  it("an undoable delete keeps the blob until the history is cleared", () => {
    const { registry, removed, id, audit } = collected(false);
    registry.callToolSync("workspace.card.delete", { cardId: id }, "ui");
    expect(removed).toEqual([]);
    audit.clear();
    expect(removed).toEqual(["b1"]);
  });

  it("a purge removes the card's blob and the one its Replace swapped out", () => {
    const { registry, removed, id, setBlob } = collected(true);
    setBlob("b2");
    registry.callToolSync("workspace.card.trash", { cardId: id }, "ui");
    registry.callToolSync("workspace.card.delete", { cardId: id }, "ui");
    expect(removed).toEqual(["b2", "b1"]);
  });

  it("a purge keeps a blob another card's undo entry holds", () => {
    const { registry, removed, id, store: ws } = collected(true);
    const copied = registry.callToolSync("workspace.card.copy", { cardId: id }, "ui");
    const copy = createdId(copied);
    registry.callToolSync(
      "workspace.card.setData",
      { cardId: copy, data: { blob: blob("b2"), name: "b.txt" } },
      "ui",
    );
    registry.callToolSync("workspace.card.trash", { cardId: id }, "ui");
    registry.callToolSync("workspace.trash.empty", {}, "ui");
    expect(removed).toEqual([]);
    expect([...blobRefs(ws.getState().tree)]).toEqual(["b2"]);
  });
});

describe("ctx.blobs", () => {
  it("is on the full context with a host blob store and refuses after unmount", async () => {
    const { store: ws, registry } = harness(build(["n", ROOT_ID, "note"]));
    const access: BlobAccess = {
      available: () => true,
      maxBytes: () => 10,
      upload: () => Promise.resolve(blob("up")),
      read: () => Promise.resolve(new Blob(["abc"])),
    };
    const host = {
      store: ws,
      registry,
      blobs: access,
      mountLayout: () => ({ unmount: () => undefined }),
      mountChildIcons: () => ({ unmount: () => undefined }),
    };
    const builder = contextBuilderFor(host, "n", "full");
    const ctx = builder.build(ws.getState());
    if (!ctx?.blobs) throw new Error("no ctx.blobs");
    expect(await ctx.blobs.upload(new Blob(["x"]))).toEqual(blob("up"));
    const thumb = contextBuilderFor(host, "n", "thumbnail").build(ws.getState());
    expect(thumb && "blobs" in thumb).toBe(false);
    builder.close();
    const late = await ctx.blobs.read("up");
    expect(isRefusal(late) && late.code).toBe("unmounted");
  });
});
