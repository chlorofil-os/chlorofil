/**
 * CloudEvent types of the user stream `GET /me/stream` (contract/asyncapi.yaml, spec
 * 06-persistence-sync §7), hand-written. The client ignores unknown event types.
 */
import type { components } from "./openapi";

type Notification = components["schemas"]["Notification"];
type Watch = components["schemas"]["Watch"];
type Role = components["schemas"]["Role"];
type TenantRole = components["schemas"]["TenantRole"];

/** CloudEvents 1.0 structured-mode JSON envelope; `id` is the checkpoint. */
interface CloudEvent<T extends string, D> {
  specversion: "1.0";
  id: string;
  /** `/workspaces/{ws}`, or `/me` on the user stream. */
  source: string;
  type: T;
  /** Card id, for card events. */
  subject?: string;
  time: string;
  datacontenttype: "application/json";
  data: D;
}

export type NotificationCreatedEvent = CloudEvent<"notification.created", Notification>;
export type NotificationReadEvent = CloudEvent<
  "notification.read",
  { ids: string[]; readAt: string }
>;
export type NotificationDeletedEvent = CloudEvent<"notification.deleted", { id: string }>;

export type WatchChangedEvent = CloudEvent<"watch.changed", Watch>;
export type WatchDeletedEvent = CloudEvent<"watch.deleted", { id: string; workspaceId: string }>;
export type UserResetEvent = CloudEvent<"user.reset", { reason: "unknown-position" | "retention" }>;

/** A tenant's workspace list changed: re-list it (spec 06-persistence-sync §9.6). */
export type DirectoryChangedEvent = CloudEvent<"directory.changed", { tenantId: string }>;
/**
 * The user's root role in `workspaceId`, or without it the tenant role, is now `role`; `null` is
 * lost access (spec 06-persistence-sync §9.6).
 */
export type MembershipChangedEvent = CloudEvent<
  "membership.changed",
  { workspaceId?: string; tenantId: string; role: Role | TenantRole | null }
>;

export type UserStreamEvent =
  | NotificationCreatedEvent
  | NotificationReadEvent
  | NotificationDeletedEvent
  | WatchChangedEvent
  | WatchDeletedEvent
  | UserResetEvent
  | DirectoryChangedEvent
  | MembershipChangedEvent;
