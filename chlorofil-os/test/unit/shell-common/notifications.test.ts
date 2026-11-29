/**
 * The Notifications settings' shared rules (spec 05-shell §5, decision 126) every shell renders
 * from: the connectors a channel can be added from, a channel list refused for access, and the
 * quiet hours a change leaves.
 */
import { describe, expect, it } from "vitest";
import type { Connector } from "@/core/notifications";
import { ProblemError } from "@/core/sync/problem";
import { addableConnectors, channelsRefused, withQuietHours } from "@/shell-common/notifications";

const connector = (
  kind: string,
  connect: Connector["connect"],
  targets: Connector["targets"],
): Connector => ({ kind, title: kind, connect, targets });

const problem = (status: number) =>
  new ProblemError({ type: "about:blank", title: "Refused", status });

describe("notification settings rules", () => {
  it("offers the form and OAuth connectors of the target, never a `none` one", () => {
    const all = [
      connector("email", "form", ["user", "workspace"]),
      connector("slack", "oauth", ["workspace"]),
      connector("webpush", "none", ["user"]),
    ];
    expect(addableConnectors(all, "user").map((c) => c.kind)).toEqual(["email"]);
    expect(addableConnectors(all, "workspace").map((c) => c.kind)).toEqual(["email", "slack"]);
  });

  it("reads 403, 404 and 501 as no workspace channels, anything else as a failure", () => {
    expect(channelsRefused(problem(403))).toBe(true);
    expect(channelsRefused(problem(404))).toBe(true);
    expect(channelsRefused(problem(501))).toBe(true);
    expect(channelsRefused(problem(500))).toBe(false);
    expect(channelsRefused(new Error("offline"))).toBe(false);
  });

  it("keeps quiet hours only once start, end and zone are set, the zone defaulted", () => {
    const prefs = { matrix: {}, digest: "instant" as const };
    const started = withQuietHours(prefs, { start: "22:00" }, "Europe/Berlin");
    expect(started.quietHours).toBeUndefined();
    const set = withQuietHours(
      { ...prefs, quietHours: { start: "22:00", end: "", tz: "Europe/Berlin" } },
      { end: "07:00" },
      "UTC",
    );
    expect(set.quietHours).toEqual({ start: "22:00", end: "07:00", tz: "Europe/Berlin" });
    expect(withQuietHours(prefs, { start: "22:00", end: "07:00" }, "UTC").quietHours).toEqual({
      start: "22:00",
      end: "07:00",
      tz: "UTC",
    });
    expect(withQuietHours(set, { start: "" }, "UTC").quietHours).toBeUndefined();
  });
});
