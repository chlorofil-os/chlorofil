/**
 * The title draft cap (spec 05-shell §4.3): `capTitleDraft` holds a draft to `MAX_TITLE_LENGTH`
 * characters, counted without the surrounding whitespace.
 */
import { describe, expect, it } from "vitest";
import { capTitleDraft, MAX_TITLE_LENGTH } from "@/core/naming";

describe("capTitleDraft (spec 05-shell §4.3)", () => {
  const full = "x".repeat(MAX_TITLE_LENGTH);

  it("leaves surrounding whitespace out of the count", () => {
    const draft = `   ${full}   `;
    expect(capTitleDraft(draft)).toBe(draft);
  });

  it("cuts a longer draft to the limit after its leading whitespace", () => {
    const capped = capTitleDraft(`  ${full}yz `);
    expect(capped).toBe(`  ${full}`);
    expect(capped.trim()).toHaveLength(MAX_TITLE_LENGTH);
  });

  it("takes a smaller limit", () => {
    expect(capTitleDraft(" abcdef ", 3)).toBe(" abc");
  });
});
