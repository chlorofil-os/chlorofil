/**
 * Table columns (spec 03-views §3.1, decision 276): `options.columns` that name no title column get
 * it first, the rest in the author's order; named columns that hold it keep their order; the
 * Settings columns editor (`columnList`) lists the same columns.
 */
import { describe, expect, it } from "vitest";
import type { LayoutColumn } from "@/core";
import { tableColumns } from "@/shell-common/layouts";
import { columnList } from "@/shell-common/layoutSettings";
import { DEFAULT_SHELL_STRINGS } from "@/shell-common/strings";
import { build, registerTestTypes } from "../core/fixtures";

registerTestTypes();

const state = build();
const TITLE: LayoutColumn = { ref: { meta: "title" } };
const STATUS: LayoutColumn = { ref: { fact: "status" } };
const DUE: LayoutColumn = { ref: { fact: "due" }, label: "Due" };

/** The refs `tableColumns` draws for `columns`. */
const drawn = (columns: readonly LayoutColumn[]) =>
  tableColumns(state, [], { columns }, DEFAULT_SHELL_STRINGS, true).map((c) => c.column?.ref);

describe("table columns keep a title (decision 276)", () => {
  it("prepends the title to named columns without it", () => {
    expect(drawn([STATUS, DUE])).toEqual([TITLE.ref, STATUS.ref, DUE.ref]);
    expect(tableColumns(state, [], { columns: [STATUS] }, DEFAULT_SHELL_STRINGS, true)[0]).toEqual(
      expect.objectContaining({ label: DEFAULT_SHELL_STRINGS.layoutTitleColumn }),
    );
  });

  it("keeps the author's order when the title is named", () => {
    expect(drawn([STATUS, TITLE, DUE])).toEqual([STATUS.ref, TITLE.ref, DUE.ref]);
  });

  it("lists the same columns in the Settings editor", () => {
    expect(columnList({ columns: [STATUS, DUE] }, [])).toEqual([TITLE, STATUS, DUE]);
    expect(columnList({ columns: [DUE, TITLE] }, [])).toEqual([DUE, TITLE]);
  });
});
