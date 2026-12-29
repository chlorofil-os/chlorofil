/**
 * Deep links and history (spec 05-shell §2.5). Display numbers never appear in URLs. No router:
 * `location.hash` for user navigation (one entry per focus change), `hashchange` for Back/Forward
 * and pasted URLs, `history.replaceState` for repairs.
 */
import { hashFor, routeOf } from "../hashRoute";
import { type CardId, ROOT_ID, type WorkspaceId } from "../model";
import {
  selectBinItem,
  selectBinOf,
  selectDockSlot,
  selectNode,
  selectStageCard,
} from "../selectors";
import { watch } from "../store";
import type { WorkspaceStore } from "../workspace";
import type { LinkRedemption } from "./shareClient";

/** Where an OAuth connect returns to. */
export const SETTINGS_CHANNELS = "#/settings/channels";

/** How long a redeemed link's card may take to arrive in the store. */
const LINK_WAIT_MS = 10_000;

export { hashFor } from "../hashRoute";

/** The token of a share-link hash (`#/s/<token>`), else undefined. */
function parseLinkHash(hash: string): string | undefined {
  const encoded = /^#\/s\/([^/?#]+)$/.exec(hash)?.[1];
  if (encoded === undefined) return undefined;
  try {
    return decodeURIComponent(encoded);
  } catch {
    return undefined;
  }
}

/** This page with `#/settings/channels`. */
export function channelsReturnUrl(): string {
  return `${location.origin}${location.pathname}${location.search}${SETTINGS_CHANNELS}`;
}

/** The URL of a share link's token. */
export function shareLinkFor(token: string): string {
  return `${location.origin}${location.pathname}#/s/${encodeURIComponent(token)}`;
}

/** The shareable URL of a card. */
export function deepLinkFor(id: CardId, workspaceId?: WorkspaceId): string {
  return location.origin + location.pathname + hashFor(id, workspaceId);
}

/**
 * Resolves false when the clipboard API is missing (outside secure contexts, although lib.dom types
 * it as always present) or refuses.
 */
