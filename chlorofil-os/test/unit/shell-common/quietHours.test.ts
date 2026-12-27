/**
 * The quiet hours inputs of the Notifications settings (spec 05-shell §5.3): entered one field at a
 * time they stay in the draft, and only complete ones (the contract needs start, end and zone) are
 * saved.
 */
import { describe, expect, it } from "vitest";
import { preferencesToSave, quietHoursDraft } from "@/shell-common/notifications";

const PREFS = { matrix: {}, digest: "instant" as const };

describe("quiet hours entered one field at a time", () => {
  it("keeps each field until both are set, then saves them", () => {
    const from = quietHoursDraft(PREFS, { start: "22:00" }, "Europe/Berlin");
    expect(from.quietHours).toEqual({ start: "22:00", end: "", tz: "Europe/Berlin" });
    expect(preferencesToSave(from, "Europe/Berlin").quietHours).toBeUndefined();
    const both = quietHoursDraft(from, { end: "07:00" }, "Europe/Berlin");
    expect(preferencesToSave(both, "Europe/Berlin").quietHours).toEqual({
      start: "22:00",
      end: "07:00",
      tz: "Europe/Berlin",
    });
  });

  it("clearing one field keeps the other in the draft; a cleared zone saves the browser's", () => {
    const set = { ...PREFS, quietHours: { start: "22:00", end: "07:00", tz: "UTC" } };
    const cleared = quietHoursDraft(set, { start: "" }, "UTC");
    expect(cleared.quietHours).toEqual({ start: "", end: "07:00", tz: "UTC" });
    expect(preferencesToSave(cleared, "UTC")).toEqual(PREFS);
    const zoneless = quietHoursDraft(set, { tz: "" }, "Asia/Tokyo");
    expect(preferencesToSave(zoneless, "Asia/Tokyo").quietHours?.tz).toBe("Asia/Tokyo");
    expect(preferencesToSave(PREFS, "UTC")).toEqual(PREFS);
  });
});
