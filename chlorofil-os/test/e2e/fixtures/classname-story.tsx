/**
 * Phase 1d criterion 8: `<CardThumbnail className="ring-2">` (the tile frame) puts ring-2 after the
 * built-in classes. setup.mjs bundles this file with esbuild; styling-tokens-criteria.mjs runs it on
 * a blank page and reads `window.storyClass`.
 */
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { WorkspaceContext } from "@/bindings/react";
import { CardThumbnail } from "@/components/card/CardThumbnail";
import type { CardActions } from "@/components/cardActions";
import { registerBuiltInCardTypes } from "@/builtins";
import {
  createCommandRegistry,
  createPageHolds,
  createStore,
  getCardType,
  initialStateFor,
  reducer,
} from "@/core";
import { createDragController } from "@/shell-common/dragController";
import { createCardMenuController } from "@/shell-common/menuController";
import { shellConfigOf } from "@/shell-common/strings";

const node = {
  id: "00000000-0000-4000-8000-000000000001",
  title: "Story",
  type: "container",
  data: {},
  autoTitle: false,
  capabilities: {},
  children: [],
};
const noop = () => {};
registerBuiltInCardTypes();
const container = getCardType("container");
if (!container) throw new Error("container type not registered");
const store = createStore(reducer, initialStateFor(container));
const registry = createCommandRegistry(store);
const drag = createDragController({ store, registry });
const cardMenu = createCardMenuController({ store, registry }, { anchor: () => undefined });
const actions = {
  config: shellConfigOf(),
  reason: () => null,
  code: () => undefined,
  focus: noop,
  open: noop,
  zoomOut: noop,
  addChild: noop,
  rename: noop,
  beginRename: noop,
  requestDelete: noop,
  share: () => Promise.resolve(true),
  shareButton: () => Promise.resolve(true),
  shareTool: () => "workspace.share.copyLink",
  drag,
  openPicker: noop,
  duplicate: noop,
  bindTitle: () => noop,
  openMenu: noop,
  cardMenu,
  closeMenu: noop,
  openSettings: noop,
} as unknown as CardActions;

const instances = {
  store,
  registry,
  persistence: {} as never,
  purgedAtBoot: 0,
  apps: () => ({}) as never,
  share: null,
  assistant: {} as never,
  activity: {} as never,
  holds: createPageHolds(),
};
const el = document.getElementById("root");
if (!el) throw new Error("story page has no #root");
flushSync(() => {
  createRoot(el).render(
    <WorkspaceContext.Provider value={instances}>
      <CardThumbnail
        node={node as never}
        number="1"
        actions={actions}
        wideFits
        className="ring-2"
      />
    </WorkspaceContext.Provider>,
  );
});
(window as unknown as { storyClass: string }).storyClass =
  el.querySelector("article")?.className ?? "";
