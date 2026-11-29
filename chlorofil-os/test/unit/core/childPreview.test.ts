/**
 * A thumbnail's child preview (decision 189): `childPreviewOf` is the type's `childPreview` of the
 * card's data, `icons` without one, for invalid data, an unknown value or a throw; registration
 * refuses a `childPreview` that is not a function.
 */
import { describe, expect, it, vi } from "vitest";
import { ROOT_ID } from "@/core/model";
import { registerCardType } from "@/core/registry";
import { childPreviewOf } from "@/core/rules";
import { apply, build, card, registerTestTypes, STAMP } from "./fixtures";

registerTestTypes();

const VIEW = { mount: () => ({ update: () => undefined, unmount: () => undefined }) };

registerCardType({
  type: "shelf",
  label: "Shelf",
  icon: { name: "folder" },
  defaultData: () => ({}),
  isValid: (data): data is { preview?: unknown } =>
    typeof data === "object" && data !== null && !Array.isArray(data) && !("bad" in data),
  acceptsChildren: "any",
  childPreview: (data: { preview?: unknown }) => {
    if (data.preview === "boom") throw new Error("boom");
    return data.preview as "list";
  },
  summarize: () => ({}),
  views: { thumbnail: VIEW, full: VIEW },
});

/** The preview of a `shelf` card holding `data`. */
function previewWith(data: unknown) {
  const state = apply(build(["s", ROOT_ID, "shelf"]), {
    type: "setData",
    id: "s",
    data,
    stamp: STAMP,
  });
  return childPreviewOf(card(state, "s"));
}

describe("childPreviewOf", () => {
  it("is the type's childPreview of the card's data", () => {
    expect(previewWith({ preview: "list" })).toBe("list");
    expect(previewWith({ preview: "table" })).toBe("table");
  });

  it("is icons for invalid data, without asking the type", () => {
    const shelf = card(build(["s", ROOT_ID, "shelf"]), "s");
    expect(childPreviewOf({ ...shelf, data: { preview: "list" } })).toBe("list");
    expect(childPreviewOf({ ...shelf, data: { preview: "list", bad: true } })).toBe("icons");
  });

  it("is icons without childPreview, for an unknown value or a throw", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(childPreviewOf(card(build(["n", ROOT_ID, "note"]), "n"))).toBe("icons");
    expect(previewWith({})).toBe("icons");
    expect(previewWith({ preview: "tiles" })).toBe("icons");
    expect(previewWith({ preview: "boom" })).toBe("icons");
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it("refuses a definition whose childPreview is not a function", () => {
    expect(() =>
      registerCardType({
        type: "shelf-bad",
        label: "Bad",
        icon: { name: "folder" },
        defaultData: () => ({}),
        isValid: (data): data is object => typeof data === "object",
        acceptsChildren: "any",
        childPreview: "list" as never,
        summarize: () => ({}),
        views: { thumbnail: VIEW, full: VIEW },
      }),
    ).toThrow(/childPreview/);
  });
});
