/**
 * The first-run workspace (`seed` of the mount options): built through the registry tools the
 * shell calls (spec 07-commands). It runs once, on an empty workspace.
 */
import {
  type CardId,
  type CommandRegistry,
  conforms,
  CREATE_OUTPUT,
  DEFAULT_CARD_TYPE,
  type JsonObject,
  ROOT_ID,
} from "@chlorofil-os/core";
import { NOTE_TYPE } from "@chlorofil-os/svelte";
import { COUNTER, type CounterData } from "./counter";

/** A welcome note, a counter at 2 and a container holding a note. */
export function seedWorkspace(registry: CommandRegistry): void {
  const create = (parentId: CardId, type: string, title: string, data?: JsonObject): CardId => {
    const result = registry.callToolSync(
      "workspace.card.create",
      { parentId, type, title, ...(data ? { data } : {}) },
      "ui",
    );
    const created = result.structuredContent;
    if (result.isError || !conforms(CREATE_OUTPUT, created))
      throw new Error(`Seed: could not create "${title}"`);
    return created.id;
  };

  create(ROOT_ID, NOTE_TYPE, "Welcome", { text: "A note, a counter and a container." });
  create(ROOT_ID, COUNTER, "Cups of coffee", { count: 2 } satisfies CounterData);
  const ideas = create(ROOT_ID, DEFAULT_CARD_TYPE, "Ideas");
  create(ideas, NOTE_TYPE, "First idea", { text: "Add a card type next to counter.ts." });
}
