/**
 * The tenancy wire in core (spec 06-persistence-sync §5.5, §9.6, decisions 251, 252, 311): `GET
 * /me` read as the user and its tenants, and `membership.changed` read as a workspace or tenant
 * role change.
 */
import { describe, expect, it } from "vitest";
import { membershipChangeOf, principalOfMe } from "@/core/workspaces";

describe("principalOfMe (decision 251)", () => {
  it("reads the user and its tenants with their roles", () => {
    expect(
      principalOfMe({
        id: "u_42",
        name: "Ada",
        email: "ada@example.com",
        tenants: [
          { id: "acme", name: "Acme", role: "admin" },
          { id: "globex", name: "Globex", role: "member" },
        ],
      }),
    ).toEqual({
      me: { id: "u_42", name: "Ada", email: "ada@example.com" },
      tenants: [
        { id: "acme", name: "Acme", role: "admin" },
        { id: "globex", name: "Globex", role: "member" },
      ],
    });
  });

  it("drops tenant rows without an id, with an unknown role or listed twice", () => {
    const got = principalOfMe({
      id: "u",
      tenants: [
        { name: "No id", role: "admin" },
        { id: "a", role: "owner" },
        { id: "b", role: "member" },
        { id: "b", name: "Again", role: "admin" },
        "acme",
      ],
    });
    expect(got).toEqual({
      me: { id: "u", name: "u" },
      tenants: [{ id: "b", name: "b", role: "member" }],
    });
  });

  it("gives no tenants for a body without the list, and null for no user", () => {
    expect(principalOfMe({ id: "u", name: "U" })).toEqual({
      me: { id: "u", name: "U" },
      tenants: [],
    });
    expect(principalOfMe({ name: "U" })).toBeNull();
    expect(principalOfMe(null)).toBeNull();
    expect(principalOfMe([])).toBeNull();
  });
});

describe("membershipChangeOf (decisions 252, 311)", () => {
  const ws = "2f9b8a3e-6c1d-4e0a-9a51-6d3f0f4f2b10";

  it("reads a root role change and a lost workspace", () => {
    expect(membershipChangeOf({ workspaceId: ws, tenantId: "acme", role: "editor" })).toEqual({
      scope: "workspace",
      workspaceId: ws,
      tenantId: "acme",
      role: "editor",
    });
    expect(membershipChangeOf({ workspaceId: ws, tenantId: "acme", role: null })).toEqual({
      scope: "workspace",
      workspaceId: ws,
      tenantId: "acme",
      role: null,
    });
  });

  it("reads a tenant role change and a lost tenant", () => {
    expect(membershipChangeOf({ tenantId: "acme", role: "admin" })).toEqual({
      scope: "tenant",
      tenantId: "acme",
      role: "admin",
    });
    expect(membershipChangeOf({ tenantId: "acme", role: null })).toEqual({
      scope: "tenant",
      tenantId: "acme",
      role: null,
    });
  });

  it("refuses a role of the other scope, a missing role or tenant, and no object", () => {
    expect(membershipChangeOf({ workspaceId: ws, tenantId: "acme", role: "admin" })).toBeNull();
    expect(membershipChangeOf({ tenantId: "acme", role: "owner" })).toBeNull();
    expect(membershipChangeOf({ tenantId: "acme" })).toBeNull();
    expect(membershipChangeOf({ role: "member" })).toBeNull();
    expect(membershipChangeOf({ workspaceId: 7, tenantId: "acme", role: "viewer" })).toBeNull();
    expect(membershipChangeOf("membership")).toBeNull();
  });
});
