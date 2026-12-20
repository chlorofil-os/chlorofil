import { expect, it } from "vitest";
import { isoDay } from "@/shell-common/layouts";

it("accepts real calendar dates and keeps the date prefix of timestamps", () => {
  expect(isoDay("2024-02-29")).toBe("2024-02-29");
  expect(isoDay("2024-02-29T23:30:00-08:00")).toBe("2024-02-29");
});

it.each(["2025-02-29", "2024-02-30", "2025-04-31", "2025-13-01"])(
  "treats %s as undated in calendar and timeline layouts",
  (day) => {
    expect(isoDay(day)).toBeUndefined();
  },
);
