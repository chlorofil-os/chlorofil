/**
 * The client's notification state: the inbox reducer over pages and the per-user
 * stream's events (idempotent, so a request's answer and the stream's echo of it may both
 * arrive), and the preferences matrix (kind × channel, `*` the default row).
 */
import { describe, expect, it } from "vitest";
import {
  ANY_KIND,
  DEFAULT_PREFERENCES,
  EMPTY_INBOX,
  type InboxEvent,
  type InboxState,
  inboxReducer,
  preferenceKinds,
  preferenceOf,
  type ServerNotification,
  SERVER_KINDS,
  withPreference,
} from "@/core/notifications";

/** A notification `id`, unread unless `readAt` is given. */
const note = (id: string, readAt: string | null = null): ServerNotification => ({
  id,
  kind: "reminder",
  level: "info",
  text: `Text ${id}`,
  createdAt: "2026-10-11T08:00:00.000Z",
  readAt,
});

/** The inbox after `events`, from empty. */
const run = (...events: InboxEvent[]): InboxState => events.reduce(inboxReducer, EMPTY_INBOX);

describe("inboxReducer", () => {
  it("a first page replaces the list and takes the backend's unread count", () => {
    const state = run(
      { type: "page", items: [note("x")], unread: 9, next: null },
      { type: "page", items: [note("b"), note("a", "t")], unread: 4, next: "o2" },
    );
    expect(state.items.map((n) => n.id)).toEqual(["b", "a"]);
    expect(state).toMatchObject({ unread: 4, next: "o2", loaded: true });
  });

  it("an older page appends what is not listed yet", () => {
    const state = run(
      { type: "page", items: [note("c"), note("b")], unread: 3, next: "o2" },
      { type: "page", items: [note("b"), note("a")], unread: 3, next: null, more: true },
    );
    expect(state.items.map((n) => n.id)).toEqual(["c", "b", "a"]);
    expect(state.next).toBeNull();
  });

  it("created prepends and counts an unread one once", () => {
    const first = run({ type: "page", items: [note("a")], unread: 1, next: null });
    const once = inboxReducer(first, { type: "created", notification: note("b") });
    const twice = inboxReducer(once, { type: "created", notification: note("b") });
    expect(once.items.map((n) => n.id)).toEqual(["b", "a"]);
    expect(once.unread).toBe(2);
    expect(twice).toBe(once);
  });

  it("read marks listed unread ones and counts only those that changed", () => {
    const start = run({
      type: "page",
      items: [note("c"), note("b"), note("a", "t0")],
      unread: 5,
      next: null,
    });
    const read = inboxReducer(start, { type: "read", ids: ["b", "a"], readAt: "t1" });
    expect(read.items.find((n) => n.id === "b")?.readAt).toBe("t1");
    expect(read.items.find((n) => n.id === "a")?.readAt).toBe("t0");
    expect(read.unread).toBe(4);
    expect(inboxReducer(read, { type: "read", ids: ["b"], readAt: "t2" })).toBe(read);
  });

  it("deleted removes a listed one; an unread one lowers the count; unknown ids change nothing", () => {
    const start = run({ type: "page", items: [note("b"), note("a", "t")], unread: 1, next: null });
    const gone = inboxReducer(start, { type: "deleted", id: "b" });
    expect(gone.items.map((n) => n.id)).toEqual(["a"]);
    expect(gone.unread).toBe(0);
    expect(inboxReducer(gone, { type: "deleted", id: "zz" })).toBe(gone);
    expect(inboxReducer(gone, { type: "deleted", id: "a" }).unread).toBe(0);
  });
});

describe("preferences", () => {
  it("a cell wins over the * row, which wins over the default on", () => {
    let prefs = withPreference(DEFAULT_PREFERENCES, ANY_KIND, "email", "off");
    expect(preferenceOf(prefs, "reminder", "email")).toBe("off");
    expect(preferenceOf(prefs, "reminder", "inApp")).toBe("on");
    prefs = withPreference(prefs, "reminder", "email", "on");
    expect(preferenceOf(prefs, "reminder", "email")).toBe("on");
    expect(preferenceOf(prefs, "share.granted", "email")).toBe("off");
  });

  it("withPreference leaves the input unchanged and keeps the row's other cells", () => {
    const one = withPreference(DEFAULT_PREFERENCES, "reminder", "email", "off");
    const two = withPreference(one, "reminder", "webPush", "off");
    expect(DEFAULT_PREFERENCES.matrix).toEqual({});
    expect(two.matrix["reminder"]).toEqual({ email: "off", webPush: "off" });
    expect(two.digest).toBe("instant");
  });

  it("rows: the backend's kinds, the matrix's and the seen ones once each, * last", () => {
    const prefs = withPreference(DEFAULT_PREFERENCES, "assignment", "inApp", "off");
    expect(preferenceKinds(prefs, ["reminder", "assignment", "share.granted"])).toEqual([
      ...SERVER_KINDS,
      "assignment",
      "reminder",
      ANY_KIND,
    ]);
  });
});
