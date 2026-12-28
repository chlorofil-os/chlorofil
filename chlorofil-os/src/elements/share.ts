/**
 * The Share dialog of the Web Components shell for an L4 backend (spec 06-persistence-sync §9.3;
 * shareController.ts): People, Link access and Copy link. Focus stays on its control over a redraw,
 * and goes to Close when the control is gone.
 */
import type { CardId, Role } from "@/core";
import { copyText } from "@/core/browser/history";
import type { ShareApi } from "@/core/browser/shareClient";
import { cn } from "@/lib/cn";
import { fieldInput, fieldSelect } from "@/shell-common/classes";
import type { ShellContext } from "@/shell-common/controller";
import {
  deepActiveElement,
  dialogId,
  type Modal,
  openModal,
  textButton,
} from "@/shell-common/dialog";
import { FOCUS_KEY_ATTR, h, keepFocus, selectOf } from "@/shell-common/dom";
import { LINK_ROLES, roleLabel, SHARE_ROLES } from "@/shell-common/share";
import {
  createShareController,
  type ShareController,
  type ShareSnapshot,
} from "@/shell-common/shareController";
import { fill, type ShellStrings } from "@/shell-common/strings";
import { drawController, showText } from "./drawController";

/** A native role `<select>` of `roles`, `value` chosen. */
function roleSelect<R extends Role>(
  strings: ShellStrings,
  roles: readonly R[],
  value: R,
  label: string,
  disabled: boolean,
  focusKey: string,
  onChange: (role: R) => void,
): HTMLSelectElement {
  return selectOf(
    { "aria-label": label, disabled, [FOCUS_KEY_ATTR]: focusKey, class: fieldSelect },
    roles.map((role) => ({ value: role, label: roleLabel(strings, role) })),
    value,
    onChange,
  );
}

/** The grants of the card, inherited ones read-only. */
function grantList(controller: ShareController, view: ShareSnapshot, strings: ShellStrings) {
  if (view.grants.length === 0) {
    return h("p", { class: "mt-2 text-sm text-muted-foreground" }, strings.shareNobody);
  }
  return h(
    "ul",
    { class: "mt-2 flex max-h-56 flex-col gap-1 overflow-y-auto" },
    ...view.grants.map((row) => {
      const remove = textButton(strings.shareRemove, "secondary", {
        [FOCUS_KEY_ATTR]: `remove:${row.id}`,
      });
      remove.disabled = !row.editable;
      remove.addEventListener("click", () => controller.removeGrant(row));
      return h(
        "li",
        { "aria-label": row.name, class: "flex items-center gap-2 py-1" },
        h(
          "div",
          { class: "min-w-0 flex-1" },
          h("div", { class: "truncate text-sm text-foreground" }, row.name),
          row.inherited === null
            ? null
            : h("div", { class: "truncate text-xs text-muted-foreground" }, row.inherited),
        ),
        roleSelect(
          strings,
          SHARE_ROLES,
          row.role,
          fill(strings.shareRoleOf, { name: row.name }),
          !row.editable || !row.who,
          `role:${row.id}`,
          (next) => controller.setRole(row, next),
        ),
        remove,
      );
    }),
  );
}

/** The active links, each with Revoke. */
function linkList(controller: ShareController, view: ShareSnapshot, strings: ShellStrings) {
  if (view.links.length === 0) {
    return h("p", { class: "mt-2 text-sm text-muted-foreground" }, strings.shareNoLinks);
  }
  return h(
    "ul",
    { class: "mt-2 flex flex-col gap-1" },
    ...view.links.map(({ id, text }) => {
      const revoke = textButton(strings.shareRevoke, "secondary", {
        [FOCUS_KEY_ATTR]: `revoke:${id}`,
      });
      revoke.disabled = !view.canShare;
      revoke.addEventListener("click", () => controller.revokeLink(id));
      return h(
        "li",
        { class: "flex items-center gap-2 py-1" },
        h("span", { class: "flex-1 truncate text-sm text-foreground" }, text),
        revoke,
      );
    }),
  );
}

/** The link just made, to copy by hand. */
function createdLink(created: NonNullable<ShareSnapshot["created"]>, strings: ShellStrings) {
  const shown = h("input", {
    readonly: true,
    "aria-label": strings.shareNewLink,
    class: cn(fieldInput, "w-full font-mono text-xs"),
  });
  shown.value = created.url;
  shown.addEventListener("focus", () => shown.select());
  return h(
    "div",
    { class: "mt-3" },
    shown,
    h(
      "p",
      { "aria-live": "polite", class: "mt-1 text-xs text-muted-foreground" },
      created.copied ? strings.shareLinkCopied : strings.shareLinkShown,
    ),
  );
}

