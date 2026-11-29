/**
 * The bulk bar (spec 03-views §3.3, 05-shell §4.10), as the React shell's `BulkBar`: a `toolbar`
 * named "Selected cards" (`data-bulk-bar`) with the count (a polite live line) and the bulk
 * items (`data-bulk`, shell-common `bulkItems`), each one registry call with the selection; a
 * refused item is `aria-disabled` with its reason.
 *
 * @jsxImportSource solid-js
 */
import { createMemo, type JSX } from "solid-js";
import type { CardId, IconRef, WorkspaceState } from "@/core";
import { bulkBar, bulkButton } from "@/shell-common/classes";
import { type BulkItem, bulkItems, selectedText } from "@/shell-common/selection";
import { KeyedFor } from "./dom";
import { Icon } from "./Icon";
import { toolsAccessor } from "./reactive";
import type { SolidShell } from "./shell";

export function BulkBar(props: {
  shell: SolidShell;
  state: WorkspaceState;
  ids: readonly CardId[];
}): JSX.Element {
  const { shell } = props;
  const { registry, config } = shell.context;
  const revision = toolsAccessor(registry);
  const items = createMemo(() => {
    revision();
    return bulkItems(registry, config.strings, props.state, props.ids, {
      openPicker: shell.actions.openPicker,
    });
  });
  const iconOf = (item: BulkItem): IconRef =>
    typeof item.icon === "string" ? { name: item.icon } : item.icon;
  const run = (item: BulkItem) => {
    if (item.disabledReason === null) item.onSelect();
  };
  return (
    <div role="toolbar" aria-label={config.strings.bulkActions} data-bulk-bar="" class={bulkBar}>
      <span role="status" aria-live="polite" class="font-medium">
        {selectedText(config.strings, props.ids.length)}
      </span>
      <KeyedFor each={items()} by={(item) => item.key}>
        {(item) => (
          <button
            type="button"
            data-bulk={item().key}
            aria-disabled={item().disabledReason !== null ? "true" : undefined}
            title={item().disabledReason ?? undefined}
            aria-description={item().disabledReason ?? undefined}
            class={bulkButton}
            on:click={() => run(item())}
          >
            <Icon icon={iconOf(item())} px={14} resolver={shell.iconResolver} />
            {item().label}
          </button>
        )}
      </KeyedFor>
    </div>
  );
}
