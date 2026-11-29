/**
 * References (spec 01-model §7, 04-facts-query §4, decision 151): `refsIn`, `resolveRef` through a
 * move, a trash, a restore and a purge, `noAccess` with roles, `selectBacklinks` over data and
 * facts, copy re-pointing, and `ctx.resolve` / `ctx.read` through a reference outside the read
 * scope (decision 153).
 */
import { describe, expect, it } from "vitest";
import { createAuditLog } from "@/core/audit";
import { createCommandRegistry } from "@/core/commands";
import { contextBuilderFor } from "@/core/context";
import { isPlainObject } from "@/core/jsonSchema";
import { ROOT_ID, type WorkspaceState } from "@/core/model";
import { isRefusal } from "@/core/refusal";
import { isCardRef, refsIn, resolveRef, selectBacklinks, selectRefs } from "@/core/refs";
import { type CardTypeDef, registerCardType } from "@/core/registry";
import { selectNode } from "@/core/selectors";
import { createStore } from "@/core/store";
import { registerWorkspaceTools } from "@/core/tools/workspace";
import { reducer } from "@/core/workspace";
import { apply, build, card, registerTestTypes, STAMP } from "./fixtures";

registerTestTypes();

type Holder = Readonly<Record<string, unknown>>;

const VIEW = { mount: () => ({ update: () => undefined, unmount: () => undefined }) };

/** Data holds references anywhere; its facts repeat `fact` when set. */
const holderType: CardTypeDef<Holder> = {
  type: "holder",
  label: "Holder",
  icon: { name: "link" },
  defaultData: () => ({}),
  isValid: isPlainObject,
  acceptsChildren: "any",
  summarize: (data) =>
    data["fact"] === undefined ? {} : { facts: { pick: data["fact"] as never } },
  views: { thumbnail: VIEW, full: VIEW },
};

/** A reader whose scope is its own subtree. */
const readerType: CardTypeDef<Holder> = { ...holderType, type: "reader", label: "Reader" };

registerCardType(holderType);
registerCardType(readerType);

/**
 * root ─ a ─ b (target)
 *      ├ c (container)
 *      ├ h (holder: { list: [{ ref: b }, { nested: { ref: b } }] })
 *      ├ f (holder: facts { pick: { ref: b } })
 *      └ bin (trash)
 */
function workspace(): WorkspaceState {
  return apply(
    build(["a", ROOT_ID], ["b", "a"], ["c", ROOT_ID], ["bin", ROOT_ID, "trash"]),
    {
      type: "addChild",
      id: "h",
      parentId: ROOT_ID,
      cardType: "holder",
      data: { list: [{ ref: "b" }, { nested: { ref: "b" } }, { ref: "c" }] },
      stamp: STAMP,
    },
    {
      type: "addChild",
      id: "f",
      parentId: ROOT_ID,
      cardType: "holder",
      data: { fact: { ref: "b" } },
      stamp: STAMP,
    },
  );
}

describe("refsIn and isCardRef", () => {
  it("finds references in document order, once each, only exact { ref } objects", () => {
    expect(isCardRef({ ref: "x" })).toBe(true);
    expect(isCardRef({ ref: "x", label: "y" })).toBe(false);
    expect(refsIn({ a: [{ ref: "x" }, { ref: "y" }], b: { ref: "x" }, c: { ref: 1 } })).toEqual([
      "x",
      "y",
    ]);
    expect(refsIn("text")).toEqual([]);
    expect(selectRefs(card(workspace(), "h"))).toEqual(["b", "c"]);
  });
});

describe("resolveRef", () => {
  it("follows a move, reads inBin in the trash, ok after restore, missing after purge", () => {
    let state = workspace();
    const ok = resolveRef(state, { ref: "b" });
    expect(ok.state).toBe("ok");
    if (ok.state === "ok") expect(ok.card.meta.id).toBe("b");
    state = apply(state, { type: "move", id: "b", newParentId: "c", index: 0, stamp: STAMP });
    const moved = resolveRef(state, { ref: "b" });
    expect(moved.state === "ok" && moved.card.location.endsWith(card(state, "c").title)).toBe(true);
    state = apply(state, { type: "trash", id: "c", stamp: STAMP });
    expect(resolveRef(state, { ref: "b" })).toEqual({ state: "inBin", cardId: "b", bin: "bin" });
    state = apply(state, { type: "restore", id: "c", stamp: STAMP });
    expect(resolveRef(state, { ref: "b" }).state).toBe("ok");
    state = apply(state, { type: "applyRecords", upserts: [], deletes: ["c"] });
    expect(resolveRef(state, { ref: "b" })).toEqual({ state: "missing", cardId: "b" });
  });

  it("keeps its object while the target reads the same", () => {
    const state = workspace();
    const first = resolveRef(state, { ref: "b" });
    const other = apply(state, { type: "rename", id: "c", title: "Elsewhere", stamp: STAMP });
    expect(resolveRef(other, { ref: "b" })).toBe(first);
  });

  it("is noAccess with roles for a card without a grant or absent from the store", () => {
    const base = workspace();
    const state: WorkspaceState = {
      ...base,
      sync: {
        state: "saved",
        pending: 0,
        conflicts: [],
        access: { roles: { a: "viewer", c: null } },
      },
    };
    expect(resolveRef(state, { ref: "b" }).state).toBe("ok");
    expect(resolveRef(state, { ref: "c" })).toEqual({ state: "noAccess", cardId: "c" });
    expect(resolveRef(state, { ref: "gone" })).toEqual({ state: "noAccess", cardId: "gone" });
  });
});

