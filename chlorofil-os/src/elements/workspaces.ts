/**
 * The Web Components shell's "Manage workspaces…" dialog (spec 05-shell §1.2, decisions 108, 317,
 * 318; manageWorkspacesController.ts): the tenant picker, the tabs Workspaces and Members, and one
 * row per workspace. The title form replaces "New workspace…" while it is open and takes focus;
 * Cancel brings the button back with focus.
 */
import type { WorkspacesHandle } from "@/core";
import { cn } from "@/lib/cn";
import {
  buttonBase,
  buttonVariant,
  dialogTab,
  dialogTabActive,
  dialogTabList,
  fieldInput,
  rootTypeSelect,
  workspaceActiveBadge,
  workspaceRow,
  workspaceRowDelete,
  workspaceRowName,
  workspaceRowRename,
} from "@/shell-common/classes";
import type { ShellContext, Stop } from "@/shell-common/controller";
import { confirmDialog, dialogId, openModal, textButton } from "@/shell-common/dialog";
import { h, iconElement, type IconResolver, selectOf } from "@/shell-common/dom";
import {
  createManageWorkspacesController,
  MANAGE_TABS,
  type ManageWorkspacesSnapshot,
} from "@/shell-common/manageWorkspacesController";
import { fill } from "@/shell-common/strings";
import { newWorkspaceArgs, rootTypeChoices, type WorkspaceRow } from "@/shell-common/workspaces";
import { drawController } from "./drawController";
import { membersPanel, tenantPicker } from "./tenancy";

