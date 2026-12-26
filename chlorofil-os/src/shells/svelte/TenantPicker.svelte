<script lang="ts">
  /**
   * The tenant picker (spec 05-shell §1.3, decision 317), as the React shell's `TenantPicker`: a
   * `select` of the tenants, the active one chosen, a choice a `workspace.tenant.open` call;
   * nothing with one tenant.
   */
  import { tenantPickerSelect } from "@/shell-common/classes";
  import { openTenant, tenantChoices } from "@/shell-common/tenancy";
  import { inputValue } from "./dialogs.svelte";
  import { workspacesCurrent } from "./reactive.svelte";
  import type { SvelteShell } from "./shell";

  let { shell }: { shell: SvelteShell } = $props();
  const { registry, config } = shell.context;
  const rootState = workspacesCurrent(shell.workspaces?.root);
  const tenants = $derived(rootState.current ? tenantChoices(rootState.current) : null);
</script>

{#if tenants}
  <label class="flex items-center gap-2 text-sm text-muted-foreground">
    {config.strings.tenantPicker}
    <select
      data-tenant-picker=""
      class={tenantPickerSelect}
      value={tenants.find((t) => t.checked)?.id ?? ""}
      onchange={(event) => void openTenant(registry, inputValue(event))}
    >
      {#each tenants as tenant (tenant.id)}
        <option value={tenant.id}>{tenant.label}</option>
      {/each}
    </select>
  </label>
{/if}
