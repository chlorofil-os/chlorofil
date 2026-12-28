/**
 * The card menu (spec 05-shell §3.1, §4.10; 10-shell-conformance §3.5 `#chlorofil-card-menu`), as
 * the React shell's `CardMenu`: drawn while the card menu's controller has a request, its entries
 * toolbar.ts `useCardMenu`'s (the card's items, or the bulk menu of a selection it heads). Under
 * its `⋮` end-aligned, or at the pointer; on Up from the `⋮` focus starts on the last item.
 * Closing without a choice returns focus to the opener, else the stage heading. The request is
 * taken once (Workspace.tsx keys the menu per request): closing clears it before focus returns and
 * the chosen item runs.
 *
 * @jsxImportSource solid-js
 */
import { type JSX, Show, untrack } from "solid-js";
import type { CardMenuRequest } from "@/shell-common/menuController";
import type { SolidShell } from "./shell";
import { CARD_MENU_ID } from "@/shell-common/menuEntries";
import { useCardMenu } from "./toolbar";
import { PopupMenu } from "./PopupMenu";

export function CardMenu(props: {
  shell: SolidShell;
  request: CardMenuRequest<HTMLElement>;
}): JSX.Element {
  const { shell } = props;
  const request = untrack(() => props.request);
  const menu = useCardMenu(shell, () => request);
  return (
    <Show when={menu.model()}>
      {(model) => (
        <PopupMenu
          id={CARD_MENU_ID}
          label={model().label}
          entries={menu.entries()}
          anchor={request.at ?? request.opener}
          align="end"
          initialFocus={request.focusLast ? "last" : "first"}
          opener={request.opener}
          returnFocus={menu.returnFocus}
          resolver={shell.iconResolver}
          onClose={() => {
            shell.cardMenu.close();
          }}
        />
      )}
    </Show>
  );
}
