<script lang="ts">
  /**
   * `<ChlorofilWorkspace>` for Svelte 5 (decision 222): `<chlorofil-workspace>` with the
   * props of svelte.ts. Each property input is a `$derived` value, so the element gets it again
   * only when it changes identity; Svelte sets custom-element properties and attributes before
   * the element is inserted, so it starts once with them. The element's events call the
   * lowercase callback props with their `detail`.
   */
  import {
    type ChlorofilWorkspace as WorkspaceElement,
    defineChlorofilElements,
  } from "@/elements/workspace";
  import { workspaceAttributes, workspaceEventDetail, workspacePropertyValue } from "./workspace";
  import type { ChlorofilWorkspaceProps } from "./svelte";

  let {
    registry,
    storage,
    directory,
    options,
    iconResolver,
    class: className,
    onfocuschange,
    onthemechange,
    onsaveerror,
    onsyncstatus,
    ontoolcalled,
    onworkspacechange,
    onerror,
    ...attributeInputs
  }: ChlorofilWorkspaceProps = $props();

  defineChlorofilElements();

  let workspace: WorkspaceElement | undefined = $state();
  const registryValue = $derived(workspacePropertyValue("registry", registry));
  const storageValue = $derived(workspacePropertyValue("storage", storage));
  const directoryValue = $derived(workspacePropertyValue("directory", directory));
  const optionsValue = $derived(workspacePropertyValue("options", options));
  const iconResolverValue = $derived(workspacePropertyValue("iconResolver", iconResolver));
  const attributes = $derived(workspaceAttributes(attributeInputs));

  export function element(): WorkspaceElement | undefined {
    return workspace;
  }

  export function focusCard(id: string): void {
    workspace?.focusCard(id);
  }

  export function hold(reason: string) {
    return workspace?.hold(reason);
  }
</script>

<chlorofil-workspace
  bind:this={workspace}
  class={className}
  registry={registryValue}
  storage={storageValue}
  directory={directoryValue}
  options={optionsValue}
  iconResolver={iconResolverValue}
  storage-key={attributes["storage-key"]}
  routing={attributes["routing"]}
  layout={attributes["layout"]}
  layout-user-can-change={attributes["layout-user-can-change"]}
  workspaces={attributes["workspaces"]}
  workspace-id={attributes["workspace-id"]}
  motion-scale={attributes["motion-scale"]}
  onchlorofil-focus-change={(event: Event) =>
    onfocuschange?.(workspaceEventDetail("focusChange", event))}
  onchlorofil-theme-change={(event: Event) =>
    onthemechange?.(workspaceEventDetail("themeChange", event))}
  onchlorofil-save-error={(event: Event) =>
    onsaveerror?.(workspaceEventDetail("saveError", event))}
  onchlorofil-sync-status={(event: Event) =>
    onsyncstatus?.(workspaceEventDetail("syncStatus", event))}
  onchlorofil-tool-called={(event: Event) =>
    ontoolcalled?.(workspaceEventDetail("toolCalled", event))}
  onchlorofil-workspace-change={(event: Event) =>
    onworkspacechange?.(workspaceEventDetail("workspaceChange", event))}
  onerror={(event: Event) => onerror?.(workspaceEventDetail("error", event))}
></chlorofil-workspace>
