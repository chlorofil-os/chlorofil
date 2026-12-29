import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

/** The contract fake against contract/openapi.yaml and spec 06-persistence-sync, over HTTP. */
const FAKE = fileURLToPath(new URL("../../../../contract/fake/server.mjs", import.meta.url));
const WS = "11111111-1111-4111-8111-111111111111";
const CARD = "22222222-2222-4222-8222-222222222222";
const OTHER = "33333333-3333-4333-8333-333333333333";
const MERGE_PATCH = "application/merge-patch+json";

interface Answer {
  status: number;
  etag: string;
  body: Record<string, unknown>;
}

let child: ChildProcess | null = null;
let base = "";

/** Starts a fake on a free port with `flags`. */
async function start(...flags: string[]): Promise<void> {
  const fake = spawn(process.execPath, [FAKE, "--port", "0", ...flags]);
  child = fake;
  base = await new Promise<string>((resolve, reject) => {
    fake.once("exit", () => reject(new Error("the fake exited")));
    fake.stdout.on("data", (chunk: Buffer) => {
      const url = /listening (\S+)/.exec(chunk.toString())?.[1];
      if (url) resolve(url);
    });
  });
}

afterEach(() => {
  child?.kill();
  child = null;
});

const auth = (user: string) => ({ Authorization: `Bearer user:${user}` });

