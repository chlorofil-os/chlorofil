import { type CSSProperties, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { selectNode, selectTrashItems, type WorkspaceState } from "@/core";
import type { CardActions } from "@/components/cardActions";
import { CardMenu } from "@/components/CardMenu";
import { MovePicker } from "@/components/MovePicker";
import { useValueChange } from "@/components/hooks";
import {
  useControllerSnapshot,
  useControllerStart,
  useShellLayout,
  useToolList,
  useValueSelect,
  useWorkspace,
} from "@/bindings/react";
import { nothingFocused } from "@/lib/dom";
import { focusStageHeading } from "@/shell-common/stageHeading";
import { EmptyTenantDialog } from "./Tenancy";
import { dragStyleOf, numberShown, type ShellOptions } from "@/shell-common/strings";
import { shellRoot } from "@/shell-common/classes";
import { HistoryDialog } from "./HistoryDialog";
import { InboxDialog } from "./Inbox";
import { NotificationSettings } from "./NotificationSettings";
import { ReorderLine } from "./ReorderLine";
import { ToastStack } from "./ToastStack";
import { CardSettings } from "./CardSettings";
import { ConflictDialog } from "./ConflictDialog";
import { startControllers } from "@/shell-common/controller";
import type { ShellModel } from "@/shell-common/shellModel";
import {
  DeleteDialog,
  EmptyTrashDialog,
  ImportDialog,
  NoticeDialog,
  ShareFallbackDialog,
} from "./dialogs";
import { ShellModelContext } from "@/state/shellModel";
import { LayoutBody } from "./layouts";
import { QuickSwitcher } from "./QuickSwitcher";
import { ShareDialog } from "./ShareDialog";
import { ToolConfirmDialog } from "./ToolConfirmDialog";
import { WORKSPACE_MENU_BUTTON_ATTR } from "@/shell-common/workspaceMenuEntries";

const selectTrashItemsOf = (state: WorkspaceState) => selectTrashItems(state.tree);
const itself = <T,>(value: T) => value;

/**
 * The React shell (spec 05-shell §1.2, 09-architecture §5) on its model: starts the controllers and
 * renders the layout body, the menus and the dialogs. The body waits until the `ui` tools are
 * registered, so no control paints disabled. The theme and the URL's focus are set before the first
 * paint; the controllers start after it.
 */
export function Shell({ shell, chrome }: { shell: ShellModel; chrome: ShellOptions["chrome"] }) {
  const { context, dialogs, share } = shell;
  const { store, layout, config } = context;
  const { strings } = config;
  const shellLayout = useShellLayout(layout);
  const [dragStyle] = useState(() => dragStyleOf(chrome) as CSSProperties);
  const rootRef = useRef<HTMLDivElement>(null);
  const open = useControllerSnapshot(dialogs);
  const { api: notifications, model: inbox } = useControllerSnapshot(shell.inbox);
  const openMenu = useControllerSnapshot(shell.cardMenu).request;
  const announcement = useControllerSnapshot(shell.announcer).text;
  const toolsReady = useControllerSnapshot(shell.shellTools).ready;
  const [bodyShown, setBodyShown] = useState(false);
  if (toolsReady && !bodyShown) setBodyShown(true);

  const capsVersion = useValueSelect(shell.capsVersion, itself);
  useControllerStart(shell.shellTools, { layout: true, restartOn: capsVersion });
  useLayoutEffect(() => (rootRef.current ? shell.start(rootRef.current) : undefined), [shell]);
  useEffect(
    () =>
      startControllers([
        shell.inbox,
        shell.panel,
        shell.dock,
        ...(shell.bottomDock ? [shell.bottomDock] : []),
        shell.stage,
        shell.switcher,
        shell.cardMenu,
        shell.actions,
        shell.dialogs,
        shell.toasts,
        shell.announcer,
        shell.drag,
        shell.keys,
      ]),
    [shell],
  );

  useValueChange(shellLayout, () => {
    if (!nothingFocused()) return;
    rootRef.current?.querySelector<HTMLElement>(`[${WORKSPACE_MENU_BUTTON_ATTR}]`)?.focus();
  });

  const uiTools = useToolList("ui");
  const actions = useMemo<CardActions>(
    () => ({ ...shell.actions }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- uiTools: tools came or went
    [shell, uiTools],
  );
  const trashItems = useWorkspace(selectTrashItemsOf);
  const model = useMemo(
    () => ({
      layout,
      actions,
      panel: shell.panel,
      stage: shell.stage,
      dock: shell.dock,
      bottomDock: shell.bottomDock,
      inbox,
      onConflicts: dialogs.showConflicts,
    }),
    [shell, layout, actions, inbox, dialogs],
  );

  return (
    <div
      ref={rootRef}
      data-chlorofil-workspace=""
      data-shell-layout={shellLayout}
      className={shellRoot[shellLayout]}
      style={dragStyle}
    >
      {bodyShown && (
        <ShellModelContext.Provider value={model}>
          <LayoutBody shellLayout={shellLayout} />
        </ShellModelContext.Provider>
      )}
      {openMenu ? (
        <CardMenu
          request={openMenu}
          actions={actions}
          onClose={shell.cardMenu.close}
          fallbackFocus={focusStageHeading}
        />
      ) : null}
      {open.settings ? (
        <CardSettings
          cardId={open.settings}
          config={config}
          onClose={() => dialogs.close("settings")}
        />
      ) : null}
      {open.history ? (
        <HistoryDialog
          shell={context}
          cardId={open.history}
          onClose={() => dialogs.close("history")}
        />
      ) : null}
      {open.picker ? (
        <MovePicker
          key={open.picker.key}
          shell={context}
          request={open.picker}
          onClose={() => dialogs.close("picker")}
        />
      ) : null}
      <QuickSwitcher controller={shell.switcher} strings={strings} />

      <div aria-live="polite" className="sr-only">
        {announcement}
      </div>
      <ToastStack controller={shell.toasts} strings={strings} />
      <ReorderLine drag={shell.drag} />
      {inbox ? (
        <InboxDialog
          open={open.sheet === "inbox"}
          inbox={inbox}
          controller={shell.inbox}
          strings={strings}
          onClose={() => dialogs.close("sheet", "inbox")}
        />
      ) : null}
      {notifications && open.sheet === "notifications" ? (
        <NotificationSettings
          shell={context}
          api={notifications}
          seenKinds={inbox?.get().items.map((n) => n.kind) ?? []}
          onClose={() => dialogs.close("sheet", "notifications")}
        />
      ) : null}

      <DeleteDialog
        pending={open.delete}
        strings={strings}
        onCancel={() => dialogs.close("delete")}
        onConfirm={dialogs.confirmDelete}
      />
      <EmptyTrashDialog
        open={open.emptyTrash}
        n={trashItems.length}
        links={trashItems.reduce((sum, item) => sum + item.refs, 0)}
        strings={strings}
        onCancel={() => dialogs.close("emptyTrash")}
        onConfirm={dialogs.confirmEmptyTrash}
      />
      <ImportDialog
        pending={open.import}
        strings={strings}
        onCancel={() => dialogs.close("import")}
        onConfirm={(into) => {
          if (open.import) dialogs.confirmImport(open.import, into);
        }}
      />
      <NoticeDialog
        title={strings.importFailed}
        message={open.importError}
        closeLabel={strings.close}
        onClose={() => dialogs.close("importError")}
      />
      <ShareFallbackDialog
        url={open.shareFallback}
        strings={strings}
        onClose={() => dialogs.close("shareFallback")}
      />
      {open.share && share ? (
        <ShareDialog
          key={open.share}
          shell={context}
          share={share}
          cardId={open.share}
          onClose={() => dialogs.close("share")}
        />
      ) : null}
      <ConflictDialog
        open={open.conflicts}
        strings={strings}
        onClose={() => dialogs.close("conflicts")}
      />
      <ToolConfirmDialog
        request={open.confirm}
        strings={strings}
        showNumber={(id) => {
          const node = selectNode(store.getState().tree, id);
          return !!node && numberShown(config, node);
        }}
        onClose={dialogs.answerConfirm}
      />
      <EmptyTenantDialog strings={strings} />
    </div>
  );
}
