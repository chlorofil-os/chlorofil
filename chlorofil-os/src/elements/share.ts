/**
 * The Share dialog of the Web Components shell for an L4 backend (spec 06-persistence-sync §9.3),
 * in vanilla DOM on shell-common/share.ts, as the React shell's `ShareDialog`: the card's title,
 * home path and the caller's role; People (its grants, inherited ones read-only with "from
 * <ancestor>"; role select, Remove, Add by email); Link access (active links with Revoke; Create
 * link, whose `#/s/<token>` URL is copied and shown once); Copy link (`workspace.share.copyLink`).
 * Without `actions.share` it only lists access and copies the link. Changes are the registry's
 * share tools (caller `ui`); reads and link revocation go to the adapter's `share` API; the dialog
 * dispatches nothing to the store. A refusal shows inline and the lists are read again; a failed
 * read says so.
 */
import {
  type CardId,
  type CommandRegistry,
  type JsonObject,
  type Role,
  selectHomePath,
  selectNode,
  type ToolResult,
  type WorkspaceStore,
} from "@/core";
import { copyText } from "@/core/browser/history";
import type { EffectivePermissions, Grant, LinkToken, ShareApi } from "@/core/browser/shareClient";
import { cn } from "@/lib/cn";
import { fieldInput, fieldSelect } from "@/shell-common/classes";
import {
  createdLinkUrl,
  createLinkArgs,
  LINK_ROLES,
  principalArgs,
  principalName,
  roleLabel,
  SHARE_ROLES,
  shareRefusedText,
} from "@/shell-common/share";
import { fill, localDate, resultText, type ShellStrings } from "@/shell-common/strings";
import {
  deepActiveElement,
  dialogId,
  type Modal,
  openModal,
  textButton,
} from "@/shell-common/dialog";
import { FOCUS_KEY_ATTR, h, keepFocus } from "@/shell-common/dom";

/** What the Share dialog works with. */
export interface ShareSources {
  readonly store: WorkspaceStore;
  readonly registry: CommandRegistry;
  readonly strings: ShellStrings;
  readonly share: ShareApi;
}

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
  const select = h(
    "select",
    { "aria-label": label, disabled, [FOCUS_KEY_ATTR]: focusKey, class: fieldSelect },
    ...roles.map((role) => h("option", { value: role }, roleLabel(strings, role))),
  );
  select.value = value;
  select.addEventListener("change", () => {
    const next = roles.find((r) => r === select.value);
    if (next) onChange(next);
  });
  return select;
}

