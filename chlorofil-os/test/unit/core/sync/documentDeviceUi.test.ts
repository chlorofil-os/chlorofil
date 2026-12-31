/**
 * Document mode keeps `ui` on the device (decision 327, spec 06-persistence-sync §1.1): a `PUT`
 * carries the tree alone, a save of `ui` alone is only cached, the device's cached `ui` applies on
 * load and on every adopted server document, and the server's `ui` seeds only a device without one.
 */
import { describe, expect, it } from "vitest";
import { ROOT_ID } from "@/core/model";
import { createMemoryCacheStore } from "@/core/sync/cache";
import { createDocumentMode, type DocumentTransport } from "@/core/sync/document";
import type { Persisted } from "@/core/sync/persisted";
import { apply, build, registerTestTypes } from "../fixtures";

registerTestTypes();

const BASE = build(["a", ROOT_ID], ["b", ROOT_ID]);
const DOC: Persisted = { tree: BASE.tree, ui: BASE.ui };

/** `DOC` with card `id` titled `title`. */
function renamed(doc: Persisted, id: string, title: string): Persisted {
  return {
    ...doc,
    tree: {
      ...doc.tree,
      children: doc.tree.children.map((c) => (c.id === id ? { ...c, title } : c)),
    },
  };
}

/** `doc` with its `ui` after `actions`. */
function withUi(doc: Persisted, ...actions: Parameters<typeof apply>[1][]): Persisted {
  return { tree: doc.tree, ui: apply({ ...BASE, tree: doc.tree, ui: doc.ui }, ...actions).ui };
}

/** A transport serving `initial` (replaced by `serve`); every PUT's tree is kept in `puts`. */
function transport(initial: unknown) {
  let body = initial;
  let rev = 1;
  const puts: Persisted["tree"][] = [];
  const t: DocumentTransport = {
    ready: () => true,
    connect: () => Promise.resolve(),
    publishSchemas: () => undefined,
    loginUrl: () => undefined,
    imports: () => false,
    getDocument: (etag) =>
      Promise.resolve(etag === `"e${rev}"` ? "same" : { body, etag: `"e${rev}"` }),
    putDocument: (tree) => {
      puts.push(tree);
      rev++;
      body = { tree };
      return Promise.resolve({ etag: `"e${rev}"` });
    },
    importDocument: () => Promise.resolve({ etag: '"e9"' }),
  };
  return {
    t,
    puts,
    serve: (next: unknown) => {
      body = next;
      rev++;
    },
  };
}

/** Lets the mode's promises and the cache mirror's writes settle. */
async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setTimeout(resolve, 5));
}

describe("document mode keeps ui on the device (decision 327)", () => {
  it("a save of ui alone makes no PUT and is cached; a tree edit puts the tree without ui", async () => {
    const store = createMemoryCacheStore();
    const { t, puts } = transport(DOC);
    const mode = createDocumentMode(t, store);
    const loaded = await mode.load();
    expect(loaded).not.toBeNull();
    const browsed = withUi(loaded ?? DOC, { type: "focus", id: "a" }, { type: "pin", id: "b" });
    mode.save(browsed);
    await settle();
    expect(puts).toHaveLength(0);
    const cachedUi = (await store.read()).get("ui") as Persisted["ui"];
    expect(cachedUi.focusId).toBe("a");
    expect(cachedUi.pinned).toEqual(["b"]);

    mode.save(renamed(browsed, "a", "Alpha 2"));
    await settle();
    expect(puts).toHaveLength(1);
    expect(puts[0]?.children[0]?.title).toBe("Alpha 2");
  });

  it("on load the device's cached ui applies, not the server's; the server's tree does", async () => {
    const store = createMemoryCacheStore();
    const first = transport(DOC);
    const one = createDocumentMode(first.t, store);
    const loaded = await one.load();
    one.save(withUi(loaded ?? DOC, { type: "focus", id: "a" }, { type: "pin", id: "a" }));
    await settle();

    const other = withUi(renamed(DOC, "b", "Bravo elsewhere"), { type: "focus", id: "b" });
    const second = transport(DOC);
    second.serve({ ...other, ui: { ...other.ui, pinned: ["b"], theme: "light" } });
    const mode = createDocumentMode(second.t, store);
    const reloaded = await mode.load();
    expect(reloaded?.tree.children[1]?.title).toBe("Bravo elsewhere");
    expect(reloaded?.ui.focusId).toBe("a");
    expect(reloaded?.ui.pinned).toEqual(["a"]);
    expect(reloaded?.ui.theme).toBe(BASE.ui.theme);
    await settle();
    expect(second.puts).toHaveLength(0);
  });

  it("a device without ui takes the server's, pruned of missing cards", async () => {
    const served = withUi(DOC, { type: "focus", id: "b" }, { type: "pin", id: "a" });
    const tree = { ...DOC.tree, children: DOC.tree.children.filter((c) => c.id !== "a") };
    const { t } = transport({ tree, ui: served.ui });
    const loaded = await createDocumentMode(t, createMemoryCacheStore()).load();
    expect(loaded?.ui.focusId).toBe("b");
    expect(loaded?.ui.pinned).toEqual([]);
  });

  it("a document without ui loads with the initial ui", async () => {
    const { t } = transport({ tree: DOC.tree });
    const loaded = await createDocumentMode(t, createMemoryCacheStore()).load();
    expect(loaded?.tree.children.map((c) => c.id)).toEqual(["a", "b"]);
    expect(loaded?.ui.focusId).toBe(ROOT_ID);
  });

  it("a newer server document is delivered with the device's ui", async () => {
    const { t, serve, puts } = transport(DOC);
    const mode = createDocumentMode(t, createMemoryCacheStore());
    const loaded = await mode.load();
    const delivered: Persisted[] = [];
    mode.channel.listeners.add((s) => delivered.push(s));
    mode.save(withUi(loaded ?? DOC, { type: "focus", id: "a" }));
    await settle();

    const theirs = withUi(renamed(DOC, "a", "Alpha theirs"), { type: "focus", id: "b" });
    serve({ ...theirs, ui: { ...theirs.ui, theme: "light" } });
    await mode.refresh();
    await settle();
    const last = delivered.at(-1);
    expect(last?.tree.children[0]?.title).toBe("Alpha theirs");
    expect(last?.ui.focusId).toBe("a");
    expect(last?.ui.theme).toBe(BASE.ui.theme);
    expect(puts).toHaveLength(0);
  });
});
