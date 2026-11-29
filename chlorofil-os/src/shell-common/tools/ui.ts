/**
 * Shell tools `ui.*` (spec 07-commands §5): presentation only, never persisted beyond `ui`
 * state, never logged (spec 07-commands §7). They depend on the shell's developer layout option
 * and on shell callbacks (title targets, the panel's shell-local state, the switcher and the card
 * menu), so a shell registers them when it mounts and they are not in core (plan decision 99).
 * The tools live in their modules by group, composed here.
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
  /** The shell's developer layout option (spec 05-shell §1.2). */
  readonly layout: LayoutOptions;
  readonly panel: PanelHost;
  /** Whether an editable title of the card is on screen (thumbnail bar or stage H1). */
  readonly hasTitle: (id: CardId) => boolean;
  /** Puts the card's title into edit mode; false if no title of that card is on screen. */
  readonly beginRename: (id: CardId) => boolean;
  /** Opens the quick switcher (spec 05-shell §2.7) with `query` typed in ("" = empty). */
  readonly openSwitcher: (query: string) => void;
  /** Opens the card's menu (spec 05-shell §3); false if nothing on screen can anchor it. */
  readonly openCardMenu: (id: CardId) => boolean;
  /** Opens the card's Settings dialog (spec 05-shell §4.4). */
  readonly openSettings: (id: CardId) => void;
  /** Opens the card picker (spec 05-shell §4.5, 04-facts-query §6). */
  readonly openPicker: (request: PickerRequest) => void;
  /**
   * Whether the shell renders the dock (spec 05-shell §1.4): registers `ui.card.dock`,
   * `ui.card.undock` and `ui.dock.setWidth`. A shell without one leaves it off and dispatches
   * `undock` when it boots, so core's docked-card rules never apply there. `ui.assistant.open` is
   * the shell's while it offers the assistant (shell-common/assistantOffer.ts).
   */
  readonly dock?: boolean;
  /**
   * The shell has the bottom slot (decision 239): `ui.card.dock` and `ui.card.undock` take
   * `position`, and `ui.dock.setHeight` is registered.
   */
  readonly dockBottom?: boolean;
}

/**
 * The card picker's job (spec 05-shell §4.5, 04-facts-query §6): move or copy `cardId` (the
 * picker's Move / Copy toggle starts on `mode`), with `cardIds` the selection it heads (bulk, spec
 * 05-shell §4.10), or choose the card a new link under `parentId` points to.
 */
export type PickerRequest =
  | {
      readonly mode: "move" | "copy";
      readonly cardId: CardId;
      readonly cardIds?: readonly CardId[];
    }
  | { readonly mode: "link"; readonly parentId: CardId };

/**
 * Registers the tools, `ui.activity.open` and `ui.shortcuts.open` (the activity and shortcuts
 * cards, decisions 187, 204) in every shell; returns one function that unregisters them all.
 */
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
