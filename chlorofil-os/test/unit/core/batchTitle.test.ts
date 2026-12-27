/**
 * The cards a batch action creates (spec 07-commands §6.2) pass every check of
 * `workspace.card.create`, its title length too: a longer one refuses the batch, nothing is cut.
 */
import { describe, expect, it } from "vitest";
import { isPlainObject } from "@/core/jsonSchema";
import { ROOT_ID } from "@/core/model";
import { batchAction, type CardTypeDef, registerCardType } from "@/core/registry";
import { build, card, childIds, harness, registerTestTypes } from "./fixtures";

registerTestTypes();

const VIEW = { mount: () => ({ update: () => undefined, unmount: () => undefined }) };

/** Creates a `container` titled `title` beside the cards. */
const spawn = batchAction({
  title: "Spawn",
  description: "Creates a titled card.",
  inputSchema: { type: "object", properties: { title: { type: "string" } }, required: ["title"] },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
  batch: true,
  run: (_items: readonly { id: string; data: object }[], { title }) => ({
    data: {},
    create: [{ parentId: ROOT_ID, type: "container", title }],
    result: null,
  }),
});

registerCardType({
  type: "spawner",
  label: "Spawner",
  icon: { name: "box" },
  defaultData: () => ({}),
  isValid: isPlainObject,
  acceptsChildren: false,
  summarize: () => ({}),
  actions: { spawn },
  views: { thumbnail: VIEW, full: VIEW },
} satisfies CardTypeDef<object>);

describe("a title a batch action gives a new card", () => {
  it("is refused over 200 characters, as by workspace.card.create", async () => {
    const { store, registry } = harness(build(["s", ROOT_ID, "spawner"]));
    const title = "x".repeat(201);
    const args = { cardIds: ["s"], title };
    const batch = registry.checkCall("card.spawner.spawn", args, "ui");
    const create = { parentId: ROOT_ID, type: "container", title };
    expect(batch).toMatchObject({ code: "invalidArguments" });
    expect(batch).toEqual(registry.checkCall("workspace.card.create", create, "ui"));
    await registry.callTool("card.spawner.spawn", args, "ui");
    expect(childIds(store.getState(), ROOT_ID)).toEqual(["s"]);
  });

  it("is taken at 200 once trimmed", async () => {
    const { store, registry } = harness(build(["s", ROOT_ID, "spawner"]));
    const title = "x".repeat(200);
    await registry.callTool("card.spawner.spawn", { cardIds: ["s"], title: ` ${title} ` }, "ui");
    const [, made = ""] = childIds(store.getState(), ROOT_ID);
    expect(card(store.getState(), made).title).toBe(title);
  });
});
