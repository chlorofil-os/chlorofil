import { useId, useState } from "react";
import type { CardId, Role } from "@/core";
import { copyText } from "@/core/browser/history";
import type { ShareApi } from "@/core/browser/shareClient";
import { useControllerSnapshot, useControllerStart } from "@/bindings/react";
import { Button, Modal } from "@/components/ui";
import { fieldInput, fieldSelect } from "@/shell-common/classes";
import type { ShellContext } from "@/shell-common/controller";
import { LINK_ROLES, roleLabel, SHARE_ROLES } from "@/shell-common/share";
import { createShareController } from "@/shell-common/shareController";
import { cn } from "@/lib/cn";
import { fill, type ShellStrings } from "@/shell-common/strings";

/** A role `<select>` (native, so keyboard and screen readers behave as everywhere). */
function RoleSelect({
  value,
  roles,
  label,
  disabled = false,
  strings,
  onChange,
}: {
  value: Role;
  roles: readonly Role[];
  label: string;
  disabled?: boolean;
  strings: ShellStrings;
  onChange: (role: Role) => void;
}) {
  return (
    <select
      aria-label={label}
      value={value}
      disabled={disabled}
      onChange={(e) => {
        const next = roles.find((r) => r === e.currentTarget.value);
        if (next) onChange(next);
      }}
      className={fieldSelect}
    >
      {roles.map((role) => (
        <option key={role} value={role}>
          {roleLabel(strings, role)}
        </option>
      ))}
    </select>
  );
}

/**
 * The Share dialog of an L4 backend (spec 06-persistence-sync §9.3; shareController.ts): the
 * card's title, home path and the caller's role; People (inherited grants read-only); Link access,
 * whose new link is copied and shown once; Copy link. Without `actions.share` it only lists access
 * and copies the link.
 */
export function ShareDialog({
  shell,
  share,
  cardId,
  onClose,
}: {
  shell: ShellContext;
  share: ShareApi;
  cardId: CardId;
  onClose: () => void;
}) {
  const { strings } = shell.config;
  const titleId = useId();
  const peopleId = useId();
  const linksId = useId();
  const [dialog] = useState(() => createShareController(shell, { share, cardId, copy: copyText }));
  useControllerStart(dialog);
  const view = useControllerSnapshot(dialog);
  const { canShare, created } = view;

  return (
    <Modal open onDismiss={onClose} labelledBy={titleId} className="max-w-lg">
      <h2 id={titleId} className="truncate text-lg font-semibold text-foreground">
        {view.title}
      </h2>
      <p className="mt-1 truncate text-sm text-muted-foreground">{view.homePath}</p>
      {view.roleLine ? (
        <p className="mt-1 text-sm text-foreground">{view.roleLine}</p>
      ) : null}
      {view.error ? (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {view.error}
        </p>
      ) : null}

      <section aria-labelledby={peopleId} className="mt-5">
        <h3 id={peopleId} className="text-sm font-semibold text-foreground">
          {strings.sharePeople}
        </h3>
        {view.grants.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">{strings.shareNobody}</p>
        ) : (
          <ul className="mt-2 flex max-h-56 flex-col gap-1 overflow-y-auto">
            {view.grants.map((grant) => (
                <li key={grant.id} aria-label={grant.name} className="flex items-center gap-2 py-1">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm text-foreground">{grant.name}</div>
                    {grant.inherited === null ? null : (
                      <div className="truncate text-xs text-muted-foreground">
                        {grant.inherited}
                      </div>
                    )}
                  </div>
                  <RoleSelect
                    value={grant.role}
                    roles={SHARE_ROLES}
                    label={fill(strings.shareRoleOf, { name: grant.name })}
                    disabled={!grant.editable || !grant.who}
                    strings={strings}
                    onChange={(role) => dialog.setRole(grant, role)}
                  />
                  <Button
                    disabled={!grant.editable}
 onClick={() => dialog.removeGrant(grant)}
                  >
                    {strings.shareRemove}
                  </Button>
                </li>
              ))}
          </ul>
        )}
        {canShare ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              dialog.addPerson();
            }}
            className="mt-3 flex items-center gap-2"
          >
            <input
              type="email"
              aria-label={strings.shareEmail}
              placeholder={strings.shareEmail}
              value={view.email}
              onChange={(e) => dialog.setEmail(e.currentTarget.value)}
              className={cn(fieldInput, "min-w-0 flex-1")}
            />
            <RoleSelect
              value={view.newRole}
              roles={SHARE_ROLES}
              label={strings.shareNewRole}
              strings={strings}
              onChange={dialog.setNewRole}
            />
            <Button type="submit" variant="primary" disabled={!view.email.trim()}>
              {strings.shareAdd}
            </Button>
          </form>
        ) : canShare === false ? (
          <p className="mt-3 text-sm text-muted-foreground">{strings.shareOwnersOnly}</p>
        ) : null}
      </section>

      <section aria-labelledby={linksId} className="mt-5">
        <h3 id={linksId} className="text-sm font-semibold text-foreground">
          {strings.shareLinks}
        </h3>
        {view.links.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">{strings.shareNoLinks}</p>
        ) : (
          <ul className="mt-2 flex flex-col gap-1">
            {view.links.map((link) => (
              <li key={link.id} className="flex items-center gap-2 py-1">
                <span className="flex-1 truncate text-sm text-foreground">{link.text}</span>
                <Button disabled={!canShare} onClick={() => dialog.revokeLink(link.id)}>
                  {strings.shareRevoke}
                </Button>
              </li>
            ))}
          </ul>
        )}
        {canShare ? (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <RoleSelect
              value={view.linkRole}
              roles={LINK_ROLES}
              label={strings.shareLinkRole}
              strings={strings}
              onChange={dialog.setLinkRole}
            />
            <input
              type="date"
              aria-label={strings.shareExpires}
              value={view.expiry}
              onChange={(e) => dialog.setExpiry(e.currentTarget.value)}
              className={fieldInput}
            />
            <Button onClick={dialog.createLink}>{strings.shareCreateLink}</Button>
          </div>
        ) : null}
        {created ? (
          <div className="mt-3">
            <input
              readOnly
              aria-label={strings.shareNewLink}
              value={created.url}
              onFocus={(e) => e.currentTarget.select()}
              className={cn(fieldInput, "w-full font-mono text-xs")}
            />
            <p aria-live="polite" className="mt-1 text-xs text-muted-foreground">
              {created.copied ? strings.shareLinkCopied : strings.shareLinkShown}
            </p>
          </div>
        ) : null}
      </section>

      <div className="mt-6 flex justify-end gap-2">
        <Button onClick={dialog.copyLink}>{view.copied ? strings.linkCopied : strings.copyLinkTitle}</Button>
        <Button variant="primary" onClick={onClose}>
          {strings.close}
        </Button>
      </div>
    </Modal>
  );
}