export async function copyText(text: string): Promise<boolean> {
  if (!("clipboard" in navigator)) return false;
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function copyDeepLink(id: CardId, workspaceId?: WorkspaceId): Promise<boolean> {
  return copyText(deepLinkFor(id, workspaceId));
}

/** The Navigation API's history position flags. */
interface NavigationFlags {
  readonly canGoBack: boolean;
  readonly canGoForward: boolean;
}

/** Undefined where the browser lacks the Navigation API. */
function navigationFlags(): NavigationFlags | undefined {
  const nav: unknown = Reflect.get(window, "navigation");
  return typeof nav === "object" && nav !== null && "canGoBack" in nav && "canGoForward" in nav
    ? { canGoBack: nav.canGoBack === true, canGoForward: nav.canGoForward === true }
    : undefined;
}

/**
 * Browser Back / Forward; `hashchange` then moves focus. Without the Navigation API both are
 * assumed possible.
 */
export const historySteps = {
  back: () => history.back(),
  forward: () => history.forward(),
  canGoBack: () => navigationFlags()?.canGoBack ?? true,
  canGoForward: () => navigationFlags()?.canGoForward ?? true,
};

/**
 * Where the browser's history is: the URL's hash and, with the Navigation API, the entry's index.
 */
export interface HistoryPosition {
  readonly hash: string;
  readonly index: number | undefined;
}

/** `index` is undefined without the Navigation API. */
export function historyPosition(): HistoryPosition {
  const nav: unknown = Reflect.get(window, "navigation");
  const entry: unknown =
    typeof nav === "object" && nav !== null ? Reflect.get(nav, "currentEntry") : undefined;
  const index: unknown =
    typeof entry === "object" && entry !== null ? Reflect.get(entry, "index") : undefined;
  return { hash: location.hash, index: typeof index === "number" ? index : undefined };
}

/** Goes `steps` entries back; `hashchange` then moves focus. */
export function goBack(steps: number): void {
  if (steps > 0) history.go(-steps);
}

/**
 * The workspaces a multi-workspace page routes between: `known` says whether an id is listed;
 * `open` (the switch, a registry call) resolves false when it was refused or the workspace is gone.
 */
export interface HashWorkspaces {
  readonly active: () => WorkspaceId;
  readonly known: (id: WorkspaceId) => boolean;
  readonly open: (id: WorkspaceId) => Promise<boolean>;
  /** The hash named a workspace that is not listed; focus stays ("Workspace not found"). */
  readonly onNotFound?: () => void;
}

export interface HashSyncOptions {
  /**
   * The hash named a card that does not exist; focus is already on root (show "Card not found").
   */
  onNotFound?: () => void;
  /** With more than one workspace. */
  workspaces?: HashWorkspaces;
  /**
   * Redeems a `#/s/<token>` link: set only while an L4 backend is active; without it such a hash is
   * not a card URL.
   */
  redeemLink?: (token: string) => Promise<LinkRedemption>;
  /** The link expired or was revoked; focus is already on root (show "This link has expired"). */
  onLinkExpired?: () => void;
  /**
   * `#/settings/channels`: the hash is put back to the focused card and the
   * shell opens its notification channels; without it such a hash is not a card URL.
   */
  onSettings?: (section: "channels") => void;
  /**
   * Runs a hash-driven focus change of the active workspace (Back / Forward, a pasted URL; not the
   * start, a share link or a workspace switch) as the shell's zoom: `focus` dispatches it and does
   * nothing once the hash moved on (a later Back / Forward wins); `targetId` is the card the stage
   * will show. Without it the focus is dispatched at once.
   */
  navigate?: (targetId: CardId, focus: () => void) => void;
  /**
   * The hash named leaf card `id`, whose parent is on the stage or in the dock: the shell scrolls
   * its row into view and focuses it. Called at the start too.
   */
  onReveal?: (id: CardId) => void;
}

/**
 * Keeps `location.hash` and `ui.focusId` in step (spec 05-shell §2.5); returns a disposer. On start
 * a hash wins over the stored focus. A focus change pushes one history entry, unless the card that
 * was focused no longer exists: then the entry is replaced, so Back never lands on a deleted card.
 * With `workspaces` every hash carries the active workspace, one naming another listed workspace
 * opens it, and a switch made elsewhere pushes one entry; while a hash's or a link's workspace is
 * being opened the focus watch leaves the URL alone.
 */
export function createHashSync(store: WorkspaceStore, options: HashSyncOptions = {}): () => void {
  const { onNotFound, workspaces, redeemLink, onLinkExpired, onSettings, navigate, onReveal } =
    options;
  const replace = (hash: string) => history.replaceState(history.state, "", hash);
  let disposed = false;
  let pendingLinks = 0;
  let opening: string | null = null;

  const active = () => workspaces?.active();
  const here = (cardId: CardId) => hashFor(cardId, active());
  const route = (hash: string) =>
    routeOf(hash, workspaces && { active: workspaces.active(), known: workspaces.known });

  const toRoot = () => {
    replace(here(ROOT_ID));
    store.dispatch({ type: "focus", id: ROOT_ID });
  };

  /** Resolves true once card `id` is in the store, false after `LINK_WAIT_MS`. */
  const arrives = (id: CardId) =>
    new Promise<boolean>((resolve) => {
      if (selectNode(store.getState().tree, id)) {
        resolve(true);
        return;
      }
      const stop = store.subscribe((state) => {
        if (!selectNode(state.tree, id)) return;
        clearTimeout(timer);
        stop();
        resolve(true);
      });
      const timer = setTimeout(() => {
        stop();
        resolve(false);
      }, LINK_WAIT_MS);
    });

  /**
   * A network failure or another workspace (that `redeemLink` did not open) is "Card not found". A
   * hash changed meanwhile (the user moved on) wins.
   */
  const openLink = async (redeem: (token: string) => Promise<LinkRedemption>, token: string) => {
    const hash = location.hash;
    pendingLinks++;
    const target = await redeem(token).catch(() => null);
    const card =
      target !== null && target !== "expired" && !("workspaceId" in target) ? target : undefined;
    const shown = card !== undefined && (await arrives(card.cardId));
    pendingLinks--;
    if (disposed || location.hash !== hash) return;
    if (card && shown) {
      focusCard(card.cardId, here(card.cardId));
      return;
    }
    toRoot();
    if (target === "expired") onLinkExpired?.();
    else onNotFound?.();
  };

  /**
   * Focuses card `id` of the active workspace and makes its hash canonical: a leaf's becomes its
   * parent's (and the leaf is revealed), a binned card's its bin's, so Back never returns to it. A
   * docked card is never the stage card: its hash is put back to the focus. The focused card
   * dispatches nothing, which keeps `ui.binItem`. With `zoom`, runs through `navigate`, skipped
   * when the hash has moved on by then.
   */
  const focusCard = (id: CardId, hash: string, zoom = false) => {
    const { tree } = store.getState();
    if (!selectNode(tree, id)) {
      toRoot();
      onNotFound?.();
      return;
    }
    const item = selectBinItem(tree, id);
    const stage = item ? id : selectStageCard(tree, id);
    const shown = (item && selectBinOf(tree, item.id)?.id) ?? stage;
    const reveal = () => {
      if (stage !== id) onReveal?.(id);
    };
    const { focusId } = store.getState().ui;
    if (selectDockSlot(store.getState(), stage) !== undefined) {
      replace(here(focusId));
      reveal();
      return;
    }
    const canonical = shown === id ? hash : here(shown);
    if (location.hash !== canonical) replace(canonical);
    if (stage === focusId) {
      reveal();
      return;
    }
    const focus = () => {
      if (disposed || location.hash !== canonical) return;
      store.dispatch({ type: "focus", id });
      reveal();
    };
    if (zoom && navigate) navigate(shown, focus);
    else focus();
  };

  /** Opens `workspaceId` for the hash, then its card; a refused switch puts the hash back. */
  const openWorkspace = async (
    open: HashWorkspaces["open"],
    workspaceId: WorkspaceId,
    id: CardId,
  ) => {
    const hash = location.hash;
    opening = hash;
    const opened = await open(workspaceId).catch(() => false);
    if (opening === hash) opening = null;
    if (disposed || location.hash !== hash) return;
    if (!opened) {
      replace(here(store.getState().ui.focusId));
      return;
    }
    focusCard(id, hashFor(id, workspaceId));
  };

  /**
   * Hash → focus, without pushing. For a card not found, and any hash that is no URL of spec
   * 05-shell §2.5, the URL is rewritten to root and `onNotFound` reports it.
   */
  const applyHash = (zoom: boolean) => {
    if (onSettings && location.hash === SETTINGS_CHANNELS) {
      replace(here(store.getState().ui.focusId));
      onSettings("channels");
      return;
    }
    const token = redeemLink ? parseLinkHash(location.hash) : undefined;
    if (redeemLink && token !== undefined) {
      void openLink(redeemLink, token);
      return;
    }
    const target = route(location.hash);
    switch (target.kind) {
      case "here":
        focusCard(target.cardId, target.hash, zoom);
        return;
      case "open":
        if (workspaces) void openWorkspace(workspaces.open, target.workspaceId, target.cardId);
        return;
      case "unknownWorkspace":
        replace(here(store.getState().ui.focusId));
        workspaces?.onNotFound?.();
        return;
      case "invalid":
        toRoot();
        onNotFound?.();
    }
  };

  /**
   * Focus → hash. A focus that came from the hash already matches it; while a link is being
   * redeemed the entry is replaced, so `#/s/<token>` does not stay in the history. A switch of the
   * active workspace pushes one entry, unless the hash asked for it.
   */
  const unsubscribe = watch(
    store,
    (state) => `${active() ?? ""}\n${state.ui.focusId}`,
    (_key, previous, state) => {
      if (opening !== null) return;
      const { focusId } = state.ui;
      const next = here(focusId);
      if (location.hash === next) return;
      const switched = !previous.startsWith(`${active() ?? ""}\n`);
      if (switched && pendingLinks > 0) return;
      const left = previous.slice(previous.indexOf("\n") + 1);
      if ((switched || selectNode(state.tree, left)) && pendingLinks === 0) location.hash = next;
      else replace(next);
    },
  );

  if (location.hash === "" || location.hash === "#") replace(here(store.getState().ui.focusId));
  else applyHash(false);

  const onHashChange = () => applyHash(true);
  window.addEventListener("hashchange", onHashChange);
  return () => {
    disposed = true;
    unsubscribe();
    window.removeEventListener("hashchange", onHashChange);
  };
}