/** Opens the Share dialog of card `cardId` in `host`. */
export function openShareDialog(
  host: Element,
  context: ShellContext,
  share: ShareApi,
  cardId: CardId,
): Modal {
  const { strings } = context.config;
  const controller = createShareController(context, { share, cardId, copy: copyText });
  const titleId = dialogId("share-title");
  const peopleId = dialogId("share-people");
  const linksId = dialogId("share-links");

  const heading = h("h2", { id: titleId, class: "truncate text-lg font-semibold text-foreground" });
  const path = h("p", { class: "mt-1 truncate text-sm text-muted-foreground" });
  const role = h("p", { class: "mt-1 text-sm text-foreground" });
  const errorLine = h("p", { role: "alert", class: "mt-3 text-sm text-destructive" });
  const people = h("div");
  const linkAccess = h("div");
  const email = h("input", {
    type: "email",
    "aria-label": strings.shareEmail,
    placeholder: strings.shareEmail,
    class: cn(fieldInput, "min-w-0 flex-1"),
  });
  email.addEventListener("input", () => controller.setEmail(email.value));
  const add = textButton(strings.shareAdd, "primary", { type: "submit" });
  const expiry = h("input", {
    type: "date",
    "aria-label": strings.shareExpires,
    class: fieldInput,
  });
  expiry.addEventListener("input", () => controller.setExpiry(expiry.value));
  const createButton = textButton(strings.shareCreateLink);
  createButton.addEventListener("click", controller.createLink);
  const copyButton = textButton(strings.copyLinkTitle);
  copyButton.addEventListener("click", controller.copyLink);
  const closeButton = textButton(strings.close, "primary");

  const addForm = (view: ShareSnapshot) => {
    const form = h(
      "form",
      { class: "mt-3 flex items-center gap-2" },
      email,
      roleSelect(
        strings,
        SHARE_ROLES,
        view.newRole,
        strings.shareNewRole,
        false,
        "newRole",
        controller.setNewRole,
      ),
      add,
    );
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      controller.addPerson();
    });
    return form;
  };
  const linkForm = (view: ShareSnapshot) =>
    h(
      "div",
      { class: "mt-3 flex flex-wrap items-center gap-2" },
      roleSelect(
        strings,
        LINK_ROLES,
        view.linkRole,
        strings.shareLinkRole,
        false,
        "linkRole",
        controller.setLinkRole,
      ),
      expiry,
      createButton,
    );

  const inLists = () => {
    const active = deepActiveElement();
    return (
      !!active &&
      !active.matches(":disabled") &&
      (people.contains(active) || linkAccess.contains(active))
    );
  };
  let drawn: ShareSnapshot | undefined;
  const draw = (view: ShareSnapshot) => {
    const was = drawn;
    drawn = view;
    const focused = inLists();
    heading.textContent = view.title;
    path.textContent = view.homePath;
    role.hidden = view.roleLine === null;
    role.textContent = view.roleLine;
    errorLine.hidden = !view.error;
    showText(errorLine, view.error ?? "");
    copyButton.textContent = view.copied ? strings.linkCopied : strings.copyLinkTitle;
    if (email.value !== view.email) email.value = view.email;
    add.disabled = !view.email.trim();
    if (view.grants !== was?.grants || view.canShare !== was.canShare) {
      const below = view.canShare
        ? addForm(view)
        : view.canShare === false
          ? h("p", { class: "mt-3 text-sm text-muted-foreground" }, strings.shareOwnersOnly)
          : null;
      keepFocus(people, () =>
        people.replaceChildren(grantList(controller, view, strings), ...(below ? [below] : [])),
      );
    }
    if (
      view.links !== was?.links ||
      view.created !== was.created ||
      view.canShare !== was.canShare
    ) {
      keepFocus(linkAccess, () =>
        linkAccess.replaceChildren(
          linkList(controller, view, strings),
          ...(view.canShare ? [linkForm(view)] : []),
          ...(view.created ? [createdLink(view.created, strings)] : []),
        ),
      );
    }
    if (focused && !inLists()) closeButton.focus();
  };

  const stop = drawController(controller, draw);
  const modal = openModal(host, {
    name: "share",
    labelledBy: titleId,
    className: "max-w-lg",
    content: [
      heading,
      path,
      role,
      errorLine,
      h(
        "section",
        { "aria-labelledby": peopleId, class: "mt-5" },
        h(
          "h3",
          { id: peopleId, class: "text-sm font-semibold text-foreground" },
          strings.sharePeople,
        ),
        people,
      ),
      h(
        "section",
        { "aria-labelledby": linksId, class: "mt-5" },
        h(
          "h3",
          { id: linksId, class: "text-sm font-semibold text-foreground" },
          strings.shareLinks,
        ),
        linkAccess,
      ),
      h("div", { class: "mt-6 flex justify-end gap-2" }, copyButton, closeButton),
    ],
    onClose: stop,
  });
  closeButton.addEventListener("click", modal.close);
  return modal;
}
