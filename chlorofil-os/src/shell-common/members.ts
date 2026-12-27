/**
 * The member clients behind `workspace.members.*` (spec 07-commands §5.1, decision 316): a
 * workspace's root grants through its adapter's share API (L4), a tenant's members through the
 * directory's tenant operations (L4), and without either the user alone with its role.
 */
import {
  type MemberClient,
  type MemberEntry,
  type Refusal,
  refuse,
  type Role,
  ROOT_ID,
  type TenantClient,
  type TenantId,
  type TenantRole,
  ToolError,
  type WorkspaceUser,
} from "@/core";
import type { Grant, ShareApi } from "@/core/browser/shareClient";

/** The user alone as a member list, with `role`. */
export function selfMembers(me: WorkspaceUser, role: string): MemberClient {
  const self: MemberEntry = {
    id: me.id,
    name: me.name,
    ...(me.email === undefined ? {} : { email: me.email }),
    role,
  };
  return { list: () => Promise.resolve([self]) };
}

/** A root grant as a member: an inherited one, or a group's, is `inherited`. */
function grantMember(grant: Grant): MemberEntry {
  const { principal } = grant;
  const id = principal.id ?? principal.email ?? grant.id;
  return {
    id,
    name: principal.displayName ?? id,
    ...(principal.email === undefined ? {} : { email: principal.email }),
    role: grant.role,
    ...(grant.inheritedFrom !== undefined || principal.kind === "group" ? { inherited: true } : {}),
  };
}

/** The listed member `userId`'s own root grant: a user's, or an invited email's. */
async function ownGrant(share: ShareApi, userId: string): Promise<Grant | undefined> {
  return (await share.grants(ROOT_ID)).find((grant) => {
    const member = grantMember(grant);
    return member.id === userId && !member.inherited;
  });
}

/** No own root grant of `userId` to remove (decision 316). */
const NO_GRANT: Refusal = refuse("notMember", "They hold no role of their own on this workspace");

/**
 * The root's grants of a workspace as members (decision 316), through `share` at L4; `self`
 * without it.
 */
export function rootMembers(share: ShareApi | undefined, self: MemberClient): MemberClient {
  if (!share?.available()) return self;
  return {
    list: async () => (await share.grants(ROOT_ID)).map(grantMember),
    invite: async (email, role) =>
      grantMember(await share.grant(ROOT_ID, { kind: "email", email }, role as Role)),
    setRole: async (userId, role) => {
      const principal = (await ownGrant(share, userId))?.principal ?? { kind: "user", id: userId };
      return grantMember(await share.grant(ROOT_ID, principal, role as Role));
    },
    remove: async (userId) => {
      const own = await ownGrant(share, userId);
      if (!own) throw new ToolError(NO_GRANT);
      await share.revokeGrant(ROOT_ID, own.id);
    },
  };
}

/** A tenant's members (decision 316) through `tenants` at L4; `self` without it. */
export function tenantMembers(
  tenants: TenantClient | undefined,
  tenantId: TenantId,
  self: MemberClient,
): MemberClient {
  if (!tenants?.managesMembers()) return self;
  return {
    list: () => tenants.members(tenantId),
    invite: (email, role) =>
      tenants.addMember(tenantId, { kind: "email", email }, role as TenantRole),
    setRole: (userId, role) => tenants.setMemberRole(tenantId, userId, role as TenantRole),
    remove: (userId) => tenants.removeMember(tenantId, userId),
  };
}