describe("selectBacklinks", () => {
  it("lists the holders through data and facts, in tree order", () => {
    const state = workspace();
    expect(selectBacklinks(state.tree, "b")).toEqual(["h", "f"]);
    expect(selectBacklinks(state.tree, "c")).toEqual(["h"]);
    expect(selectBacklinks(state.tree, "a")).toEqual([]);
  });
});

describe("copy (spec 01-model §7)", () => {
  it("re-points references into the copied subtree and keeps the others", () => {
    const state = apply(
      workspace(),
      {
        type: "addChild",
        id: "inner",
        parentId: "h",
        cardType: "holder",
        data: { up: { ref: "h" }, out: { ref: "b" } },
        stamp: STAMP,
      },
      {
        type: "copy",
        id: "h",
        newParentId: ROOT_ID,
        index: 0,
        ids: { h: "h2", inner: "inner2" },
        stamp: STAMP,
      },
    );
    expect(selectNode(state.tree, "inner2")?.data).toEqual({
      up: { ref: "h2" },
      out: { ref: "b" },
    });
  });
});

/** A store over `workspace()` with the workspace tools, for `ctx` reads. */
function setup(state: WorkspaceState) {
  const store = createStore(reducer, state);
  const audit = createAuditLog();
  const registry = createCommandRegistry(store, { audit });
  registerWorkspaceTools(registry, {
    audit,
    copyLink: () => Promise.resolve({ url: "", copied: false }),
    history: {
      back: () => undefined,
      forward: () => undefined,
      canGoBack: () => false,
      canGoForward: () => false,
    },
  });
  return {
    store,
    host: {
      store,
      registry,
      mountLayout: () => ({ unmount: () => undefined }),
      mountChildIcons: () => ({ unmount: () => undefined }),
    },
  };
}

describe("ctx.resolve and ctx.read through a reference (decision 153)", () => {
  const withReader = (roles?: Readonly<Record<string, "viewer" | null>>): WorkspaceState => {
    const state = apply(workspace(), {
      type: "addChild",
      id: "r",
      parentId: ROOT_ID,
      cardType: "reader",
      data: { target: { ref: "b" } },
      stamp: STAMP,
    });
    return roles
      ? { ...state, sync: { state: "saved", pending: 0, conflicts: [], access: { roles } } }
      : state;
  };

  it("reads a referenced card outside the scope; an unreferenced one stays outsideScope", () => {
    const { store, host } = setup(withReader());
    const ctx = contextBuilderFor(host, "r", "full").build(store.getState());
    if (!ctx) throw new Error("no ctx");
    const read = ctx.read("b");
    expect(isRefusal(read) ? read.code : read.meta.id).toBe("b");
    const other = ctx.read("c");
    expect(isRefusal(other) && other.code).toBe("outsideScope");
    expect(ctx.resolve({ ref: "b" }).state).toBe("ok");
  });

  it("with roles, needs a grant on the target", () => {
    const granted = setup(withReader({ [ROOT_ID]: null, r: "viewer", b: "viewer" }));
    const yes = contextBuilderFor(granted.host, "r", "full").build(granted.store.getState());
    if (!yes) throw new Error("no ctx");
    expect(isRefusal(yes.read("b"))).toBe(false);
    const denied = setup(withReader({ [ROOT_ID]: null, r: "viewer" }));
    const no = contextBuilderFor(denied.host, "r", "full").build(denied.store.getState());
    if (!no) throw new Error("no ctx");
    const refused = no.read("b");
    expect(isRefusal(refused) && refused.code).toBe("outsideScope");
    expect(no.resolve({ ref: "b" }).state).toBe("noAccess");
  });
});