/** One request as `user`; `headers` override the JSON defaults. */
async function api(
  user: string,
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<Answer> {
  const res = await fetch(base + path, {
    method,
    headers: { ...auth(user), "Content-Type": "application/json", ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await res.text();
  return {
    status: res.status,
    etag: res.headers.get("ETag") ?? "",
    body: text ? (JSON.parse(text) as Record<string, unknown>) : {},
  };
}

const card = (id: string, data: unknown = {}) => ({
  id,
  parentId: "root",
  orderKey: "V",
  type: "vault",
  title: "Vault",
  autoTitle: false,
  data,
});

interface StreamEvent {
  type: string;
  subject?: string;
  data: Record<string, unknown>;
}

/** Opens the workspace stream; the result reads the events up to one about card `subject`. */
async function openStream(user = "a"): Promise<(subject: string) => Promise<StreamEvent[]>> {
  const res = await fetch(`${base}/workspaces/${WS}/sync/stream`, { headers: auth(user) });
  const reader = res.body?.getReader();
  if (!res.ok || !reader) throw new Error(`the stream answered ${res.status}`);
  const decoder = new TextDecoder();
  let text = "";
  return async (subject) => {
    for (;;) {
      const events = [...text.matchAll(/^data: (.*)\n\n/gm)].map(
        (m) => JSON.parse(m[1] ?? "") as StreamEvent,
      );
      if (events.some((e) => e.subject === subject)) return events;
      const { done, value } = await reader.read();
      if (done) throw new Error("the stream ended");
      text += decoder.decode(value, { stream: true });
    }
  };
}

const createWorkspace = (user = "a") =>
  api(user, "POST", "/workspaces", { id: WS, title: "Workspace" });

const grant = (user: string, role: string, cardId = "root") =>
  api("a", "POST", `/workspaces/${WS}/cards/${cardId}/grants`, {
    principal: { kind: "user", id: user },
    role,
  });

describe("private paths on card writes (spec 06-persistence-sync §9.4)", () => {
  it("strips them from the records create, patch and move answer an editor with", async () => {
    await start("--levels", "L0,L1,L4");
    await createWorkspace();
    await grant("b", "editor");
    const schemas = await api("a", "GET", `/workspaces/${WS}/schemas`);
    const published = await api(
      "a",
      "PUT",
      `/workspaces/${WS}/schemas`,
      { types: { vault: { privatePaths: [{ path: "/secret", level: "owner" }] } } },
      { "If-Match": schemas.etag },
    );
    expect(published.status).toBe(200);
    const path = `/workspaces/${WS}/cards`;
    const created = await api("a", "POST", path, card(CARD, { secret: "s3", n: 1 }));
    expect(created.body["data"]).toEqual({ secret: "s3", n: 1 });

    const replayed = await api("b", "POST", path, card(CARD, { secret: "s3", n: 1 }));
    expect(replayed.status).toBe(200);
    expect(replayed.body["data"]).toEqual({ n: 1 });

    const patched = await api(
      "b",
      "PATCH",
      `${path}/${CARD}`,
      { data: { n: 2 } },
      { "If-Match": created.etag, "Content-Type": MERGE_PATCH },
    );
    expect(patched.status).toBe(200);
    expect(patched.body["data"]).toEqual({ n: 2 });

    const moved = await api(
      "b",
      "POST",
      `${path}/${CARD}/move`,
      { newParentId: "root", orderKey: "W" },
      { "If-Match": patched.etag },
    );
    expect(moved.status).toBe(200);
    expect(moved.body["data"]).toEqual({ n: 2 });

    const own = await api("a", "GET", `${path}/${CARD}`);
    expect(own.body["records"]).toMatchObject([{ data: { secret: "s3", n: 2 } }]);
  });
});

describe("private paths on a create (spec 06-persistence-sync §9.4)", () => {
  const cards = `/workspaces/${WS}/cards`;
  /** A workspace of owner `a` with editor `b`, `/secret` of type `vault` owner-only. */
  const vaults = async (...flags: string[]) => {
    await start("--levels", "L0,L1,L2,L4", ...flags);
    await createWorkspace();
    await grant("b", "editor");
    const schemas = await api("a", "GET", `/workspaces/${WS}/schemas`);
    const types = { vault: { privatePaths: [{ path: "/secret", level: "owner" }] } };
    const put = await api(
      "a",
      "PUT",
      `/workspaces/${WS}/schemas`,
      { types },
      { "If-Match": schemas.etag },
    );
    expect(put.status).toBe(200);
  };
  const ownerReads = async (id: string) => {
    const read = await api("a", "GET", `${cards}/${id}`);
    return (read.body["records"] as { data: unknown }[] | undefined)?.[0]?.data;
  };

  it("ignores an editor's value there, on POST …/cards and on its replay", async () => {
    await vaults();
    const sent = card(CARD, { secret: "mine", n: 1 });
    expect((await api("b", "POST", cards, sent)).status).toBe(201);
    expect(await ownerReads(CARD)).toEqual({ n: 1 });
    const replayed = await api("b", "POST", cards, sent);
    expect([replayed.status, replayed.body["data"]]).toEqual([200, { n: 1 }]);
  });

  it("ignores an editor's value there on a push, and on the same create pushed again", async () => {
    await vaults();
    const push = (mutationId: string) =>
      api("b", "POST", `/workspaces/${WS}/sync/push`, {
        mutations: [{ mutationId, baseRev: null, record: card(CARD, { secret: "mine", n: 1 }) }],
      });
    expect((await push(CARD)).body["applied"]).toHaveLength(1);
    expect(await ownerReads(CARD)).toEqual({ n: 1 });
    expect((await push(OTHER)).body["applied"]).toHaveLength(1);
  });

  it("keeps an owner's value, also in an import that runs as a job", async () => {
    await vaults("--features", "import,importAsync");
    await api("a", "POST", cards, card(CARD, { secret: "s3" }));
    expect(await ownerReads(CARD)).toEqual({ secret: "s3" });
    const read = await api("a", "GET", `/workspaces/${WS}/document`);
    const tree = read.body["tree"] as { children: object[] };
    const added = { ...card(OTHER, { secret: "new" }), children: [] };
    const file = {
      format: "chlorofil.workspace",
      exportedAt: new Date().toISOString(),
      tree: { ...tree, children: [...tree.children, added] },
    };
    const job = await api("a", "POST", `/workspaces/${WS}/import`, file, { "If-Match": read.etag });
    expect(job.status).toBe(202);
    await expect.poll(() => ownerReads(OTHER), { timeout: 5000 }).toEqual({ secret: "new" });
  });
});

describe("the caller's root role on a workspace (spec 06-persistence-sync §5.5)", () => {
  it("is on the create's answer and on every listed workspace at L4", async () => {
    await start("--levels", "L0,L1,L4");
    const created = await createWorkspace();
    await grant("b", "viewer");
    const roles = async (user: string) => {
      const list = await api(user, "GET", "/workspaces");
      return (list.body["items"] as { role?: string }[]).map((w) => w.role);
    };
    expect(await roles("a")).toEqual(["owner"]);
    expect(await roles("b")).toEqual(["viewer"]);
    expect(await roles("admin")).toEqual(["owner"]);
    expect(created.body["role"]).toBe("owner");
  });

  it("is absent for a caller with access below the root only", async () => {
    await start("--levels", "L0,L1,L4");
    await createWorkspace();
    await api("a", "POST", `/workspaces/${WS}/cards`, card(CARD));
    await grant("b", "editor", CARD);
    const list = await api("b", "GET", "/workspaces");
    const items = list.body["items"] as object[];
    expect(items).toHaveLength(1);
    expect(items[0]).not.toHaveProperty("role");
  });
});

describe("PUT …/document over a workspace with open streams (openapi putDocument)", () => {
  it("sends workspace.reset with the new rev, reason document-replaced", async () => {
    await start("--levels", "L0,L1,L2,L3");
    await createWorkspace();
    const path = `/workspaces/${WS}/document`;
    const read = await api("a", "GET", path);
    const eventsUpTo = await openStream();
    const put = await api("a", "PUT", path, read.body, { "If-Match": read.etag });
    expect(put.status).toBe(200);
    await api("a", "POST", `/workspaces/${WS}/cards`, card(CARD));
    const resets = (await eventsUpTo(CARD)).filter((e) => e.type === "workspace.reset");
    expect(resets.map((e) => e.data)).toEqual([
      { reason: "document-replaced", rev: put.body["rev"] },
    ]);
  });
});

describe("an empty pull (openapi syncPull)", () => {
  it("answers the request's checkpoint when only unreadable cards changed", async () => {
    await start("--levels", "L0,L1,L2,L4");
    await createWorkspace();
    const cards = `/workspaces/${WS}/cards`;
    await api("a", "POST", cards, card(CARD));
    await grant("b", "viewer", CARD);
    const pull = `/workspaces/${WS}/sync/pull`;
    const first = await api("b", "GET", pull);
    const checkpoint = String(first.body["checkpoint"]);
    await api("a", "POST", cards, card(OTHER));

    const empty = await api("b", "GET", `${pull}?checkpoint=${checkpoint}`);
    expect(empty.body).toEqual({ changes: [], checkpoint, hasMore: false });

    const own = await api("a", "GET", `${pull}?checkpoint=${checkpoint}`);
    expect(own.body["changes"]).toMatchObject([{ id: OTHER }]);
    expect(own.body["checkpoint"]).not.toBe(checkpoint);
  });
});

describe("capabilities in a card patch (openapi CardPatch)", () => {
  it("takes the known booleans only", async () => {
    await start("--levels", "L0,L1");
    await createWorkspace();
    const created = await api("a", "POST", `/workspaces/${WS}/cards`, card(CARD));
    const patch = (capabilities: unknown, etag = created.etag) =>
      api(
        "a",
        "PATCH",
        `/workspaces/${WS}/cards/${CARD}`,
        { capabilities },
        { "If-Match": etag, "Content-Type": MERGE_PATCH },
      );
    for (const bad of [{ canFly: true }, { canMove: "no" }, { canMove: null }, []]) {
      const refused = await patch(bad);
      expect([bad, refused.status]).toEqual([bad, 400]);
      expect(refused.body["errors"]).toMatchObject([{ pointer: "/capabilities" }]);
    }
    const patched = await patch({ canMove: false });
    expect(patched.status).toBe(200);
    expect(patched.body["capabilities"]).toEqual({ canMove: false });
  });

  it("takes them only on a create too, the placement flags included", async () => {
    await start("--levels", "L0,L1");
    await createWorkspace();
    const create = async (capabilities: unknown) =>
      (await api("a", "POST", `/workspaces/${WS}/cards`, { ...card(CARD), capabilities })).status;
    expect(await create({ canFly: true })).toBe(400);
    expect(await create({ canCopy: "no" })).toBe(400);
    expect(await create({ canCopy: false, canMoveOut: false })).toBe(201);
  });
});

describe("deleting a workspace (spec 06-persistence-sync §5.5)", () => {
  it("drops its scheduled notifications: nobody has access and none can be cancelled", async () => {
    await start("--levels", "L0,L1,L4", "--features", "notifications");
    await createWorkspace();
    const deliverAt = new Date(Date.now() + 1000).toISOString();
    const reminder = { kind: "task.due", level: "info", text: "Due", deliverAt };
    const path = `/workspaces/${WS}/notifications`;
    const scheduled = await api("a", "POST", path, {
      ...reminder,
      recipients: { principals: ["a"] },
      key: "due",
    });
    expect(scheduled.body["status"]).toBe("scheduled");
    expect((await api("a", "DELETE", `/workspaces/${WS}`)).status).toBe(204);
    expect((await api("a", "DELETE", `${path}/scheduled/due`)).status).toBe(410);

    const kept = "44444444-4444-4444-8444-444444444444";
    await api("a", "POST", "/workspaces", { id: kept, title: "Kept" });
    await api("a", "POST", `/workspaces/${kept}/notifications`, {
      ...reminder,
      text: "Still due",
      recipients: { principals: ["a"] },
    });
    const inbox = async () => {
      const list = await api("a", "GET", "/me/notifications");
      return (list.body["items"] as { text: string }[]).map((n) => n.text);
    };
    await expect.poll(inbox, { timeout: 5000 }).toContain("Still due");
    expect(await inbox()).toEqual(["Still due"]);
  });
});

describe("tenant member ids (openapi UserId)", () => {
  const add = (principal: unknown) =>
    api("a", "POST", "/tenants/acme/members", { principal, role: "member" });
  const remove = (id: string) =>
    api("a", "DELETE", `/tenants/acme/members/${encodeURIComponent(id)}`);

  it("may hold any characters, percent signs and controls included", async () => {
    await start("--levels", "L0,L1,L4", "--tenants", "acme=a:admin");
    const id = decodeURIComponent(
      "%C3%B4%250t%F1%89%A4%9B~%C2%81%C3%83%C2%8A%F0%AC%A5%A3%C3%B0%C3%A2%25%F3%BD%BD%88%7C%18%E9%A6%A2%C2%98%C2%B2%F1%87%A3%B5%C2%A5",
    );
    expect((await add({ kind: "user", id })).body["userId"]).toBe(id);
    expect((await remove(id)).status).toBe(204);
  });

  it("are at most 128 characters when they come from an email", async () => {
    await start("--levels", "L0,L1,L4", "--tenants", "acme=a:admin");
    const longest = "x".repeat(128);
    expect((await add({ kind: "email", email: `${longest}@example.com` })).status).toBe(201);
    expect((await remove(longest)).status).toBe(204);

    const tooLong = "x".repeat(129);
    const added = await add({ kind: "email", email: `${tooLong}@example.com` });
    const removed = await remove(tooLong);
    expect([added.status, removed.status]).toEqual([400, 404]);
    expect(added.body["errors"]).toMatchObject([{ pointer: "/principal/email" }]);
  });
});

describe("a dock card's tabs (spec 06-persistence-sync, parent-closed)", () => {
  const DOCK = "44444444-4444-4444-8444-444444444444";
  const LINK = "55555555-5555-4555-8555-555555555555";
  const closed = (id: string, type: string) => ({
    ...card(id),
    type,
    title: type,
    capabilities: { canAddChildren: false },
  });
  const link = (id: string, parentId: string) => ({
    ...card(id, { targetId: CARD }),
    parentId,
    type: "link",
    title: "Link",
  });
  const cards = `/workspaces/${WS}/cards`;

  it("takes a link into a closed dock card, on a create, a move and a push", async () => {
    await start("--levels", "L0,L1,L2");
    await createWorkspace();
    await api("a", "POST", cards, card(CARD));
    expect((await api("a", "POST", cards, closed(DOCK, "dock"))).status).toBe(201);

    expect((await api("a", "POST", cards, link(LINK, DOCK))).status).toBe(201);

    const moved = await api("a", "POST", cards, link(OTHER, "root"));
    const move = await api(
      "a",
      "POST",
      `${cards}/${OTHER}/move`,
      { newParentId: DOCK, orderKey: "W" },
      { "If-Match": moved.etag },
    );
    expect(move.status).toBe(200);

    const pushed = await api("a", "POST", `/workspaces/${WS}/sync/push`, {
      mutations: [
        {
          mutationId: "66666666-6666-4666-8666-666666666666",
          baseRev: null,
          record: link("66666666-6666-4666-8666-666666666666", DOCK),
        },
      ],
    });
    expect([pushed.body["applied"], pushed.body["rejected"]]).toEqual([expect.any(Array), []]);
    expect(pushed.body["applied"]).toHaveLength(1);
  });

  it("still refuses every other card in a closed dock card, and a link in another closed card", async () => {
    await start("--levels", "L0,L1");
    await createWorkspace();
    await api("a", "POST", cards, card(CARD));
    await api("a", "POST", cards, closed(DOCK, "dock"));
    const vault = await api("a", "POST", cards, { ...card(LINK), parentId: DOCK });
    expect([vault.status, vault.body["type"]]).toEqual([
      409,
      "urn:chlorofil:problem:parent-closed",
    ]);

    await api("a", "POST", cards, closed(OTHER, "vault"));
    const tab = await api("a", "POST", cards, link(LINK, OTHER));
    expect([tab.status, tab.body["type"]]).toEqual([409, "urn:chlorofil:problem:parent-closed"]);
  });
});

/** Pushes one record as user "a" (L2), tracking each card's rev; the result is "applied" or the problem's slug. */
function pusher() {
  const revs = new Map<string, string>();
  return async (record: Record<string, unknown>, baseRev?: unknown): Promise<string> => {
    const id = record["id"] as string;
    const res = await api("a", "POST", `/workspaces/${WS}/sync/push`, {
      mutations: [{ mutationId: randomUUID(), baseRev: baseRev ?? revs.get(id) ?? null, record }],
    });
    const applied = res.body["applied"] as { id: string; rev: string }[] | undefined;
    const rejected = res.body["rejected"] as { problem: { type: string } }[] | undefined;
    const first = applied?.[0];
    if (first) {
      revs.set(id, first.rev);
      return "applied";
    }
    return (
      rejected?.[0]?.problem.type.replace("urn:chlorofil:problem:", "") ?? `status ${res.status}`
    );
  };
}

/** A live record under `parentId` for a push. */
const record = (id: string, parentId: string, extra: Record<string, unknown> = {}) => ({
  ...card(id),
  parentId,
  ...extra,
});

/** `binned` of an archive item whose owner is `from`. */
const archived = (from: string) => ({
  binned: { bin: "archive", from, index: 0, at: "2026-12-27T00:00:00.000Z" },
});

/** Publishes `types` (PUT …/schemas). */
async function publish(types: Record<string, unknown>): Promise<void> {
  const schemas = await api("a", "GET", `/workspaces/${WS}/schemas`);
  const put = await api(
    "a",
    "PUT",
    `/workspaces/${WS}/schemas`,
    { types },
    { "If-Match": schemas.etag },
  );
  expect(put.status).toBe(200);
}

describe("placement refusals are the same over REST and on a push (01-model §6)", () => {
  const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const node = (n: number, children: unknown[] = [], extra: Record<string, unknown> = {}) => ({
    id: id(n),
    title: `Card ${n}`,
    type: "container",
    data: {},
    autoTitle: false,
    capabilities: {},
    children,
    ...extra,
  });
  const root = (children: unknown[]) => ({ tree: { ...node(0, children), id: "root" } });
  const problem = (type: unknown) =>
    typeof type === "string" ? type.replace("urn:chlorofil:problem:", "") : "none";

  /** What a move of card `n` answers, over REST and on a push. */
  async function move(n: number, parentId: string, orderKey = "zV"): Promise<string[]> {
    const path = `/workspaces/${WS}/cards/${id(n)}`;
    const read = await api("a", "GET", path);
    const to = { newParentId: parentId, orderKey };
    const rest = await api("a", "POST", `${path}/move`, to, { "If-Match": read.etag });
    const [stored = {}] = read.body["records"] as Record<string, unknown>[];
    const { rev, updatedAt: _at, deleted: _deleted, ...fields } = stored;
    return [problem(rest.body["type"]), await pusher()({ ...fields, parentId, orderKey }, rev)];
  }

  /** What a new card of `type` under `parentId` answers, over REST and on a push. */
  async function create(parentId: string, type: string): Promise<string[]> {
    const made = (cardId: string) => ({ ...card(cardId), parentId, type, orderKey: "zV" });
    const rest = await api("a", "POST", `/workspaces/${WS}/cards`, made(randomUUID()));
    return [problem(rest.body["type"]), await pusher()(made(randomUUID()))];
  }

  it("for kept, locked and closed parents and for the type limits", async () => {
    await start("--levels", "L0,L1,L2");
    const caps = (capabilities: Record<string, boolean>) => ({ capabilities });
    const columns = [21, 22, 23].map((n) => node(n, [], { type: "column" }));
    const document = root([
      node(1, [node(11, [], caps({ canMoveOut: false })), node(12)]),
      node(2, [node(13)], caps({ canMoveChildrenOut: false })),
      node(3, [node(14), node(15)], caps({ canMoveChildren: false })),
      node(4, [], caps({ canAddChildren: false })),
      node(5, columns, { type: "board" }),
      node(6, [node(16, [], { type: "cover" })]),
      node(7, [], { type: "prefs" }),
      node(8),
    ]);
    const seeded = await api("a", "PUT", `/workspaces/${WS}/document`, document, {
      "If-None-Match": "*",
    });
    expect(seeded.status).toBe(201);
    await publish({
      container: { acceptsChildren: "any" },
      board: { acceptsChildren: ["column"], maxChildren: 3 },
      column: { acceptsChildren: ["task", "note"], allowedParents: ["board"] },
      cover: { acceptsChildren: false, maxPerParent: 1 },
      prefs: { acceptsChildren: false, singleton: true },
    });

    const both = (slug: string) => [slug, slug];
    expect(await move(11, id(8))).toEqual(both("card-kept"));
    expect(await move(13, id(8))).toEqual(both("card-kept"));
    expect(await move(14, id(3), "zzV")).toEqual(both("card-immovable"));
    expect(await move(14, id(8))).toEqual(both("card-immovable"));
    expect(await create(id(4), "container")).toEqual(both("parent-closed"));
    expect(await move(12, id(4))).toEqual(both("parent-closed"));
    expect(await create(id(5), "column")).toEqual(both("parent-full"));
    expect(await create(id(6), "cover")).toEqual(both("parent-full"));
    expect(await create(id(8), "prefs")).toEqual(both("singleton-exists"));
    expect(await create(id(8), "column")).toEqual(both("type-not-accepted"));
  });
});

describe("the dock card itself (#31; 02-card-types §4)", () => {
  const DOCK = "44444444-4444-4444-8444-444444444444";
  const LINK = "55555555-5555-4555-8555-555555555555";
  const dock = record(DOCK, "root", {
    type: "dock",
    title: "Dock",
    capabilities: { canAddChildren: false, canDelete: false },
  });
  const tab = record(LINK, DOCK, { type: "link", title: "Link", data: { targetId: CARD } });

  it("is created under a closed root and deleted with its last tab, despite canDelete false", async () => {
    await start("--levels", "L0,L1,L2");
    await createWorkspace();
    const root = await api("a", "GET", `/workspaces/${WS}/cards/root?depth=0`);
    const closed = await api(
      "a",
      "PATCH",
      `/workspaces/${WS}/cards/root`,
      { capabilities: { canAddChildren: false } },
      { "If-Match": root.etag, "Content-Type": MERGE_PATCH },
    );
    expect(closed.status).toBe(200);
    const push = pusher();
    expect(await push(dock)).toBe("applied");
    expect(await push(tab)).toBe("applied");
    expect(await push(record(CARD, "root"))).toBe("parent-closed");
    expect(await push({ id: LINK, deleted: true })).toBe("applied");
    expect(await push({ id: DOCK, deleted: true })).toBe("applied");
  });

  it("is deleted over HTTP too, while another canDelete false card is not", async () => {
    await start("--levels", "L0,L1");
    await createWorkspace();
    const cards = `/workspaces/${WS}/cards`;
    const made = await api("a", "POST", cards, dock);
    expect(
      (await api("a", "DELETE", `${cards}/${DOCK}`, undefined, { "If-Match": made.etag })).status,
    ).toBe(200);
    const kept = await api("a", "POST", cards, {
      ...card(CARD),
      capabilities: { canDelete: false },
    });
    const refused = await api("a", "DELETE", `${cards}/${CARD}`, undefined, {
      "If-Match": kept.etag,
    });
    expect([refused.status, refused.body["type"]]).toEqual([
      409,
      "urn:chlorofil:problem:card-undeletable",
    ]);
  });
});

describe("archive and restore are not moves (#32; 01-model §6)", () => {
  const OWNER = "44444444-4444-4444-8444-444444444444";
  const NESTED = "55555555-5555-4555-8555-555555555555";

  it("archives cards the move rules would refuse, and restores one checking only the arrival", async () => {
    await start("--levels", "L0,L1,L2");
    await createWorkspace();
    await publish({ shelf: { acceptsChildren: ["folder"] } });
    const push = pusher();
    const ownerCaps = { canAddChildren: false };
    expect(await push(record(OWNER, "root", { type: "shelf", title: "Owner" }))).toBe("applied");
    expect(await push(record(NESTED, OWNER, { type: "folder", title: "Nested" }))).toBe("applied");
    const fixed = { capabilities: { canMove: false } };
    const kept = { capabilities: { canMoveOut: false } };
    expect(await push(record(CARD, NESTED, fixed))).toBe("applied");
    expect(await push(record(OTHER, NESTED, kept))).toBe("applied");
    expect(
      await push(record(OWNER, "root", { type: "shelf", title: "Owner", capabilities: ownerCaps })),
    ).toBe("applied");

    expect(await push(record(CARD, OWNER, { ...fixed, ...archived(NESTED) }))).toBe("applied");
    expect(await push(record(OTHER, OWNER, { ...kept, ...archived(NESTED) }))).toBe("applied");

    expect(await push(record(CARD, NESTED, fixed))).toBe("applied");
    expect(await push(record(OTHER, OWNER, kept))).toBe("parent-closed");
  });

  it("still applies the move rules to a card leaving its parent outside a bin", async () => {
    await start("--levels", "L0,L1,L2");
    await createWorkspace();
    const push = pusher();
    expect(await push(record(OWNER, "root", { type: "folder", title: "Owner" }))).toBe("applied");
    expect(await push(record(CARD, "root", { capabilities: { canMove: false } }))).toBe("applied");
    expect(await push(record(CARD, OWNER, { capabilities: { canMove: false } }))).toBe(
      "card-immovable",
    );
  });
});

describe("archived cards do not count towards the type limits (#33; 01-model §6 steps 8 to 10)", () => {
  const OWNER = "44444444-4444-4444-8444-444444444444";
  const THIRD = "55555555-5555-4555-8555-555555555555";
  const note = { type: "note", title: "Note" };

  it("maxChildren counts live children only", async () => {
    await start("--levels", "L0,L1,L2");
    await createWorkspace();
    await publish({ folder: { maxChildren: 2 } });
    const push = pusher();
    expect(await push(record(OWNER, "root", { type: "folder", title: "Owner" }))).toBe("applied");
    expect(await push(record(CARD, OWNER, note))).toBe("applied");
    expect(await push(record(OTHER, OWNER, note))).toBe("applied");
    expect(await push(record(THIRD, OWNER, note))).toBe("parent-full");
    expect(await push(record(OTHER, OWNER, { ...note, ...archived(OWNER) }))).toBe("applied");
    expect(await push(record(THIRD, OWNER, note))).toBe("applied");
  });

  it("maxPerParent counts live children of the type only", async () => {
    await start("--levels", "L0,L1,L2");
    await createWorkspace();
    await publish({ vault: { maxPerParent: 1 } });
    const push = pusher();
    expect(await push(record(OWNER, "root", { type: "folder", title: "Owner" }))).toBe("applied");
    expect(await push(record(CARD, OWNER))).toBe("applied");
    expect(await push(record(OTHER, OWNER))).toBe("parent-full");
    expect(await push(record(CARD, OWNER, archived(OWNER)))).toBe("applied");
    expect(await push(record(OTHER, OWNER))).toBe("applied");
  });

  it("singleton refuses only a card outside the bins", async () => {
    await start("--levels", "L0,L1,L2");
    await createWorkspace();
    await publish({ vault: { singleton: true } });
    const push = pusher();
    expect(await push(record(OWNER, "root", { type: "folder", title: "Owner" }))).toBe("applied");
    expect(await push(record(CARD, OWNER))).toBe("applied");
    expect(await push(record(OTHER, OWNER))).toBe("singleton-exists");
    expect(await push(record(CARD, OWNER, archived(OWNER)))).toBe("applied");
    expect(await push(record(OTHER, OWNER))).toBe("applied");
    expect(await push(record(CARD, OWNER))).toBe("singleton-exists");
  });
});

describe("a bin item is always deletable (#34; 01-model §3)", () => {
  const OWNER = "44444444-4444-4444-8444-444444444444";
  const undeletable = { capabilities: { canDelete: false } };

  it("deletes an archived canDelete false card on a push and over HTTP", async () => {
    await start("--levels", "L0,L1,L2");
    await createWorkspace();
    const push = pusher();
    expect(await push(record(OWNER, "root", { type: "folder", title: "Owner" }))).toBe("applied");
    expect(await push(record(CARD, OWNER, undeletable))).toBe("applied");
    expect(await push({ id: CARD, deleted: true })).toBe("card-undeletable");
    expect(await push(record(CARD, OWNER, { ...undeletable, ...archived(OWNER) }))).toBe("applied");
    expect(await push({ id: CARD, deleted: true })).toBe("applied");

    const cards = `/workspaces/${WS}/cards`;
    const made = await api("a", "POST", cards, {
      ...record(OTHER, OWNER, { ...undeletable, ...archived(OWNER) }),
    });
    expect(made.status).toBe(201);
    const deleted = await api("a", "DELETE", `${cards}/${OTHER}`, undefined, {
      "If-Match": made.etag,
    });
    expect(deleted.status).toBe(200);
  });
});
