import { type FormEvent, useCallback, useEffect, useId, useState } from "react";
import {
  type CardId,
  type JsonObject,
  type Role,
  selectHomePath,
  selectNode,
  type ToolResult,
} from "@/core";
import { copyText } from "@/core/browser/history";
import {
  type EffectivePermissions,
  type Grant,
  type LinkToken,
  type ShareApi,
} from "@/core/browser/shareClient";
import { useCommandRegistry, useShare, useWorkspaceTree } from "@/bindings/react";
import { useFlash } from "@/components/hooks";
import { Button, Modal } from "@/components/ui";
import { fieldInput, fieldSelect } from "@/shell-common/classes";
import {
  createdLinkUrl,
  createLinkArgs,
  LINK_ROLES,
  principalArgs as whoOf,
  principalName as nameOf,
  roleLabel,
  SHARE_ROLES as ROLES,
  shareRefusedText as refusedText,
} from "@/shell-common/share";
import { cn } from "@/lib/cn";
import { fill, localDate, resultText, type ShellStrings } from "@/shell-common/strings";

/** A role `<select>` (native, so keyboard and screen readers behave as everywhere). */
function RoleSelect<R extends Role>({
  value,
  roles,
  label,
  disabled = false,
  strings,
  onChange,
}: {
  value: R;
  roles: readonly R[];
  label: string;
  disabled?: boolean;
  strings: ShellStrings;
  onChange: (role: R) => void;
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
 * The Share dialog of an L4 backend (spec 06-persistence-sync §9.3), open while `cardId` is set:
 * the card's title, home path and the caller's role; People (its grants, inherited ones read-only
 * with "from <ancestor>"; role select, Remove, Add by email); Link access (active links with
 * Revoke; Create link, whose `#/s/<token>` URL is copied and shown once); Copy link
 * (`workspace.share.copyLink`). Without `actions.share` it only lists access and copies the link.
 * Changes are the registry's share tools (`workspace.share.grant`, `.revoke`, `.createLink`, caller
 * `ui`); reads and link revocation go to the adapter's `share` API; the dialog dispatches nothing
 * to the store. A refusal shows inline (the `last-owner` Problem in the shell's words) and the
 * lists are read again; a failed read says so.
 */
export function ShareDialog({
  cardId,
  strings,
  onClose,
}: {
  cardId: CardId | null;
  strings: ShellStrings;
  onClose: () => void;
}) {
  const share = useShare();
  if (!cardId || !share) return null;
  return (
    <ShareDialogBody
      key={cardId}
      cardId={cardId}
      share={share}
      strings={strings}
      onClose={onClose}
    />
  );
}

function ShareDialogBody({
  cardId,
  share,
  strings,
  onClose,
}: {
  cardId: CardId;
  share: ShareApi;
  strings: ShellStrings;
  onClose: () => void;
}) {
  const registry = useCommandRegistry();
  const tree = useWorkspaceTree();
  const titleId = useId();
  const peopleId = useId();
  const linksId = useId();
  const [permissions, setPermissions] = useState<EffectivePermissions | null>(null);
  const [grants, setGrants] = useState<readonly Grant[]>([]);
  const [links, setLinks] = useState<readonly LinkToken[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ url: string; copied: boolean } | null>(null);
  const [email, setEmail] = useState("");
  const [newRole, setNewRole] = useState<Role>("viewer");
  const [linkRole, setLinkRole] = useState<LinkToken["role"]>("viewer");
  const [expiry, setExpiry] = useState("");
  const [copied, flashCopied] = useFlash(2000);

  const reload = useCallback(async () => {
    try {
      const [p, g, l] = await Promise.all([
        share.permissions(cardId),
        share.grants(cardId),
        share.links(cardId),
      ]);
      setPermissions(p);
      setGrants(g);
      setLinks(l);
    } catch (e) {
      setError(
        fill(strings.shareLoadFailed, { reason: e instanceof Error ? e.message : String(e) }),
      );
    }
  }, [share, cardId, strings]);
  useEffect(() => {
    void reload();
  }, [reload]);

  /** One share tool call; resolves to its result when it succeeded, else shows the refusal. */
  const run = async (tool: string, args: JsonObject): Promise<ToolResult | null> => {
    setError(null);
    const result = await registry.callTool(tool, { cardId, ...args }, "ui");
    if (result.isError) setError(refusedText(strings, result));
    await reload();
    return result.isError ? null : result;
  };
  const revokeLink = async (linkId: string) => {
    setError(null);
    try {
      await share.revokeLink(cardId, linkId);
    } catch (e) {
      setError(fill(strings.shareFailed, { reason: e instanceof Error ? e.message : String(e) }));
    }
    await reload();
  };

  const canShare = permissions?.actions.share === true;
  const title = selectNode(tree, cardId)?.title ?? "";
  const titleOf = (id: CardId) => selectNode(tree, id)?.title ?? id;

  const addPerson = (e: FormEvent) => {
    e.preventDefault();
    const address = email.trim();
    if (!address) return;
    void run("workspace.share.grant", { email: address, role: newRole }).then((done) => {
      if (done) setEmail("");
    });
  };

  const createLink = async () => {
    const done = await run("workspace.share.createLink", createLinkArgs(linkRole, expiry));
    const url = createdLinkUrl(done);
    if (url) setCreated({ url, copied: await copyText(url) });
  };

  const copyLink = () =>
    void registry.callTool("workspace.share.copyLink", { cardId }, "ui").then((result) => {
      if (result.isError) setError(resultText(strings, result) ?? null);
      else flashCopied();
    });

  return (
    <Modal open onDismiss={onClose} labelledBy={titleId} className="max-w-lg">
      <h2 id={titleId} className="truncate text-lg font-semibold text-foreground">
        {fill(strings.shareTitle, { title })}
      </h2>
      <p className="mt-1 truncate text-sm text-muted-foreground">{selectHomePath(tree, cardId)}</p>
      {permissions ? (
        <p className="mt-1 text-sm text-foreground">
          {permissions.role
            ? fill(strings.shareYourRole, { role: roleLabel(strings, permissions.role) })
            : strings.shareNoRole}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <section aria-labelledby={peopleId} className="mt-5">
        <h3 id={peopleId} className="text-sm font-semibold text-foreground">
          {strings.sharePeople}
        </h3>
        {grants.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">{strings.shareNobody}</p>
        ) : (
          <ul className="mt-2 flex max-h-56 flex-col gap-1 overflow-y-auto">
            {grants.map((grant) => {
              const name = nameOf(grant.principal);
              const from = grant.inheritedFrom;
              const who = whoOf(grant.principal);
              const editable = canShare && from === undefined;
              return (
                <li key={grant.id} aria-label={name} className="flex items-center gap-2 py-1">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm text-foreground">{name}</div>
                    {from === undefined ? null : (
                      <div className="truncate text-xs text-muted-foreground">
                        {fill(strings.shareInherited, { title: titleOf(from) })}
                      </div>
                    )}
                  </div>
                  <RoleSelect
                    value={grant.role}
                    roles={ROLES}
                    label={fill(strings.shareRoleOf, { name })}
                    disabled={!editable || !who}
                    strings={strings}
                    onChange={(role) => {
                      if (who) void run("workspace.share.grant", { ...who, role });
                    }}
                  />
                  <Button
                    disabled={!editable}
                    onClick={() => void run("workspace.share.revoke", { grantId: grant.id })}
                  >
                    {strings.shareRemove}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
        {canShare ? (
          <form onSubmit={addPerson} className="mt-3 flex items-center gap-2">
            <input
              type="email"
              aria-label={strings.shareEmail}
              placeholder={strings.shareEmail}
              value={email}
              onChange={(e) => setEmail(e.currentTarget.value)}
              className={cn(fieldInput, "min-w-0 flex-1")}
            />
            <RoleSelect
              value={newRole}
              roles={ROLES}
              label={strings.shareNewRole}
              strings={strings}
              onChange={setNewRole}
            />
            <Button type="submit" variant="primary" disabled={!email.trim()}>
              {strings.shareAdd}
            </Button>
          </form>
        ) : permissions ? (
          <p className="mt-3 text-sm text-muted-foreground">{strings.shareOwnersOnly}</p>
        ) : null}
      </section>

      <section aria-labelledby={linksId} className="mt-5">
        <h3 id={linksId} className="text-sm font-semibold text-foreground">
          {strings.shareLinks}
        </h3>
        {links.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">{strings.shareNoLinks}</p>
        ) : (
          <ul className="mt-2 flex flex-col gap-1">
            {links.map((link) => (
              <li key={link.id} className="flex items-center gap-2 py-1">
                <span className="flex-1 truncate text-sm text-foreground">
                  {roleLabel(strings, link.role)} ·{" "}
                  {link.expiresAt
                    ? fill(strings.shareExpiresOn, { date: localDate(link.expiresAt) })
                    : strings.shareNoExpiry}
                </span>
                <Button disabled={!canShare} onClick={() => void revokeLink(link.id)}>
                  {strings.shareRevoke}
                </Button>
              </li>
            ))}
          </ul>
        )}
        {canShare ? (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <RoleSelect
              value={linkRole}
              roles={LINK_ROLES}
              label={strings.shareLinkRole}
              strings={strings}
              onChange={setLinkRole}
            />
            <input
              type="date"
              aria-label={strings.shareExpires}
              value={expiry}
              onChange={(e) => setExpiry(e.currentTarget.value)}
              className={fieldInput}
            />
            <Button onClick={() => void createLink()}>{strings.shareCreateLink}</Button>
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
        <Button onClick={copyLink}>{copied ? strings.linkCopied : strings.copyLinkTitle}</Button>
        <Button variant="primary" onClick={onClose}>
          {strings.close}
        </Button>
      </div>
    </Modal>
  );
}
