/**
 * The Web Components shell's "Manage workspaces…" dialog (spec 05-shell §1.2, decision 108
 * (f)), as the React shell's: one row per workspace (shell-common/workspaces.ts `workspaceRows`) to
 * open, rename and delete it, and "New workspace…" with a title field. Every action is a
 * `workspace.directory.*` registry call with caller `ui`; Delete asks first and is disabled with
 * the tool's reason on the last workspace. The rows follow the directory while the dialog is open.
 * The title form replaces the "New workspace…" button while it is open and takes focus; Cancel
 * brings the button back with focus. Rows and buttons take shell-common's classes as the React
 * dialog: a ghost Rename, a trash icon button named "Delete workspace", the form's submit Add
 * `primary` (DS §2.9: a form's commit action). With more than one tenant the tenant picker heads
 * it (decision 317); while member writes are offered the tabs Workspaces and Members split it
 * (decision 318, elements/tenancy.ts).
 */
import { type CommandRegistry, watch, type WorkspaceId, type WorkspacesHandle } from "@/core";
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
import { fill, type ShellStrings } from "@/shell-common/strings";
import { newWorkspaceArgs, rootTypeChoices, workspaceRows } from "@/shell-common/workspaces";
import { confirmDialog, dialogId, openModal, textButton } from "@/shell-common/dialog";
import { h, iconElement, type IconResolver } from "@/shell-common/dom";
import { membersOffered } from "@/shell-common/tenancy";
import { membersPanel, tenantPicker } from "./tenancy";

