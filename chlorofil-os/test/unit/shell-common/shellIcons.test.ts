/**
 * The shell icon table and its resolver (decision 282; spec 09-architecture §5.4): every entry is
 * one `<svg>` element in lucide's frame, the resolver returns an entry's markup or "", and the
 * names the shells draw by default are in the table.
 */
import { describe, expect, it } from "vitest";
import { ROOT_ICON, UNKNOWN_TYPE_ICON } from "@/shell-common/icons";
import { SHELL_ICONS, shellIconResolver } from "@/shell-common/shellIcons";

describe("shell icons", () => {
  it("holds one svg element per name, classed with the name", () => {
    const names = Object.keys(SHELL_ICONS);
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) {
      const markup = SHELL_ICONS[name] ?? "";
      expect(markup.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
      expect(markup.endsWith("</svg>")).toBe(true);
      expect(markup.split("<svg").length).toBe(2);
      expect(markup).toContain(`class="lucide lucide-${name}"`);
      expect(markup).toContain('viewBox="0 0 24 24"');
    }
  });

  it("resolves a name in the table to its markup", () => {
    expect(shellIconResolver("plus")).toBe(SHELL_ICONS["plus"]);
    expect(shellIconResolver("plus")).toContain("<path");
  });

  it("returns an empty string for a name outside the table", () => {
    expect(shellIconResolver("no-such-icon")).toBe("");
    expect(shellIconResolver("")).toBe("");
    expect(shellIconResolver("toString")).toBe("");
  });

  it("covers the root icon, the unknown-type icon and the chrome's names", () => {
    const drawn = [ROOT_ICON, UNKNOWN_TYPE_ICON].map((ref) => ("name" in ref ? ref.name : ""));
    for (const name of [...drawn, "folder", "sticky-note", "ellipsis", "search", "x", "trash-2"])
      expect(shellIconResolver(name)).not.toBe("");
  });
});
