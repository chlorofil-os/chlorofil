/**
 * Phase 5e fixture card types (test/e2e/small-gaps-criteria.mjs), served by the dev server:
 * `fxsg-notify` (its full view posts `ctx.notify` on mount, criterion 1), `fxsg-sync-throws` (its
 * full view throws in `mount`, criterion 9), `fxsg-notes-only` (takes only notes, criterion 7) and
 * `fxsg-fact` (a summary with a fact, criterion 7). The Lit view that throws after `mount` is phase
 * 5d's `fxtr-lit`.
 */
import type { CardTypeDef, CardView, FullContext, ThumbnailContext } from "@/core";
import { litType } from "../tool-registry/types";

const isObject = (data: unknown): data is Record<string, unknown> =>
  typeof data === "object" && data !== null && !Array.isArray(data);

const text = <C>(label: string): CardView<C> => ({
  mount(container) {
    const p = document.createElement("p");
    p.textContent = label;
    container.append(p);
    return { update() {}, unmount: () => p.remove() };
  },
});

const base = (type: string, label: string) => ({
  type,
  label,
  icon: { name: "folder" },
  defaultData: () => ({}),
  isValid: isObject,
  acceptsChildren: false as const,
  summarize: () => ({ text: label }),
});

export const notifyType: CardTypeDef = {
  ...base("fxsg-notify", "Notifier"),
  views: {
    thumbnail: text<ThumbnailContext>("notifier"),
    full: {
      mount(container, ctx: FullContext) {
        const id = ctx.notify({ level: "success", text: "Hello from the card" });
        const p = document.createElement("p");
        p.dataset["fxsgNotice"] = typeof id === "string" ? id : id.code;
        container.append(p);
        return { update() {}, unmount: () => p.remove() };
      },
    },
  },
};

export const syncThrowsType: CardTypeDef = {
  ...base("fxsg-sync-throws", "Sync throws"),
  views: {
    thumbnail: text<ThumbnailContext>("sync"),
    full: {
      mount() {
        throw new Error("sync boom");
      },
    },
  },
};

export const notesOnlyType: CardTypeDef = {
  ...base("fxsg-notes-only", "Notes only"),
  acceptsChildren: ["note"],
  defaultChildType: "note",
  views: { thumbnail: text<ThumbnailContext>("notes only"), full: text<FullContext>("notes only") },
};

export const factType: CardTypeDef = {
  ...base("fxsg-fact", "Fact"),
  summarize: () => ({ text: "fact", facts: { hours: 5 } }),
  views: { thumbnail: text<ThumbnailContext>("fact"), full: text<FullContext>("fact") },
};

export const P5E_TYPES = [notifyType, syncThrowsType, notesOnlyType, factType, litType];
