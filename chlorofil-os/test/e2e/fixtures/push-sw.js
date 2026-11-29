/**
 * A host page's service worker for backend-notify-criteria `NOTIFY C8` (spec 06-persistence-sync §4, plan
 * decision 147): the framework registers no service worker, the host page does. A `push` shows the
 * backend's payload `{ title, body, cardId?, workspaceId? }` as a notification; a click on it
 * focuses an open window of the app and posts it `{ type: "chlorofil:open", cardId, workspaceId }`
 * (core/browser/push.ts `onNotificationOpen`), else opens the app at `#/c/<id>`. No caching.
 */
const SCOPE = new URL(self.registration.scope);

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

/** The push payload as JSON, or a text body; `{}` when there is none. */
function payloadOf(event) {
  if (!event.data) return {};
  try {
    const value = event.data.json();
    return value && typeof value === "object" ? value : {};
  } catch {
    return { body: event.data.text() };
  }
}

self.addEventListener("push", (event) => {
  const payload = payloadOf(event);
  const title = typeof payload.title === "string" && payload.title ? payload.title : "ChloroFilOS";
  const data = {
    ...(typeof payload.cardId === "string" ? { cardId: payload.cardId } : {}),
    ...(typeof payload.workspaceId === "string" ? { workspaceId: payload.workspaceId } : {}),
  };
  event.waitUntil(
    self.registration.showNotification(title, {
      body: typeof payload.body === "string" ? payload.body : "",
      data,
    }),
  );
});

/** Focuses (or opens) the app at the clicked notification's card. */
async function openFromNotification(data) {
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const app = windows.find((client) => client.url.startsWith(SCOPE.href));
  if (app) {
    await app.focus().catch(() => undefined);
    app.postMessage({ type: "chlorofil:open", ...data });
    return;
  }
  const hash = data.cardId ? `#/c/${encodeURIComponent(data.cardId)}` : "#/";
  await self.clients.openWindow(new URL(hash, SCOPE).href);
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(openFromNotification(event.notification.data ?? {}));
});
