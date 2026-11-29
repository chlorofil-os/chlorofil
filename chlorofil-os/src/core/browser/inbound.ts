/**
 * Inbound card → shell DOM events (spec 09-architecture §6): one delegated listener per event name
 * on the workspace root. The owning card is the nearest `[data-chlorofil-card]` on
 * `composedPath()`, never an id in `detail`, so a card cannot act on another card's data. Each
 * event becomes the matching registry call with caller `ui` (spec 07-commands §4), then stops
 * propagating.
 */
import type { CommandRegistry } from "../commandTypes";
import {
  ADD_CHILD_EVENT,
  type InboundEventMap,
  NAVIGATE_EVENT,
  SET_DATA_EVENT,
  ZOOM_OUT_EVENT,
} from "../events";
import { isJsonValue, isPlainObject, type JsonObject, stringProp } from "../jsonSchema";
import { createArgs } from "../tools/cardTools";
import { CARD_ATTR, SIZE_ATTR } from "../view";

interface Owner {
  readonly id: string;
  readonly size: string | null;
}

function ownerOf(event: Event): Owner | undefined {
  for (const target of event.composedPath()) {
    if (!(target instanceof Element)) continue;
    const id = target.getAttribute(CARD_ATTR);
    if (id) return { id, size: target.getAttribute(SIZE_ATTR) };
  }
  return undefined;
}

/** The event's `detail` as an object, or undefined when it is not one. */
function detailOf(event: Event): Readonly<Record<string, unknown>> | undefined {
  if (!(event instanceof CustomEvent)) return undefined;
  const detail: unknown = event.detail;
  return isPlainObject(detail) ? detail : undefined;
}

/**
 * Starts the listener on `root`; returns its disposer. Set-data and add-child act only when the
 * event comes from the owning card's full view; an invalid detail is ignored.
 */
export function createInboundEvents(root: HTMLElement, registry: CommandRegistry): () => void {
  const call = (tool: string, args: JsonObject) => void registry.callTool(tool, args, "ui");
  const handlers: { readonly [K in keyof InboundEventMap]: (owner: Owner, event: Event) => void } =
    {
      [NAVIGATE_EVENT]: (_owner, event) => {
        const id = stringProp(detailOf(event), "id");
        if (id !== undefined) call("workspace.nav.focus", { cardId: id });
      },
      [ZOOM_OUT_EVENT]: () => call("workspace.nav.zoomOut", {}),
      [SET_DATA_EVENT]: (owner, event) => {
        const data = detailOf(event)?.["data"];
        if (owner.size === "full" && isJsonValue(data)) {
          call("workspace.card.setData", { cardId: owner.id, data });
        }
      },
      [ADD_CHILD_EVENT]: (owner, event) => {
        const detail = detailOf(event) ?? {};
        const { type, data } = detail;
        if (owner.size !== "full") return;
        if (type !== undefined && typeof type !== "string") return;
        if (data !== undefined && !isJsonValue(data)) return;
        call("workspace.card.create", createArgs(owner.id, type, data));
      },
    };
  const offs = Object.entries(handlers).map(([name, handle]) => {
    const listener = (event: Event) => {
      const owner = ownerOf(event);
      if (!owner) return;
      handle(owner, event);
      event.stopPropagation();
    };
    root.addEventListener(name, listener);
    return () => root.removeEventListener(name, listener);
  });
  return () => {
    for (const off of offs) off();
  };
}
