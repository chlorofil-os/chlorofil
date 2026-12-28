/** The conflict dialog of the Web Components shell (spec 06-persistence-sync §7). */
import {
  type CardId,
  selectSyncStatus,
  watch,
  type WorkspaceState,
  type WorkspaceStore,
} from "@/core";
import { dialogId, type Modal, openModal, textButton } from "@/shell-common/dialog";
import { FOCUS_KEY_ATTR, focusedIn, h, keepFocus } from "@/shell-common/dom";
import { fill, type ShellStrings } from "@/shell-common/strings";

const selectConflicts = (state: WorkspaceState) => selectSyncStatus(state).conflicts;

/**
 * Opens it in `host`, null without a conflict: per card its title, the fields changed on both
 * sides, "Keep mine" and "Keep theirs". Closing keeps theirs for every card still listed, since the
 * local values are held only until then; it closes itself once the list is empty.
 */
export function openConflictDialog(
  host: Element,
  store: WorkspaceStore,
  strings: ShellStrings,
  resolve: (id: CardId, keep: "mine" | "theirs") => void,
): Modal | null {
  const listed = () => selectConflicts(store.getState());
  if (listed().length === 0) return null;
  const titleId = dialogId("conflicts-title");
  const bodyId = dialogId("conflicts-body");
  const list = h("ul", { class: "mt-4 flex max-h-80 flex-col gap-2 overflow-y-auto" });
  const close = textButton(strings.close);
  const draw = () => {
    const focused = focusedIn(list) !== null;
    keepFocus(list, () =>
      list.replaceChildren(
        ...listed().map(({ id, title, fields }) => {
          const mine = textButton(strings.keepMine, "secondary", {
            [FOCUS_KEY_ATTR]: `mine:${id}`,
          });
          mine.addEventListener("click", () => resolve(id, "mine"));
          const theirs = textButton(strings.keepTheirs, "primary", {
            [FOCUS_KEY_ATTR]: `theirs:${id}`,
          });
          theirs.addEventListener("click", () => resolve(id, "theirs"));
          return h(
            "li",
            {
              "aria-label": title,
              class: "flex items-center gap-3 rounded-md border border-border p-3",
            },
            h(
              "div",
              { class: "min-w-0 flex-1" },
              h("div", { class: "truncate text-sm font-medium text-foreground" }, title),
              h(
                "div",
                { class: "truncate text-xs text-muted-foreground" },
                fill(strings.conflictFields, { fields: fields.join(", ") }),
              ),
            ),
            mine,
            theirs,
          );
        }),
      ),
    );
    if (focused && !focusedIn(list)) close.focus();
  };
  draw();
  const stop = watch(store, selectConflicts, (conflicts) => {
    if (conflicts.length > 0) draw();
    else modal.close();
  });
  const modal = openModal(host, {
    name: "conflicts",
    labelledBy: titleId,
    describedBy: bodyId,
    content: [
      h(
        "h2",
        { id: titleId, class: "text-lg font-semibold text-foreground" },
        strings.conflictTitle,
      ),
      h("p", { id: bodyId, class: "mt-2 text-sm text-muted-foreground" }, strings.conflictBody),
      list,
      h("div", { class: "mt-6 flex justify-end" }, close),
    ],
    onClose: () => {
      stop();
      for (const { id } of listed()) resolve(id, "theirs");
    },
  });
  close.addEventListener("click", modal.close);
  return modal;
}
