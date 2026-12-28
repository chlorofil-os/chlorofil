<script lang="ts">
  /**
   * The empty state (spec 05-shell §1.3, decision 319), as the React shell's `EmptyTenantDialog`:
   * while the active tenant has no workspace, a modal dialog that does not close (no `ondismiss`,
   * so Escape and the backdrop leave it open), with its title and text, the tenant picker (more
   * than one tenant) and a title field with New workspace (`workspace.directory.create`).
   */
  import { cn } from "@/lib/cn";
  import { fieldInput } from "@/shell-common/classes";
  import { createWorkspace, emptyTenantView } from "@/shell-common/tenancy";
  import { textButton } from "@/shell-common/dialogParts";
  import { inputValue } from "@/shell-common/inputEvents";
  import { workspacesCurrent } from "./reactive.svelte";
  import type { SvelteShell } from "./shell";
  import ModalDialog from "./ModalDialog.svelte";
  import TenantPicker from "./TenantPicker.svelte";

  let { shell }: { shell: SvelteShell } = $props();
  const { registry, config } = shell.context;
  const { strings } = config;
  const uid = $props.id();
  const titleId = `${uid}-title`;
  const rootState = workspacesCurrent(shell.workspaces?.root);
  const view = $derived(rootState.current ? emptyTenantView(rootState.current, strings) : null);
  let title = $state("");
  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    void createWorkspace(registry, title).then((done) => {
      if (done) title = "";
    });
  };
</script>

{#if view}
  <ModalDialog
    labelledBy={titleId}
    panelClass="flex w-full max-w-md flex-col gap-4 rounded-xl bg-card p-6 text-card-foreground shadow-2xl"
  >
    <div data-empty-tenant={view.tenantId} class="flex flex-col gap-4">
      <h2 id={titleId} class="text-lg font-semibold text-foreground">{view.title}</h2>
      <p class="text-sm text-muted-foreground">{view.body}</p>
      <TenantPicker {shell} />
      <form class="flex gap-2" onsubmit={submit}>
        <input
          type="text"
          class={cn(fieldInput, "min-w-0 flex-1")}
          aria-label={strings.newWorkspacePlaceholder}
          placeholder={strings.newWorkspacePlaceholder}
          value={title}
          oninput={(event) => {
            title = inputValue(event);
          }}
        />
        <button type="submit" class={textButton("primary")}>{strings.newWorkspace}</button>
      </form>
    </div>
  </ModalDialog>
{/if}
