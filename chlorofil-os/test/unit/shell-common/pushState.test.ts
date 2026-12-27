/**
 * Whether this browser gets Web Push, as the notification settings open with it (spec 05-shell
 * §5.3): unavailable without a VAPID key or support, on or off by the subscription, and a failed
 * read shown as a failure, not left unhandled.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { readPushState } from "@/shell-common/notifications";

afterEach(() => vi.unstubAllGlobals());

/** The states and failures of a read while the page's registration is `getRegistration`. */
async function read(getRegistration: () => Promise<unknown>, vapid: string | undefined = "key") {
  vi.stubGlobal("window", { PushManager: {}, Notification: {} });
  vi.stubGlobal("navigator", { serviceWorker: { getRegistration } });
  const states: string[] = [];
  const failures: unknown[] = [];
  await readPushState(
    vapid,
    (state) => states.push(state),
    (error) => failures.push(error),
  );
  return { states, failures };
}

const withSubscription = (subscription: unknown) => () =>
  Promise.resolve({ pushManager: { getSubscription: () => Promise.resolve(subscription) } });

describe("readPushState (spec 05-shell §5.3)", () => {
  it("reads the subscription", async () => {
    expect((await read(withSubscription({ endpoint: "e" }))).states).toEqual(["on"]);
    expect((await read(withSubscription(null))).states).toEqual(["off"]);
    expect((await read(withSubscription(null), "")).states).toEqual(["unavailable"]);
  });

  it("reports a refused read", async () => {
    const error = new Error("The operation is insecure");
    const { states, failures } = await read(() => Promise.reject(error));
    expect(states).toEqual(["unavailable"]);
    expect(failures).toEqual([error]);
  });
});
