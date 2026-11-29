/**
 * `isApplePlatform` (spec 05-shell §2.6): the User-Agent Client Hints platform wins where the
 * browser has it, otherwise the user agent string decides. Runs under stubbed `navigator` values.
 */
import { afterEach, describe, expect, it } from "vitest";
import { isApplePlatform } from "@/core/browser/keys";

const MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/130 Safari/537.36";
const WIN = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130 Safari/537.36";
const LIN = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130 Safari/537.36";
const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile Safari/604.1";

/** Each case: its name, the Client Hints data (none when undefined), the user agent, the result. */
const CASES: [string, { platform: string } | undefined, string, boolean][] = [
  ["hints macOS, UA Windows", { platform: "macOS" }, WIN, true],
  ["hints Windows, UA Mac (spoofed)", { platform: "Windows" }, MAC, false],
  ["hints Linux, UA Linux", { platform: "Linux" }, LIN, false],
  ["hints Android", { platform: "Android" }, LIN, false],
  ["no hints, UA Mac (Safari/Firefox)", undefined, MAC, true],
  ["no hints, UA iPhone", undefined, IPHONE, true],
  ["no hints, UA Windows", undefined, WIN, false],
  [
    'no hints, UA with "machine" word',
    undefined,
    "Mozilla/5.0 (X11; Linux; machinery) iosystem",
    false,
  ],
  ["empty hints platform, UA Mac", { platform: "" }, MAC, true],
];

const original = Object.getOwnPropertyDescriptor(globalThis, "navigator");

afterEach(() => {
  if (original) Object.defineProperty(globalThis, "navigator", original);
  else Reflect.deleteProperty(globalThis, "navigator");
});

describe("isApplePlatform", () => {
  it.each(CASES)("%s", (_name, userAgentData, userAgent, expected) => {
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: { userAgent, ...(userAgentData ? { userAgentData } : {}) },
    });
    expect(isApplePlatform()).toBe(expected);
  });
});
