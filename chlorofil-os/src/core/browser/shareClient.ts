/**
 * Share over the HTTP client (spec 06-persistence-sync §9.3): the requests behind the adapter's
 * `share` API and the caller's roles for `SyncStatus.access`. Every refusal rejects with a
 * `ProblemError` (clients branch on its `type`), a network failure with fetch's TypeError. Browser
 * module: nothing runs at import time.
 */
import type { components } from "../contract/openapi";
import type { CardId, CardNode, Role, SyncStatus } from "../model";
import type { Channel } from "../sync/connection";
import type { Persisted } from "../sync/persisted";
import { ProblemError } from "../sync/problem";
import { done, type HttpClient, jsonOf } from "./httpClient";

type Schemas = components["schemas"];
export type Grant = Schemas["Grant"];
export type LinkToken = Schemas["LinkToken"];
export type Principal = Schemas["Principal"];
export type EffectivePermissions = Schemas["EffectivePermissions"];

/**
 * Where a redeemed link points: a card of this workspace; an expired, revoked or unknown link; or a
 * card of another workspace than the one this adapter serves.
 */
export type LinkRedemption =
  | { readonly cardId: CardId }
  | "expired"
  | { readonly workspaceId: string; readonly cardId: CardId };

/** The adapter's `share` object, used by the Share dialog and `#/s/<token>`. */
export interface ShareApi {
  /** Whether the backend serves L4; false until the capabilities are known. */
  readonly available: () => boolean;
  /** The caller's role and allowed actions. */
  readonly permissions: (cardId: CardId) => Promise<EffectivePermissions>;
  /** Inherited ones have `inheritedFrom`. */
  readonly grants: (cardId: CardId) => Promise<readonly Grant[]>;
  /** Sets the role of `principal` on the card (upsert). */
  readonly grant: (cardId: CardId, principal: Principal, role: Role) => Promise<Grant>;
  readonly revokeGrant: (cardId: CardId, grantId: string) => Promise<void>;
  /** The active link tokens, without their secret. */
  readonly links: (cardId: CardId) => Promise<readonly LinkToken[]>;
  /** The new token's secret is in `token`, returned only here. */
  readonly createLink: (
    cardId: CardId,
    role: LinkToken["role"],
    expiresAt: string | null,
  ) => Promise<LinkToken>;
  readonly revokeLink: (cardId: CardId, linkId: string) => Promise<void>;
  /**
   * On success the workspace is read again (cards the link made readable) and the roles asked again
   * before it resolves.
   */
  readonly redeem: (token: string) => Promise<LinkRedemption>;
}

/** `resolve` only resolves the link. */
function createShareRequests(
  client: HttpClient,
): Omit<ShareApi, "redeem"> & { readonly resolve: (token: string) => Promise<LinkRedemption> } {
  const card = (id: CardId) => `${client.wsPath}/cards/${encodeURIComponent(id)}`;
  const items = async <T>(path: string): Promise<readonly T[]> =>
    (await jsonOf<{ items?: T[] }>(await client.request("GET", path))).items ?? [];
  return {
    available: () => client.caps()?.levels.includes("L4") ?? false,
    permissions: async (id) => jsonOf(await client.request("GET", `${card(id)}/permissions`)),
    grants: (id) => items(`${card(id)}/grants`),
    grant: async (id, principal, role) =>
      jsonOf(await client.request("POST", `${card(id)}/grants`, { body: { principal, role } })),
    revokeGrant: async (id, grantId) =>
      done(await client.request("DELETE", `${card(id)}/grants/${encodeURIComponent(grantId)}`)),
    links: (id) => items(`${card(id)}/links`),
    createLink: async (id, role, expiresAt) =>
      jsonOf(
        await client.request("POST", `${card(id)}/links`, {
          body: { role, ...(expiresAt ? { expiresAt } : {}) },
        }),
      ),
    revokeLink: async (id, linkId) =>
      done(await client.request("DELETE", `${card(id)}/links/${encodeURIComponent(linkId)}`)),
    async resolve(token) {
      const res = await client.request("POST", `/links/${encodeURIComponent(token)}`);
      if (res.status === 404 || res.status === 410) return "expired";
      const body = await jsonOf<Schemas["LinkResolution"]>(res);
      return body.workspaceId === client.config.workspaceId
        ? { cardId: body.cardId }
        : { workspaceId: body.workspaceId, cardId: body.cardId };
    },
  };
}

/** The caller's roles, as `SyncStatus.access`. */
interface Access {
  /** The roles asked so far; undefined without L4. */
  readonly current: () => SyncStatus["access"];
  /**
   * Asks the roles `state` needs and has not asked yet; the focused card's again when the focus
   * moved.
   */
  readonly update: (state: Persisted) => void;
  /** Forgets every role and asks again for the last state's cards and `extra`. */
  readonly reset: (extra?: CardId) => void;
  /** Asks again for the last state's cards whose request failed, and re-checks the focused card. */
  readonly retry: () => void;
}

/** Push rejections (Problem slugs) that mean the caller lost access to the card. */
const LOST_CODES: ReadonlySet<string> = new Set(["forbidden", "not-found"]);

/**
 * The cards whose roles `state` needs: the root and its children, the focused card and its
 * children, since a view mounts only its own card's children. A card not asked takes the highest
 * role of its asked ancestors (`selectRole`); a deeper card is asked once its tile is shown.
 */
function wanted(state: Persisted): CardId[] {
  const { tree } = state;
  const focused = focusedOf(state);
  return [tree.id, ...tree.children.map((c) => c.id), ...(focused ? idsOf(focused) : [])];
}

