/**
 * Web Push in the browser (spec 06-persistence-sync §4): the permission prompt and the
 * `PushManager` subscription with the backend's VAPID key, made only on a user action, and the
 * service worker's "open this card" message after a notification click. The subscription itself
 * is posted by the caller (`NotificationsApi.addPushSubscription`). Needs the host page's service
 * worker (spec 06-persistence-sync §4); the framework registers none. Browser module: nothing runs
 * at import time.
 */
import type { PushSubscriptionJson } from "../notifications";

/** What subscribing ended in. */
export type PushOutcome =
  | { readonly state: "subscribed"; readonly subscription: PushSubscriptionJson }
  | { readonly state: "denied" | "unavailable" };

/** What the host page's service worker posts to the app's window after a notification click. */
export const OPEN_MESSAGE = "chlorofil:open";

/** Whether this browser can push at all (service worker, Push API, notifications). */
export function pushSupported(): boolean {
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

/** The page's service worker registration; null without one (dev server, unsupported). */
async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!pushSupported()) return null;
  return (await navigator.serviceWorker.getRegistration()) ?? null;
}

/** A base64url VAPID key as the bytes `applicationServerKey` takes. */
function keyBytes(key: string): ArrayBuffer {
  const base64 = key.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return buffer;
}

/**
 * Asks the notification permission, then subscribes (or reuses the subscription) with
 * `vapidPublicKey`. Call it from a user action only.
 */
export async function subscribePush(vapidPublicKey: string): Promise<PushOutcome> {
  const reg = await registration();
  if (!reg) return { state: "unavailable" };
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return { state: "denied" };
  const subscription =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: keyBytes(vapidPublicKey),
    }));
  return { state: "subscribed", subscription: subscription.toJSON() as PushSubscriptionJson };
}

/** The current subscription's endpoint, or null. */
export async function pushEndpoint(): Promise<string | null> {
  const reg = await registration();
  return (await reg?.pushManager.getSubscription())?.endpoint ?? null;
}

/** Unsubscribes this browser; the endpoint that was subscribed, or null. */
export async function unsubscribePush(): Promise<string | null> {
  const reg = await registration();
  const subscription = await reg?.pushManager.getSubscription();
  if (!subscription) return null;
  await subscription.unsubscribe();
  return subscription.endpoint;
}

/**
 * Calls `listener` with the card a clicked notification names (the service worker posts
 * `{ type: "chlorofil:open", cardId?, workspaceId? }`); returns the unsubscribe.
 */
export function onNotificationOpen(
  listener: (target: { readonly cardId?: string; readonly workspaceId?: string }) => void,
): () => void {
  if (!("serviceWorker" in navigator)) return () => undefined;
  const container = navigator.serviceWorker;
  const onMessage = (event: MessageEvent<unknown>) => {
    const data = event.data;
    if (typeof data !== "object" || data === null) return;
    const { type, cardId, workspaceId } = data as Record<string, unknown>;
    if (type !== OPEN_MESSAGE) return;
    listener({
      ...(typeof cardId === "string" ? { cardId } : {}),
      ...(typeof workspaceId === "string" ? { workspaceId } : {}),
    });
  };
  container.addEventListener("message", onMessage);
  return () => container.removeEventListener("message", onMessage);
}
