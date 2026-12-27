/**
 * The Web Components shell's tenant and member UI (spec 05-shell §1.3, decisions 317–319), as the
 * React shell's (shell/Tenancy.tsx): the tenant picker, the Members tab drawn from shell-common's
 * `createMembersController`, and the empty state, a modal dialog that does not close while the
 * active tenant has no workspace. Every action is a registry call with caller `ui`.
 */
import { type CommandRegistry, watch, type WorkspacesHandle } from "@/core";
import { cn } from "@/lib/cn";
import {
  buttonBase,
  buttonVariant,
  fieldInput,
  memberEmail,
  memberError,
  memberRoleSelect,
  tenantPickerSelect,
  workspaceActiveBadge,
  workspaceRow,
} from "@/shell-common/classes";
import { dialogId, type Modal, openModal, textButton } from "@/shell-common/dialog";
import { h } from "@/shell-common/dom";
import { fill, type ShellStrings } from "@/shell-common/strings";
import {
  createMembersController,
  createWorkspace,
  emptyTenantView,
  type MembersScope,
  type MembersSnapshot,
  pickTenant,
  tenantChoices,
} from "@/shell-common/tenancy";

/** A `select` of `options`, `value` chosen. */
function selectOf(
  attrs: Readonly<Record<string, string>>,
  options: readonly { readonly value: string; readonly label: string }[],
  value: string,
  className: string,
): HTMLSelectElement {
  const select = h(
    "select",
    { ...attrs, class: className },
    ...options.map((o) => h("option", { value: o.value }, o.label)),
  );
  select.value = value;
  return select;
}

/**
 * The tenant picker (decision 317): a labelled `select` following the tenants, a choice a
 * `workspace.tenant.open` call, hidden with one tenant. Returns the element and its stop.
 */
export function tenantPicker(
  handle: WorkspacesHandle,
  registry: CommandRegistry,
  strings: ShellStrings,
): { readonly element: HTMLElement; readonly stop: () => void } {
  const element = h("label", { class: "flex items-center gap-2 text-sm text-muted-foreground" });
  const draw = () => {
    const tenants = tenantChoices(handle.root.getState());
    element.hidden = !tenants;
    element.classList.toggle("hidden", !tenants);
    if (!tenants) {
      element.replaceChildren();
      return;
    }
    const select = selectOf(
      { "data-tenant-picker": "" },
      tenants.map((t) => ({ value: t.id, label: t.label })),
      tenants.find((t) => t.checked)?.id ?? "",
      tenantPickerSelect,
    );
    select.addEventListener("change", () => void pickTenant(registry, handle.root, select));
    element.replaceChildren(strings.tenantPicker, select);
  };
  draw();
  const stop = watch(
    handle.root,
    (s) => `${s.activeTenant}\n${s.tenants.map((t) => `${t.id}:${t.name}`).join(",")}`,
    draw,
  );
  return { element, stop };
}

/**
 * The Members tab's panel (decision 318): the scope select (tenant admins), one row per member
 * (name, "You", email, role select, Remove), the inline refusal and the invite form. Returns the
 * element and its stop.
 */
