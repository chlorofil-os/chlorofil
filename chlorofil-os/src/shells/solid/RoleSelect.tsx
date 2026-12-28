/**
 * A role `<select>` of the Share dialog (spec 06-persistence-sync §9.3), native so keyboard and
 * screen readers behave as everywhere; `onChange` gets the role picked.
 *
 * @jsxImportSource solid-js
 */
import { For, type JSX } from "solid-js";
import type { Role } from "@/core";
import { fieldSelect } from "@/shell-common/classes";
import { roleLabel } from "@/shell-common/share";
import type { ShellStrings } from "@/shell-common/strings";
import { inputValue } from "@/shell-common/inputEvents";

export function RoleSelect(props: {
  value: Role;
  roles: readonly Role[];
  label: string;
  disabled?: boolean | undefined;
  strings: ShellStrings;
  onChange: (role: Role) => void;
}): JSX.Element {
  const onChange = (event: Event) => {
    const next = props.roles.find((role) => role === inputValue(event));
    if (next) props.onChange(next);
  };
  return (
    <select
      aria-label={props.label}
      value={props.value}
      disabled={props.disabled ?? false}
      class={fieldSelect}
      on:change={onChange}
    >
      <For each={props.roles}>
        {(role) => (
          <option value={role} selected={role === props.value}>
            {roleLabel(props.strings, role)}
          </option>
        )}
      </For>
    </select>
  );
}
