/**
 * The live region's controller (spec 05-shell §6.1, §5, plan decisions 222, 229): the repeated
 * message's NBSP toggle, the opened-card and purge announcements, and the routing of finished
 * registry calls while started.
 */
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_LAYOUT_OPTIONS, ROOT_ID } from "@/core/model";
import { createAnnounceController } from "@/shell-common/announceController";
import type { ShellContext } from "@/shell-common/controller";
import { shellConfigOf } from "@/shell-common/strings";
import { registerPinTools } from "@/shell-common/tools/pinTools";
import { build, harness, registerTestTypes } from "../core/fixtures";

registerTestTypes();

/** An announcer over root > a, b with the pin tools registered; `purged` cards at boot. */
function announcerOf(purged = 0, toolCalled = vi.fn(() => false)) {
  const { store, registry } = harness(build(["a", ROOT_ID], ["b", ROOT_ID]));
  registerPinTools(registry);
  const config = shellConfigOf();
  const shell: ShellContext = { store, registry, layout: DEFAULT_LAYOUT_OPTIONS, config };
  const announcer = createAnnounceController(shell, { purged, toolCalled });
  const text = () => announcer.snapshot().text;
  return { store, registry, config, announcer, text, toolCalled };
}

describe("announce controller", () => {
  it("puts text in the region, toggles an NBSP on a repeat and ignores empty text", () => {
    const { announcer, text } = announcerOf();
    expect(text()).toBe("");
    announcer.announce("Saved");
    expect(text()).toBe("Saved");
    announcer.announce("Saved");
    expect(text()).toBe("Saved ");
    announcer.announce("Saved");
    expect(text()).toBe("Saved");
    const before = announcer.snapshot();
    announcer.announce("");
    expect(announcer.snapshot()).toBe(before);
  });

  it("announces the cards purged at boot on start", () => {
    const { announcer, text } = announcerOf(2);
    announcer.start();
    expect(text()).toBe("Removed 2 items from the trash");
  });

  it("announces the opened card on a focus change while started, and nothing after a stop", async () => {
    const { announcer, registry, text } = announcerOf();
    const stop = announcer.start();
    await registry.callTool("workspace.nav.focus", { cardId: "a" }, "ui");
    expect(text()).toBe("Opened Card 1, level 2");
    stop();
    await registry.callTool("workspace.nav.focus", { cardId: "b" }, "ui");
    expect(text()).toBe("Opened Card 1, level 2");
  });

  it("announces a finished call's sentence, and leaves a call the card actions handled to them", async () => {
    const heard = announcerOf();
    heard.announcer.start();
    await heard.registry.callTool("ui.pins.add", { cardId: "a" }, "ui");
    expect(heard.text()).toBe("Pinned Card 1");
    const toolCalled = vi.fn(() => true);
    const { announcer, registry, text } = announcerOf(0, toolCalled);
    announcer.start();
    await registry.callTool("ui.pins.add", { cardId: "a" }, "ui");
    expect(toolCalled).toHaveBeenCalledTimes(1);
    expect(text()).toBe("");
  });

  it("posts a refused undo as a warning toast instead of announcing it", async () => {
    const { announcer, registry, text } = announcerOf();
    const call = vi.spyOn(registry, "callTool");
    announcer.start();
    await registry.callTool("workspace.undo", {}, "ui");
    await vi.waitFor(() =>
      expect(call).toHaveBeenCalledWith(
        "ui.notify",
        expect.objectContaining({ level: "warning" }),
        "ui",
      ),
    );
    expect(text()).toBe("");
  });
});