/** Opens the dialog in `host`; `create` shows the new workspace's title field first. */
export function openManageWorkspaces(
  host: Element,
  handle: WorkspacesHandle,
  context: ShellContext,
  create: boolean,
  resolver: IconResolver | undefined,
): void {
  const { registry, config } = context;
  const { strings } = config;
  const manage = createManageWorkspacesController(context, {
    workspaces: handle,
    create,
    close: () => modal.close(),
  });
  const titleId = dialogId("workspaces-title");
  const list = h("ul", { class: "flex max-h-80 flex-col gap-2 overflow-y-auto" });
  const titleField = h("input", {
    type: "text",
    class: fieldInput,
    "aria-label": strings.newWorkspacePlaceholder,
    placeholder: strings.newWorkspacePlaceholder,
  });
  const cancel = textButton(strings.cancel, "ghost");
  const rootTypes = rootTypeChoices(handle, strings);
  const form = h(
    "form",
    { class: "mt-4 gap-2" },
    titleField,
    rootTypes
      ? selectOf(
          {
            name: "rootType",
            "data-new-workspace-root-type": "",
            class: rootTypeSelect,
            "aria-label": strings.newWorkspaceRootType,
          },
          rootTypes.options,
          rootTypes.value,
        )
      : null,
    textButton(strings.addWorkspace, "primary", { type: "submit" }),
    cancel,
  );
  const newButton = textButton(
    strings.newWorkspace,
    "secondary",
    {},
    "inline-flex shrink-0 items-center gap-1.5",
  );
  newButton.prepend(iconElement({ name: "plus" }, resolver, 16));
  const close = textButton(strings.close);

  const askDelete = (row: WorkspaceRow) => {
    if (row.deleteReason !== null) return;
    manage.askDelete(row);
    confirmDialog(
      host,
      {
        title: strings.deleteWorkspace,
        message: fill(strings.deleteWorkspaceConfirm, { title: row.title }),
        confirmLabel: strings.deleteWorkspace,
      },
      {
        name: "delete-workspace",
        cancelLabel: strings.cancel,
        destructive: true,
        onConfirm: manage.confirmDelete,
        onCancel: manage.cancelDelete,
      },
    );
  };
  const renameField = (title: string) => {
    const field = h("input", {
      type: "text",
      class: fieldInput,
      "aria-label": strings.rename,
      value: title,
    });
    field.addEventListener("input", () => manage.setRename(field.value));
    field.addEventListener("blur", manage.saveRename);
    field.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== "Escape") return;
      event.preventDefault();
      if (event.key === "Enter") manage.saveRename();
      else manage.cancelRename();
    });
    return field;
  };
  const rowElement = (row: WorkspaceRow, field: HTMLInputElement | null) => {
    const name = h("button", { type: "button", class: workspaceRowName }, row.title);
    name.addEventListener("click", () => manage.open(row));
    const rename = textButton(strings.rename, "ghost", {}, workspaceRowRename);
    rename.hidden = field !== null;
    rename.addEventListener("click", () => manage.startRename(row));
    const remove = h(
      "button",
      {
        type: "button",
        "aria-label": strings.deleteWorkspace,
        title: row.deleteReason ?? strings.deleteWorkspace,
        "aria-disabled": row.deleteReason === null ? null : "true",
        "aria-description": row.deleteReason,
        class: cn(buttonBase, buttonVariant.ghost, workspaceRowDelete),
      },
      iconElement({ name: "trash-2" }, resolver, 16),
    );
    remove.addEventListener("click", () => askDelete(row));
    return h(
      "li",
      { "data-workspace-row": row.id, class: workspaceRow },
      h(
        "div",
        { class: "flex min-w-0 flex-1 items-center gap-2" },
        ...(field
          ? [field]
          : [
              name,
              row.active
                ? h("span", { class: workspaceActiveBadge }, strings.activeWorkspaceBadge)
                : null,
              row.pending
                ? h("span", { class: "text-xs text-muted-foreground" }, strings.workspacePending)
                : null,
            ]),
      ),
      h("div", { class: "flex shrink-0 items-center gap-1" }, rename, remove),
    );
  };
  let drawnRows = "";
  /** Draws the rows; an open rename field stays, drawn over once it ends. */
  const drawRows = ({ rows, editing }: ManageWorkspacesSnapshot) => {
    const key = JSON.stringify(editing ? editing.id : rows);
    if (key === drawnRows) return;
    drawnRows = key;
    const field = editing ? renameField(editing.title) : null;
    list.replaceChildren(
      ...rows.map((row) => rowElement(row, row.id === editing?.id ? field : null)),
    );
    field?.focus();
    field?.select();
  };

  const picker = tenantPicker(handle, registry, strings);
  picker.element.classList.add("mt-4");
  const listBox = h("div", {}, list);
  const panelId = dialogId("workspaces-panel");
  const members = h("div", {
    role: "tabpanel",
    id: panelId,
    "aria-labelledby": `${panelId}-members`,
  });
  let stopMembers: Stop | undefined;
  const tabs = MANAGE_TABS.map((key) => {
    const tab = h(
      "button",
      {
        type: "button",
        role: "tab",
        id: `${panelId}-${key}`,
        "data-workspaces-tab": key,
        "aria-controls": panelId,
      },
      key === "workspaces" ? strings.workspacesTab : strings.membersTab,
    );
    tab.addEventListener("click", () => {
      manage.cancelCreate();
      manage.selectTab(key);
    });
    return tab;
  });
  const tabList = h("div", { role: "tablist" });
  const draw = (view: ManageWorkspacesSnapshot) => {
    const { rows, editing, creating, onMembers } = view;
    if (editing && !rows.some((row) => row.id === editing.id)) {
      manage.cancelRename();
      return;
    }
    if (!view.tabs && view.tab !== "workspaces") {
      manage.selectTab("workspaces");
      return;
    }
    tabList.hidden = !view.tabs;
    tabList.className = view.tabs ? dialogTabList : "hidden";
    if (view.tabs !== tabList.hasChildNodes()) tabList.replaceChildren(...(view.tabs ? tabs : []));
    for (const [i, tab] of tabs.entries()) {
      const on = MANAGE_TABS[i] === view.tab;
      tab.setAttribute("aria-selected", String(on));
      tab.className = cn(dialogTab, on && dialogTabActive);
    }
    if (onMembers && !stopMembers) {
      const panel = membersPanel(handle, registry, strings);
      members.replaceChildren(panel.element);
      stopMembers = panel.stop;
    }
    members.hidden = !onMembers;
    members.className = cn("mt-4", !onMembers && "hidden");
    listBox.className = cn("mt-4", onMembers && "hidden");
    const adding = creating && !onMembers;
    form.classList.toggle("flex", adding);
    form.classList.toggle("hidden", !adding);
    newButton.hidden = adding || onMembers;
    newButton.classList.toggle("hidden", newButton.hidden);
    drawRows(view);
  };

  const stop = drawController(manage, draw);
  const modal = openModal(host, {
    name: "workspaces",
    labelledBy: titleId,
    className: "max-w-lg",
    ...(create ? { initialFocus: titleField } : {}),
    content: [
      h(
        "div",
        { class: "flex items-center justify-between gap-2" },
        h(
          "h2",
          { id: titleId, class: "text-lg font-semibold text-foreground" },
          strings.manageWorkspacesTitle,
        ),
        newButton,
      ),
      picker.element,
      tabList,
      members,
      form,
      listBox,
      h("div", { class: "mt-6 flex justify-end" }, close),
    ],
    onClose: () => {
      stop();
      picker.stop();
      stopMembers?.();
    },
  });
  newButton.addEventListener("click", () => {
    manage.startCreate();
    titleField.focus();
  });
  cancel.addEventListener("click", () => {
    titleField.value = "";
    manage.cancelCreate();
    newButton.focus();
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    manage.submitCreate(newWorkspaceArgs(titleField.value, form));
  });
  close.addEventListener("click", modal.close);
}
