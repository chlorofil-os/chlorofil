/**
 * A first visit that starts with the backend unreachable (decision 321): nothing is cached, so the
 * configured workspace opens empty, and its cards show once the backend answers (spec
 * 06-persistence-sync §8), with what was edited meanwhile kept, also an edit still in the save loop's
 * window when they arrive (§1.1): the server's cards are never replaced by the empty workspace.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type CardNode, ROOT_ID } from "@/core/model";
import { createBoot, NO_HISTORY } from "@/shell-common/boot";
import { build, memoryStorage, registerTestTypes } from "../core/fixtures";

registerTestTypes();

let workspaceId = "";
let up = false;
/** Answers the `GET …/document` waiting, if one is. */
let release: (() => void) | undefined;
/** The trees put to the server. */
let puts: CardNode[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  up = false;
  release = undefined;
  puts = [];
  workspaceId = crypto.randomUUID();
  const target = { addEventListener: () => undefined, removeEventListener: () => undefined };
  vi.stubGlobal("document", { ...target, visibilityState: "visible" });
  vi.stubGlobal("window", target);
  vi.stubGlobal("localStorage", memoryStorage());
  const { tree, ui } = build(["card", ROOT_ID]);
  const caps = {
    levels: ["L0", "L1"],
    auth: [{ type: "none" }],
    conflictPolicy: "client",
    limits: {},
  };
  vi.stubGlobal(
    "fetch",
    vi.fn((input: string, init?: RequestInit) => {
      const { pathname } = new URL(input);
      if (!up) return Promise.reject(new TypeError("Failed to fetch"));
      if (pathname === "/capabilities") return Promise.resolve(Response.json(caps));
      if (!pathname.endsWith("/document")) {
        const items = [{ id: workspaceId, title: "Cards" }];
        return Promise.resolve(Response.json({ items, next: null }));
      }
      if (init?.method === "PUT") {
        puts.push((JSON.parse(init.body as string) as { tree: CardNode }).tree);
        return Promise.resolve(Response.json({ rev: "2" }, { headers: { ETag: '"2"' } }));
      }
      return new Promise<Response>((resolve) => {
        release = () => {
          resolve(Response.json({ tree, ui }, { headers: { ETag: '"1"' } }));
        };
      });
    }),
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Boots with the backend away, brings it back and waits for the document to be asked for. */
async function bootOffline() {
  const boot = await createBoot(
    { backend: { baseUrl: "https://b.test", workspaceId } },
    NO_HISTORY,
  )();
  await vi.advanceTimersByTimeAsync(5000);
  up = true;
  for (let i = 0; i < 100 && !release; i++) await vi.advanceTimersByTimeAsync(100);
  const ids = () => boot.store.getState().tree.children.map((c) => c.id);
  expect(ids()).toEqual([]);
  return { boot, ids };
}

const NEW_ID = "6b0a2c4e-2f0c-4c39-8d0e-0d8f5a3b1c11";

describe("a first visit that starts offline", () => {
  it("shows the workspace's cards once the backend answers", async () => {
    const { boot, ids } = await bootOffline();
    release?.();
    await vi.advanceTimersByTimeAsync(0);
    expect(ids()).toEqual(["card"]);
    boot.dispose();
  });

  it("shows them beside a card created just before they arrive, and puts both", async () => {
    const { boot, ids } = await bootOffline();
    const args = { parentId: ROOT_ID, type: "note", id: NEW_ID };
    const made = await boot.registry.callTool("workspace.card.create", args, "ui");
    expect(made.isError).toBeFalsy();
    release?.();
    await vi.advanceTimersByTimeAsync(5000);
    expect([...ids()].sort()).toEqual([NEW_ID, "card"].sort());
    const last = puts[puts.length - 1]?.children.map((c) => c.id) ?? [];
    expect(last.sort()).toEqual([NEW_ID, "card"].sort());
    boot.dispose();
  });
});
