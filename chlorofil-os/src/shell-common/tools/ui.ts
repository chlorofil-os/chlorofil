/**
 * Shell tools `ui.*` (spec 07-commands §5): presentation only, never persisted beyond `ui` state,
 * never logged. They depend on the shell's layout option and callbacks, so a shell registers them
 * when it mounts and they are not in core.
 */
import type { CardId, CommandRegistry, LayoutOptions, PanelHost } from "@/core";
import { registerApprovalTools } from "./approvalTools";
import { registerOpenTools } from "./openTools";
import { registerDockTools, registerPanelTools } from "./panelTools";
import { registerPinTools } from "./pinTools";
import { registerNoticeTools } from "./noticeTools";
import { registerPrefTools } from "./prefTools";
import { registerSelectionTools } from "./selectionTools";
import { registerSystemCardTools } from "./systemCardTools";

export interface UiToolHooks {
  readonly layout: LayoutOptions;
  readonly panel: PanelHost;
  /** Whether an editable title of the card is on screen (thumbnail bar or stage H1). */
  readonly hasTitle: (id: CardId) => boolean;
  /** Puts the card's title into edit mode; false if no title of that card is on screen. */
  readonly beginRename: (id: CardId) => boolean;
  /** Opens the quick switcher with `query` typed in ("" = empty). */
  readonly openSwitcher: (query: string) => void;
  /** Opens the card's menu; false if nothing on screen can anchor it. */
  readonly openCardMenu: (id: CardId) => boolean;
  readonly openSettings: (id: CardId) => void;
  readonly openPicker: (request: PickerRequest) => void;
  /**
   * Whether the shell renders the dock: registers the dock tools. A shell without one leaves it off
   * and dispatches `undock` when it boots, so core's docked-card rules never apply there.
   */
  readonly dock?: boolean;
  /**
   * The shell has the bottom slot: the dock tools take `position`, and `ui.dock.setHeight` is
   * registered.
   */
  readonly dockBottom?: boolean;
}

/**
 * The card picker's job (spec 05-shell §4.5): move or copy `cardId` (the picker's Move / Copy
 * toggle starts on `mode`), with `cardIds` the selection it heads, or choose the card a new link
 * under `parentId` points to.
 */
export type PickerRequest =
  | {
      readonly mode: "move" | "copy";
      readonly cardId: CardId;
      readonly cardIds?: readonly CardId[];
    }
  | { readonly mode: "link"; readonly parentId: CardId };

/** Registers the tools; returns one function that unregisters them all. */
export function registerUiTools(
  registry: CommandRegistry,
  { layout, panel, dock, dockBottom, ...open }: UiToolHooks,
): () => void {
  const offs = [
    ...registerPanelTools(registry, layout, panel),
    ...(dock ? registerDockTools(registry, dockBottom) : []),
    ...registerPinTools(registry),
    ...registerPrefTools(registry, layout),
    ...registerApprovalTools(registry),
    ...registerOpenTools(registry, open),
    ...registerNoticeTools(registry),
    ...registerSelectionTools(registry),
    ...registerSystemCardTools(registry),
  ];
  return () => {
    for (const off of offs) off();
  };
}