/** Opens the Share dialog of card `cardId` in `host`. */
export function openShareDialog(
  host: Element,
  { store, registry, strings, share }: ShareSources,
  cardId: CardId,
): Modal {
  let permissions: EffectivePermissions | null = null;
  let grants: readonly Grant[] = [];
  let links: readonly LinkToken[] = [];
  let error: string | null = null;
  let created: { readonly url: string; readonly copied: boolean } | null = null;
  let newRole: Role = "viewer";
  let linkRole: LinkToken["role"] = "viewer";
  let open = true;
  const titleId = dialogId("share-title");
  const peopleId = dialogId("share-people");
  const linksId = dialogId("share-links");
  const tree = () => store.getState().tree;
  const titleOf = (id: CardId) => selectNode(tree(), id)?.title ?? id;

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
  const expiry = h("input", {
    type: "date",
    "aria-label": strings.shareExpires,
    class: fieldInput,
  });
  const copyButton = textButton(strings.copyLinkTitle);
  const closeButton = textButton(strings.close, "primary");

  const reload = async () => {
    try {
      const [p, g, l] = await Promise.all([
        share.permissions(cardId),
        share.grants(cardId),
        share.links(cardId),
      ]);
      permissions = p;
      grants = g;
      links = l;
    } catch (e) {
      error = fill(strings.shareLoadFailed, { reason: e instanceof Error ? e.message : String(e) });
    }
    draw();
  };

  /** One share tool call; resolves to its result when it succeeded, else shows the refusal. */
  const run = async (tool: string, args: JsonObject): Promise<ToolResult | null> => {
    error = null;
    draw();
    const result = await registry.callTool(tool, { cardId, ...args }, "ui");
    if (result.isError) error = shareRefusedText(strings, result);
    await reload();
    return result.isError ? null : result;
  };

  const revokeLink = async (linkId: string) => {
    error = null;
    try {
      await share.revokeLink(cardId, linkId);
    } catch (e) {
      error = fill(strings.shareFailed, { reason: e instanceof Error ? e.message : String(e) });
    }
    await reload();
  };

  const addPerson = (event: SubmitEvent) => {
    event.preventDefault();
    const address = email.value.trim();
    if (!address) return;
    void run("workspace.share.grant", { email: address, role: newRole }).then((done) => {
      if (done) {
        email.value = "";
        draw();
      }
    });
  };

  const createLink = async () => {
    const url = createdLinkUrl(
      await run("workspace.share.createLink", createLinkArgs(linkRole, expiry.value)),
    );
    if (url) {
      created = { url, copied: await copyText(url) };
      draw();
    }
  };

  const drawPeople = (canShare: boolean) => {
    const list =
      grants.length === 0
        ? h("p", { class: "mt-2 text-sm text-muted-foreground" }, strings.shareNobody)
        : h(
            "ul",
            { class: "mt-2 flex max-h-56 flex-col gap-1 overflow-y-auto" },
            ...grants.map((grant) => {
              const name = principalName(grant.principal);
              const from = grant.inheritedFrom;
              const who = principalArgs(grant.principal);
              const editable = canShare && from === undefined;
              const remove = textButton(strings.shareRemove, "secondary", {
                [FOCUS_KEY_ATTR]: `remove:${grant.id}`,
              });
              remove.disabled = !editable;
              remove.addEventListener(
                "click",
                () => void run("workspace.share.revoke", { grantId: grant.id }),
              );
              return h(
                "li",
                { "aria-label": name, class: "flex items-center gap-2 py-1" },
                h(
                  "div",
                  { class: "min-w-0 flex-1" },
                  h("div", { class: "truncate text-sm text-foreground" }, name),
                  from === undefined
                    ? null
                    : h(
                        "div",
                        { class: "truncate text-xs text-muted-foreground" },
                        fill(strings.shareInherited, { title: titleOf(from) }),
                      ),
                ),
                roleSelect(
                  strings,
                  SHARE_ROLES,
                  grant.role,
                  fill(strings.shareRoleOf, { name }),
                  !editable || !who,
                  `role:${grant.id}`,
                  (next) => {
                    if (who) void run("workspace.share.grant", { ...who, role: next });
                  },
                ),
                remove,
              );
            }),
          );
    let add: HTMLElement | null = null;
    if (canShare) {
      const submit = textButton(strings.shareAdd, "primary", { [FOCUS_KEY_ATTR]: "add" });
      submit.type = "submit";
      submit.disabled = !email.value.trim();
      email.oninput = () => {
        submit.disabled = !email.value.trim();
      };
      const form = h(
        "form",
        { class: "mt-3 flex items-center gap-2" },
        email,
        roleSelect(
          strings,
          SHARE_ROLES,
          newRole,
          strings.shareNewRole,
          false,
          "newRole",
          (next) => {
            newRole = next;
          },
        ),
        submit,
      );
      form.addEventListener("submit", addPerson);
      add = form;
    } else if (permissions) {
      add = h("p", { class: "mt-3 text-sm text-muted-foreground" }, strings.shareOwnersOnly);
    }
    people.replaceChildren(list, ...(add ? [add] : []));
  };

  const drawLinks = (canShare: boolean) => {
    const list =
      links.length === 0
        ? h("p", { class: "mt-2 text-sm text-muted-foreground" }, strings.shareNoLinks)
        : h(
            "ul",
            { class: "mt-2 flex flex-col gap-1" },
            ...links.map((link) => {
              const revoke = textButton(strings.shareRevoke, "secondary", {
                [FOCUS_KEY_ATTR]: `revoke:${link.id}`,
              });
              revoke.disabled = !canShare;
              revoke.addEventListener("click", () => void revokeLink(link.id));
              return h(
                "li",
                { class: "flex items-center gap-2 py-1" },
                h(
                  "span",
                  { class: "flex-1 truncate text-sm text-foreground" },
                  `${roleLabel(strings, link.role)} · ${
                    link.expiresAt
                      ? fill(strings.shareExpiresOn, { date: localDate(link.expiresAt) })
                      : strings.shareNoExpiry
                  }`,
                ),
                revoke,
              );
            }),
          );
    const parts: HTMLElement[] = [list];
    if (canShare) {
      const createButton = textButton(strings.shareCreateLink, "secondary", {
        [FOCUS_KEY_ATTR]: "createLink",
      });
      createButton.addEventListener("click", () => void createLink());
      parts.push(
        h(
          "div",
          { class: "mt-3 flex flex-wrap items-center gap-2" },
          roleSelect(
            strings,
            LINK_ROLES,
            linkRole,
            strings.shareLinkRole,
            false,
            "linkRole",
            (next) => {
              linkRole = next;
            },
          ),
          expiry,
          createButton,
        ),
      );
    }
    if (created) {
      const shown = h("input", {
        readonly: true,
        "aria-label": strings.shareNewLink,
        class: cn(fieldInput, "w-full font-mono text-xs"),
      });
      shown.value = created.url;
      shown.addEventListener("focus", () => shown.select());
      parts.push(
        h(
          "div",
          { class: "mt-3" },
          shown,
          h(
            "p",
            { "aria-live": "polite", class: "mt-1 text-xs text-muted-foreground" },
            created.copied ? strings.shareLinkCopied : strings.shareLinkShown,
          ),
        ),
      );
    }
    linkAccess.replaceChildren(...parts);
  };

  const draw = () => {
    if (!open) return;
    const canShare = permissions?.actions.share === true;
    heading.textContent = fill(strings.shareTitle, {
      title: selectNode(tree(), cardId)?.title ?? "",
    });
    path.textContent = selectHomePath(tree(), cardId);
    role.hidden = !permissions;
    role.textContent = permissions
      ? permissions.role
        ? fill(strings.shareYourRole, { role: roleLabel(strings, permissions.role) })
        : strings.shareNoRole
      : "";
    errorLine.hidden = !error;
    errorLine.textContent = error ?? "";
    const inLists = () => {
      const active = deepActiveElement();
      return !!active && (people.contains(active) || linkAccess.contains(active));
    };
    const redrawn = inLists();
    keepFocus(people, () => drawPeople(canShare));
    keepFocus(linkAccess, () => drawLinks(canShare));
    if (redrawn && !inLists()) closeButton.focus();
  };

  copyButton.addEventListener("click", () => {
    void registry.callTool("workspace.share.copyLink", { cardId }, "ui").then((result) => {
      if (result.isError) {
        error = resultText(strings, result) ?? null;
        draw();
        return;
      }
      copyButton.textContent = strings.linkCopied;
      setTimeout(() => {
        copyButton.textContent = strings.copyLinkTitle;
      }, 2000);
    });
  });

  draw();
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
    onClose: () => {
      open = false;
    },
  });
  closeButton.addEventListener("click", modal.close);
  void reload();
  return modal;
}