export function membersPanel(
  handle: WorkspacesHandle,
  registry: CommandRegistry,
  strings: ShellStrings,
): { readonly element: HTMLElement; readonly stop: () => void } {
  const controller = createMembersController(registry, handle.root, strings);
  const element = h("div", { class: "flex flex-col gap-3" });
  const email = h("input", {
    type: "email",
    class: cn(fieldInput, "min-w-0 flex-1"),
    "aria-label": strings.memberInviteEmail,
    placeholder: strings.memberInviteEmail,
  });
  let inviteRole: string | null = null;
  const draw = (view: MembersSnapshot) => {
    element.setAttribute("data-members-panel", view.scope);
    const parts: Node[] = [];
    if (view.scopes.length > 0) {
      const scope = selectOf(
        { "data-member-scope": "" },
        view.scopes,
        view.scope,
        tenantPickerSelect,
      );
      scope.addEventListener("change", () => controller.setScope(scope.value as MembersScope));
      parts.push(
        h(
          "label",
          { class: "flex items-center gap-2 text-sm text-muted-foreground" },
          strings.membersScope,
          scope,
        ),
      );
    }
    if (view.error) {
      parts.push(
        h("p", { role: "alert", "data-member-error": "", class: memberError }, view.error),
      );
    }
    const list = h("ul", {
      class: "flex max-h-72 flex-col gap-2 overflow-y-auto",
      "aria-busy": view.loading ? "true" : "false",
    });
    if (view.rows.length === 0) {
      list.append(
        h(
          "li",
          { class: "text-sm text-muted-foreground" },
          view.loading ? strings.membersLoading : strings.membersEmpty,
        ),
      );
    }
    for (const row of view.rows) {
      const role = selectOf(
        {
          "data-member-role": "",
          "aria-label": fill(strings.memberRoleOf, { name: row.name }),
          ...(row.lockedReason === null ? {} : { title: row.lockedReason }),
        },
        view.roles,
        row.role,
        memberRoleSelect,
      );
      role.disabled = row.lockedReason !== null;
      role.addEventListener("change", () => void controller.setRole(row.id, role.value));
      const remove = h(
        "button",
        {
          type: "button",
          "data-member-remove": "",
          "aria-label": fill(strings.memberRemoveOf, { name: row.name }),
          title: row.lockedReason ?? strings.memberRemove,
          "aria-disabled": row.lockedReason === null ? null : "true",
          "aria-description": row.lockedReason,
          class: cn(buttonBase, buttonVariant.ghost, "h-8 px-2 text-xs"),
        },
        strings.memberRemove,
      );
      remove.addEventListener("click", () => {
        if (row.lockedReason === null) void controller.remove(row.id);
      });
      list.append(
        h(
          "li",
          { "data-member-row": row.id, class: workspaceRow },
          h(
            "div",
            { class: "flex min-w-0 flex-1 flex-col" },
            h(
              "span",
              { class: "flex min-w-0 items-center gap-2" },
              h("span", { class: "min-w-0 truncate font-medium text-foreground" }, row.name),
              row.you ? h("span", { class: workspaceActiveBadge }, strings.membersYou) : null,
            ),
            row.email ? h("span", { class: memberEmail }, row.email) : null,
          ),
          h("div", { class: "flex shrink-0 items-center gap-1" }, role, remove),
        ),
      );
    }
    parts.push(list);
    if (view.editable) {
      const current =
        inviteRole && view.roles.some((r) => r.value === inviteRole)
          ? inviteRole
          : (view.roles[0]?.value ?? "");
      const roleSelect = selectOf(
        { "aria-label": strings.memberInviteRole },
        view.roles,
        current,
        memberRoleSelect,
      );
      roleSelect.addEventListener("change", () => {
        inviteRole = roleSelect.value;
      });
      const form = h(
        "form",
        { "data-member-invite": "", class: "flex gap-2" },
        email,
        roleSelect,
        textButton(strings.memberInvite, "primary", { type: "submit" }),
      );
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        if (!email.value.trim()) return;
        void controller.invite(email.value, roleSelect.value).then((done) => {
          if (done) email.value = "";
        });
      });
      parts.push(form);
    }
    const focused = (email.getRootNode() as Document | ShadowRoot).activeElement === email;
    element.replaceChildren(...parts);
    if (focused) email.focus();
  };
  draw(controller.snapshot());
  const offView = controller.subscribe(() => draw(controller.snapshot()));
  const stopController = controller.start();
  return {
    element,
    stop: () => {
      offView();
      stopController();
    },
  };
}

/**
 * The empty state (decision 319): while the active tenant has no workspace, a modal dialog in
 * `host` that does not close, with its title and text, the tenant picker and a title field with
 * New workspace (`workspace.directory.create`); it closes once a workspace is active. Returns the
 * stop.
 */
export function followEmptyTenant(
  host: Element,
  handle: WorkspacesHandle,
  registry: CommandRegistry,
  strings: ShellStrings,
): () => void {
  let modal: Modal | null = null;
  let stopPicker: (() => void) | null = null;
  let shown: {
    readonly heading: HTMLElement;
    readonly body: HTMLElement;
    readonly frame: HTMLElement;
  } | null = null;
  const sync = () => {
    const view = emptyTenantView(handle.root.getState(), strings);
    if (!view) {
      modal?.close();
      return;
    }
    if (modal && shown) {
      shown.heading.textContent = view.title;
      shown.body.textContent = view.body;
      shown.frame.setAttribute("data-empty-tenant", view.tenantId);
      return;
    }
    const titleId = dialogId("empty-tenant-title");
    const field = h("input", {
      type: "text",
      class: cn(fieldInput, "min-w-0 flex-1"),
      "aria-label": strings.newWorkspacePlaceholder,
      placeholder: strings.newWorkspacePlaceholder,
    });
    const form = h(
      "form",
      { class: "flex gap-2" },
      field,
      textButton(strings.newWorkspace, "primary", { type: "submit" }),
    );
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      void createWorkspace(registry, field.value).then((done) => {
        if (done) field.value = "";
      });
    });
    const picker = tenantPicker(handle, registry, strings);
    stopPicker = picker.stop;
    const heading = h("h2", { id: titleId, class: "text-lg font-semibold text-foreground" });
    const body = h("p", { class: "text-sm text-muted-foreground" }, view.body);
    heading.textContent = view.title;
    const frame = h(
      "div",
      { "data-empty-tenant": view.tenantId, class: "flex flex-col gap-4" },
      heading,
      body,
      picker.element,
      form,
    );
    shown = { heading, body, frame };
    modal = openModal(host, {
      name: "empty-tenant",
      labelledBy: titleId,
      className: "max-w-md",
      dismissable: false,
      initialFocus: field,
      content: [frame],
      onClose: () => {
        stopPicker?.();
        stopPicker = null;
        modal = null;
        shown = null;
      },
    });
  };
  sync();
  const stop = watch(
    handle.root,
    (s) => `${s.activeTenant}\n${s.active}\n${s.emptied ?? ""}`,
    sync,
  );
  return () => {
    stop();
    modal?.close();
  };
}
