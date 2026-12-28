<script lang="ts">
  /**
   * A role `<select>` of the Share dialog (spec 06-persistence-sync §9.3), native so keyboard and
   * screen readers behave as everywhere; `onchange` carries the role picked, and the select shows
   * `value` until that changes (a refused role change).
   */
  import type { Role } from "@/core";
  import { fieldSelect } from "@/shell-common/classes";
  import { roleLabel } from "@/shell-common/share";
  import type { ShellStrings } from "@/shell-common/strings";
  import { inputValue } from "@/shell-common/inputEvents";

  let {
    value,
    roles,
    label,
    disabled = false,
    strings,
    onchange,
  }: {
    value: Role;
    roles: readonly Role[];
    label: string;
    disabled?: boolean;
    strings: ShellStrings;
    onchange?: (role: Role) => void;
  } = $props();
  const onChange = (event: Event) => {
    const next = roles.find((role) => role === inputValue(event));
    if (next) onchange?.(next);
    if (event.target instanceof HTMLSelectElement) event.target.value = value;
  };
</script>

<select aria-label={label} {value} {disabled} class={fieldSelect} onchange={onChange}>
  {#each roles as role (role)}
    <option value={role}>{roleLabel(strings, role)}</option>
  {/each}
</select>
