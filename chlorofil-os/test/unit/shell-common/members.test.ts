/**
 * The workspace's root grants as members (spec 07-commands §5.1, decision 316): an email invite,
 * listed by its email, changes role and is removed through its own grant, a user's likewise.
 */
import { describe, expect, it } from "vitest";
import type { Grant, ShareApi } from "@/core/browser/shareClient";
import { rootMembers, selfMembers } from "@/shell-common/members";

/** A share API over `grants`, upserting by principal as the contract's `POST …/grants` does. */
function shareOf(grants: Grant[]): ShareApi {
  const unused = () => Promise.reject(new Error("unused"));
  const same = (a: Grant["principal"], b: Grant["principal"]) =>
    a.kind === b.kind && a.id === b.id && a.email === b.email;
  return {
    available: () => true,
    permissions: unused,
    grants: () => Promise.resolve([...grants]),
    grant: (_cardId, principal, role) => {
      const at = grants.findIndex((g) => same(g.principal, principal));
      const made = grantOf(grants[at]?.id ?? "new", principal, { role });
      if (at < 0) grants.push(made);
      else grants[at] = made;
      return Promise.resolve(made);
    },
    revokeGrant: (_cardId, id) => {
      const at = grants.findIndex((g) => g.id === id);
      if (at >= 0) grants.splice(at, 1);
      return Promise.resolve();
    },
    links: unused,
    createLink: unused,
    revokeLink: unused,
    redeem: unused,
  };
}

const ME = { id: "ada", name: "Ada" };

function grantOf(id: string, principal: Grant["principal"], extra: Partial<Grant> = {}): Grant {
  return { id, principal, role: "viewer", ...extra } as Grant;
}

describe("root grants as members (decision 316)", () => {
  it("changes an email invite's role on its own grant and removes it", async () => {
    const grants = [grantOf("g1", { kind: "email", email: "pm@example.com" })];
    const members = rootMembers(shareOf(grants), selfMembers(ME, "owner"));
    const [invited] = await members.list();
    const id = invited?.id ?? "";
    await members.setRole?.(id, "editor");
    expect(grants.map((g) => [g.id, g.principal.kind, g.role])).toEqual([
      ["g1", "email", "editor"],
    ]);
    await members.remove?.(id);
    expect(grants).toEqual([]);
  });

  it("a user without a grant gets a user grant; a group's or inherited one is not theirs", async () => {
    const grants = [
      grantOf("g1", { kind: "group", id: "ops" }),
      grantOf("g2", { kind: "user", id: "bo" }, { inheritedFrom: "tenant" }),
    ];
    const members = rootMembers(shareOf(grants), selfMembers(ME, "owner"));
    await members.setRole?.("cy", "editor");
    expect(grants.at(-1)?.principal).toEqual({ kind: "user", id: "cy" });
    await expect(members.remove?.("ops")).rejects.toThrow();
    await expect(members.remove?.("bo")).rejects.toThrow();
  });
});
