/**
 * The card dialogs of the Web Components shell, in vanilla DOM on shell-common's rules, as the
 * React shell's: Settings (spec 05-shell §4.4: the fixed rows of shell-common/settings.ts, then the
 * type's `views.settings` mounted with a full context) and the copy-link fallback when the
 * clipboard is unavailable (spec 06-persistence-sync §9.3).
 */
import {
  type BlobAccess,
  type CardId,
  type CommandRegistry,
  getCardType,
  messageOf,
  selectNode,
  type WorkspaceStore,
} from "@/core";
import { copyText } from "@/core/browser/history";
import { cn } from "@/lib/cn";
import { fieldInput } from "@/shell-common/classes";
import { settingsRows, settingsTitle } from "@/shell-common/settings";
import type { ShellConfig, ShellStrings } from "@/shell-common/strings";
import { loadView, mountCardView } from "@/shell-common/viewMount";
import { wordedViewsOf } from "@/shell-common/wordedViews";
import { dialogId, type Modal, openModal, textButton } from "@/shell-common/dialog";
import { h, iconButton, type IconResolver } from "@/shell-common/dom";
import { fieldsFormInto } from "./fields";

/** What the card dialogs work with. */
export interface CardDialogSources {
  readonly store: WorkspaceStore;
  readonly registry: CommandRegistry;
  readonly config: ShellConfig;
  /** The file views' `ctx.blobs` (decision 164), while the mount has a backend. */
  readonly blobs?: BlobAccess | undefined;
  readonly iconResolver: IconResolver | undefined;
}

/**
 * Mounts the type's Settings view of card `id` (its worded one, if any) into `box` with a full
 * context (spec 03-views §1); a view that fails shows its message. Returns the unmount.
 */
function mountSettingsView(
  { store, registry, config, blobs }: CardDialogSources,
  id: CardId,
  box: HTMLElement,
): () => void {
  const node = selectNode(store.getState().tree, id);
  const def = node && getCardType(node.type);
  const lazy = def && (wordedViewsOf(def)?.(config.strings).settings ?? def.views.settings);
  if (!lazy) return () => undefined;
  let live = true;
  let stop = (): void => undefined;
  const fail = (error: unknown) => {
    stop();
    box.replaceChildren(
      h("p", { role: "alert", class: "text-sm text-destructive" }, messageOf(error)),
    );
  };
  void loadView(lazy).then(
    (view) => {
      if (!live) return;
      stop = mountCardView({
        host: {
          store,
          registry,
          dev: import.meta.env.DEV,
          ...(blobs ? { blobs } : {}),
          mountLayout: () => ({ unmount: () => undefined }),
          mountChildIcons: () => ({ unmount: () => undefined }),
        },
        id,
        size: "full",
        view,
        box,
        className: "flex flex-col",
        onError: fail,
      });
    },
    (error: unknown) => {
      if (live) fail(error);
    },
  );
  return () => {
    live = false;
    stop();
  };
}

/**
 * The Settings dialog of card `id` (spec 05-shell §4.4), opened by `ui.settings.open`: the fixed
 * rows (the UUID with a copy button), the runtime-field form while a schema applies (spec 03-views
 * §3.4), then the type's `views.settings` if it has one. Closes on Escape, the backdrop or Close;
 * focus returns to where it was (the card menu's opener).
 */
export function openSettingsDialog(
  host: Element,
  sources: CardDialogSources,
  id: CardId,
): Modal | null {
  const { store, config, iconResolver } = sources;
  const { strings } = config;
  const tree = store.getState().tree;
  const node = selectNode(tree, id);
  if (!node) return null;
  const titleId = dialogId("settings-title");
  const rows = settingsRows(config, tree, node);
  const list = h("dl", {
    class: "mt-4 grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2 text-sm",
  });
  for (const { row, label, value } of rows) {
    list.append(h("dt", { class: "text-muted-foreground" }, label));
    if (row !== "uuid") {
      list.append(h("dd", { class: "min-w-0 break-words text-foreground" }, value));
      continue;
    }
    const copy = iconButton(
      {
        icon: "copy",
        label: strings.copyId,
        size: "xs",
        className: "shrink-0",
        onClick: () =>
          void copyText(node.id).then((ok) => {
            if (!ok) return;
            copy.setLabel(strings.idCopied, "check");
            setTimeout(() => copy.setLabel(strings.copyId, "copy"), 2000);
          }),
      },
      iconResolver,
    );
    list.append(
      h(
        "dd",
        { class: "flex min-w-0 items-center gap-1" },
        h(
          "span",
          {
            "data-settings-uuid": "",
            title: node.id,
            class: "min-w-0 truncate font-mono text-xs text-foreground",
          },
          node.id,
        ),
        copy.element,
      ),
    );
  }
  const def = getCardType(node.type);
  const viewBox = def?.views.settings
    ? h("div", { "data-chlorofil-card": node.id, class: "mt-4 flex flex-col" })
    : null;
  const close = textButton(strings.close);
  let stopView = (): void => undefined;
  const fieldsBox = h("div", { class: "mt-4 empty:hidden" });
  const fields = fieldsFormInto(fieldsBox, node.id, store, sources.registry, config);
  const modal = openModal(host, {
    name: "settings",
    labelledBy: titleId,
    initialFocus: close,
    content: [
      h("h2", { id: titleId, class: "text-lg font-semibold text-foreground" }, settingsTitle(node)),
      ...(rows.length > 0 ? [list] : []),
      fieldsBox,
      ...(viewBox ? [viewBox] : []),
      h("div", { class: "mt-6 flex justify-end" }, close),
    ],
    onClose: () => {
      stopView();
      fields.unmount();
    },
  });
  if (viewBox) stopView = mountSettingsView(sources, node.id, viewBox);
  close.addEventListener("click", modal.close);
  return modal;
}

/**
 * The clipboard API is unavailable (e.g. a plain-http origin): the link, selected, to copy by hand.
 */
export function openShareFallback(host: Element, strings: ShellStrings, url: string): Modal {
  const titleId = dialogId("copy-link-title");
  const noteId = dialogId("copy-link-note");
  const input = h("input", {
    readonly: true,
    "aria-label": strings.linkLabel,
    class: cn(fieldInput, "mt-3 w-full font-mono"),
  });
  input.value = url;
  input.addEventListener("focus", () => input.select());
  const close = textButton(strings.close);
  const modal = openModal(host, {
    name: "copy-link",
    labelledBy: titleId,
    describedBy: noteId,
    initialFocus: input,
    content: [
      h(
        "h2",
        { id: titleId, class: "text-lg font-semibold text-foreground" },
        strings.copyLinkTitle,
      ),
      input,
      h("p", { id: noteId, class: "mt-2 text-sm text-muted-foreground" }, strings.linkNote),
      h("div", { class: "mt-6 flex justify-end" }, close),
    ],
  });
  input.select();
  close.addEventListener("click", modal.close);
  return modal;
}