function focusedOf({ tree, ui }: Persisted): CardNode | undefined {
  const find = (node: CardNode): CardNode | undefined =>
    node.id === ui.focusId ? node : node.children.map(find).find((n) => n !== undefined);
  return find(tree);
}

const idsOf = (node: CardNode): CardId[] => [node.id, ...node.children.map((c) => c.id)];

/**
 * The roles of `share`'s caller, cached by id; `onChange` after each round of answers that changed
 * one. A failed request is asked again with the next state or `retry`. The focused card is asked
 * again when focus moves to it and on `retry` when it last answered a role; with no role there (a
 * synthetic root) its children that had one are. A card that had a role and answers none was made
 * unreadable meanwhile: `onLost` instead of `onChange` (the contract has no access event). An
 * `unsent` card is not asked: the server has no such card yet, and until then it takes its
 * ancestors' role.
 */
function createAccess(
  share: Pick<ShareApi, "available" | "permissions">,
  onChange: () => void,
  onLost: () => void,
  unsent: (id: CardId) => boolean,
): Access {
  let roles: Readonly<Record<CardId, Role | null>> = {};
  const asking = new Set<CardId>();
  let last: Persisted | null = null;
  let round = 0;

  /** Asks `ids` not asked yet, and those in `again` even when they were. */
  const ask = (ids: readonly CardId[], again: readonly CardId[] = []) => {
    if (!share.available()) return;
    const missing = [...new Set([...ids, ...again])].filter(
      (id) => (again.includes(id) || !Object.hasOwn(roles, id)) && !asking.has(id) && !unsent(id),
    );
    if (missing.length === 0) return;
    const at = round;
    let lost = false;
    let changed = false;
    for (const id of missing) asking.add(id);
    void Promise.all(
      missing.map(async (id) => {
        let role: Role | null;
        try {
          ({ role } = await share.permissions(id));
        } catch (error) {
          const status = error instanceof ProblemError ? error.problem.status : 0;
          if (status !== 403 && status !== 404) return;
          role = null;
        } finally {
          if (at === round) asking.delete(id);
        }
        if (at !== round || (Object.hasOwn(roles, id) && roles[id] === role)) return;
        if (role === null && roles[id]) lost = true;
        roles = { ...roles, [id]: role };
        changed = true;
      }),
    ).then(() => {
      if (at === round && changed) (lost ? onLost : onChange)();
    });
  };

  return {
    current: () => (share.available() ? { roles } : undefined),
    update(state) {
      const moved = state.ui.focusId !== last?.ui.focusId;
      last = state;
      ask(wanted(state), moved ? [state.ui.focusId] : []);
    },
    reset(extra) {
      round++;
      roles = {};
      asking.clear();
      ask([...(last ? wanted(last) : []), ...(extra ? [extra] : [])]);
    },
    retry() {
      if (!last) return;
      const focused = focusedOf(last);
      const id = last.ui.focusId;
      const shown = focused && roles[id] === null ? focused.children.map((c) => c.id) : [id];
      ask(
        wanted(last),
        shown.filter((card) => !!roles[card]),
      );
    },
  };
}

/** What `HttpStorageAdapter` wires: the share API and the roles. */
export interface Sharing {
  readonly share: ShareApi;
  /** A loaded, delivered or saved state: the roles it needs are asked. */
  readonly seen: (state: Persisted) => void;
  /** The poll tick and `online`: failed role requests are retried. */
  readonly retry: () => void;
  /**
   * `onStatus` over the mode's `channel`, with `access` added at L4; a change of roles sends the
   * last status again, without its one-shot notices.
   */
  readonly onStatus: (
    channel: Pick<Channel, "onStatus">,
    listener: (status: SyncStatus) => void,
  ) => () => void;
}

/**
 * The share side of the adapter for `client`. `resync` reads the whole workspace again: the
 * incremental feed neither brings the cards a redeemed link made readable nor takes away one that
 * became unreadable. Capabilities that arrive after load ask the last state's roles at once: until
 * they are answered every card is read-only. `unsent`: the mode's local creates not applied by the
 * server yet.
 */
export function createSharing(
  client: HttpClient,
  resync: () => Promise<void>,
  unsent: (id: CardId) => boolean = () => false,
): Sharing {
  const requests = createShareRequests(client);
  const resend = new Set<() => void>();
  const lose = () => {
    access.reset();
    void resync();
  };
  const access: Access = createAccess(
    requests,
    () => resend.forEach((send) => send()),
    lose,
    unsent,
  );
  client.onCapabilities(access.retry);
  const { resolve, ...api } = requests;
  const share: ShareApi = {
    ...api,
    async redeem(token) {
      const target = await resolve(token);
      if (target === "expired" || "workspaceId" in target) return target;
      access.reset(target.cardId);
      await resync();
      return target;
    },
  };
  let checked: SyncStatus | null = null;
  /** Once per status the channel sends (every listener gets the same object). */
  const checkLost = (status: SyncStatus) => {
    if (status === checked) return;
    checked = status;
    if (requests.available() && status.rejected?.some((r) => LOST_CODES.has(r.code))) lose();
  };
  const withAccess = (status: SyncStatus): SyncStatus => {
    const roles = access.current();
    return roles ? { ...status, access: roles } : status;
  };
  return {
    share,
    seen: access.update,
    retry: access.retry,
    onStatus(channel, listener) {
      let last: SyncStatus | null = null;
      const send = () => {
        if (!last) return;
        const { dropped: _dropped, rejected: _rejected, ...rest } = last;
        listener(withAccess(rest));
      };
      resend.add(send);
      const off = channel.onStatus((status) => {
        last = status;
        listener(withAccess(status));
        checkLost(status);
      });
      return () => {
        off();
        resend.delete(send);
      };
    },
  };
}
