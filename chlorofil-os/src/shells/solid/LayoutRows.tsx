/**
 * `list` rows and leaf rows in a multi-selectable listbox named by the layout's owner.
 *
 * @jsxImportSource solid-js
 */
import type { JSX } from "solid-js";
import { layoutRows } from "@/shell-common/classes";
import type { LayoutItem } from "@/shell-common/layouts";
import { KeyedFor } from "./dom";
import { type LayoutSelection } from "./layouts";
import { LayoutRow } from "./LayoutRow";
import type { SolidShell } from "./shell";

export function LayoutRows(props: {
  shell: SolidShell;
  items: readonly LayoutItem[];
  label: string;
  selection: LayoutSelection;
  query?: boolean | undefined;
}): JSX.Element {
  return (
    <div role="listbox" aria-multiselectable="true" aria-label={props.label} class={layoutRows}>
      <KeyedFor each={props.items} by={(item) => item.id}>
        {(item) => (
          <LayoutRow
            shell={props.shell}
            item={item()}
            selection={props.selection}
            query={props.query}
          />
        )}
      </KeyedFor>
    </div>
  );
}