/** Opens the dialog in `host`; `create` shows the new workspace's title field first. */
export function openManageWorkspaces(
  host: Element,
  handle: WorkspacesHandle,
  registry: CommandRegistry,
  strings: ShellStrings,
  create: boolean,
  resolver: IconResolver | undefined,
): void {
  const call = (tool: string, args: Record<string, string>) =>
    void registry.callTool(tool, args, "ui");
  const titleId = dialogId("workspaces-title");
  const list = h("ul", { class: "flex max-h-80 flex-col gap-2 overflow-y-auto" });
  const titleField = h("input", {
    type: "text",
    class: fieldInput,
    "aria-label": strings.newWorkspacePlaceholder,
    placeholder: strings.newWorkspacePlaceholder,
  });
  const add = textButton(strings.addWorkspace, "primary", { type: "submit" });
  const cancel = textButton(strings.cancel, "ghost");
  const rootTypes = rootTypeChoices(handle, strings);
  const typeField = rootTypes
    ? h(
        "select",
        {
          name: "rootType",
          "data-new-workspace-root-type": "",
          class: rootTypeSelect,
          "aria-label": strings.newWorkspaceRootType,
        },
        ...rootTypes.options.map((type) => h("option", { value: type.value }, type.label)),
      )
    : null;
  if (typeField && rootTypes) typeField.value = rootTypes.value;
  const form = h("form", { class: "mt-4 gap-2" }, titleField, typeField, add, cancel);
  const newButton = textButton(
    strings.newWorkspace,
    "secondary",
    {},
    "inline-flex shrink-0 items-center gap-1.5",
  );
  newButton.prepend(iconElement({ name: "plus" }, resolver, 16));
  const showForm = (open: boolean) => {
    form.classList.toggle("flex", open);
    form.classList.toggle("hidden", !open);
    newButton.hidden = open;
    newButton.classList.toggle("hidden", open);
  };
  showForm(create);
  const close = textButton(strings.close);

  let renaming: { readonly id: WorkspaceId; readonly drop: () => void } | null = null;
  /** Draws the rows; an open rename field stays, drawn over once it ends or its workspace is gone. */
  const draw = () => {
    const open = renaming;
    if (open) {
      if (handle.root.getState().directory.some((entry) => entry.id === open.id)) return;
      open.drop();
    }
    list.replaceChildren(
      ...workspaceRows(handle, registry, strings).map((row) => {
        const name = h("button", { type: "button", class: workspaceRowName }, row.title);
        name.addEventListener("click", () => {
          if (!row.active) call("workspace.directory.open", { workspaceId: row.id });
          modal.close();
        });
        const rename = textButton(strings.rename, "ghost", {}, workspaceRowRename);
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
        const label = h("div", { class: "flex min-w-0 flex-1 items-center gap-2" }, name);
        if (row.active) {
          label.append(h("span", { class: workspaceActiveBadge }, strings.activeWorkspaceBadge));
        }
        if (row.pending) {
          label.append(
            h("span", { class: "text-xs text-muted-foreground" }, strings.workspacePending),
          );
        }
        rename.addEventListener("click", () => {
          const field = h("input", {
            type: "text",
            class: fieldInput,
            "aria-label": strings.rename,
            value: row.title,
          });
          let done = false;
          const drop = () => {
            done = true;
            renaming = null;
          };
          const finish = (save: boolean) => {
            if (done) return;
            drop();
            const title = field.value.trim();
            if (save && title && title !== row.title) {
              call("workspace.directory.rename", { workspaceId: row.id, title });
            }
            draw();
          };
          field.addEventListener("keydown", (event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              finish(true);
            } else if (event.key === "Escape") {
              event.preventDefault();
              finish(false);
            }
          });
          field.addEventListener("blur", () => finish(true));
          label.replaceChildren(field);
          rename.hidden = true;
          renaming = { id: row.id, drop };
          field.focus();
          field.select();
        });
        remove.addEventListener("click", () => {
          if (row.deleteReason !== null) return;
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
              onConfirm: () => call("workspace.directory.delete", { workspaceId: row.id }),
            },
          );
        });
        return h(
          "li",
          {
            "data-workspace-row": row.id,
            class: workspaceRow,
          },
          label,
          h("div", { class: "flex shrink-0 items-center gap-1" }, rename, remove),
        );
      }),
    );
  };

  const picker = tenantPicker(handle, registry, strings);
  picker.element.classList.add("mt-4");
  const listBox = h("div", { class: "mt-4" }, list);
  let stopMembers: (() => void) | null = null;
  const panelId = dialogId("workspaces-panel");
  const members = h("div", { role: "tabpanel", id: panelId, class: "mt-4 hidden" });
  members.hidden = true;
  const tabs = (["workspaces", "members"] as const).map((key) =>
    h(
      "button",
      {
        type: "button",
        role: "tab",
        id: `${panelId}-${key}`,
        "data-workspaces-tab": key,
        "aria-controls": panelId,
        "aria-selected": key === "workspaces" ? "true" : "false",
        class: cn(dialogTab, key === "workspaces" && dialogTabActive),
      },
      key === "workspaces" ? strings.workspacesTab : strings.membersTab,
    ),
  );
  const select = (key: "workspaces" | "members") => {
    for (const tab of tabs) {
      const on = tab.getAttribute("data-workspaces-tab") === key;
      tab.setAttribute("aria-selected", on ? "true" : "false");
      tab.className = cn(dialogTab, on && dialogTabActive);
    }
    const showMembers = key === "members";
    members.hidden = !showMembers;
    members.classList.toggle("hidden", !showMembers);
    members.setAttribute("aria-labelledby", `${panelId}-members`);
    listBox.classList.toggle("hidden", showMembers);
    if (showMembers) {
      showForm(false);
      newButton.hidden = true;
      newButton.classList.add("hidden");
      if (!stopMembers) {
        const panel = membersPanel(handle, registry, strings);
        members.replaceChildren(panel.element);
        stopMembers = panel.stop;
      }
    } else {
      showForm(false);
    }
  };
  for (const tab of tabs) {
    tab.addEventListener("click", () =>
      select(tab.getAttribute("data-workspaces-tab") === "members" ? "members" : "workspaces"),
    );
  }
  const tabList = h("div", { role: "tablist" });
  /** The tabs only while member writes are offered; without them the Workspaces tab shows. */
  const offerMembers = () => {
    const offered = membersOffered(registry);
    tabList.hidden = !offered;
    tabList.className = offered ? dialogTabList : "hidden";
    if (offered !== tabList.hasChildNodes()) tabList.replaceChildren(...(offered ? tabs : []));
    if (!offered && !members.hidden) select("workspaces");
  };
  offerMembers();
  const offTools = registry.onListChanged(offerMembers);
  const offRoot = handle.root.subscribe(offerMembers);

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
      offTools();
      offRoot();
    },
  });
  const stop = watch(handle.root, (state) => state.directory, draw);
  draw();
  newButton.addEventListener("click", () => {
    showForm(true);
    titleField.focus();
  });
  cancel.addEventListener("click", () => {
    titleField.value = "";
    showForm(false);
    newButton.focus();
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const args = newWorkspaceArgs(titleField.value, form);
    void registry.callTool("workspace.directory.create", args, "ui");
    modal.close();
  });
  close.addEventListener("click", modal.close);
}
