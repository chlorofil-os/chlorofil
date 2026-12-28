/** The React shell's bundled icons (components/icons.ts): drawn in the first render, not loaded by name. */
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { resolveIcon } from "@/components/icons";

const drawn = (name: string) => renderToString(createElement(resolveIcon({ name })));

describe("resolveIcon", () => {
  it.each(["archive", "history", "undo-2"])("draws %s in the first render", (name) => {
    expect(drawn(name)).toContain("<svg");
    expect(drawn(name)).not.toBe(drawn("file-question"));
  });
});
