<script lang="ts">
  /**
   * The quick switcher and command palette (spec 05-shell §2.7, §7; 10-shell-conformance §3.5
   * "switcher"), as the React shell's `QuickSwitcher`: while the switcher controller is open, a
   * top-anchored modal "Jump to card" (built anew per opening) with a `combobox` input
   * (`aria-activedescendant`, `aria-autocomplete="list"`) over a `listbox` of the controller's
   * groups of options, or the argument form of a chosen command; its "N results" in a polite live
   * region. Escape or a press on the backdrop closes it, and focus returns where it was (the stage
   * heading when that is gone). The state, keys and choices are the controller's.
   */
  import { tick } from "svelte";
  import { controllerState } from "@/bindings/svelte";
  import { cn } from "@/lib/cn";
  import { nothingFocused } from "@/lib/dom";
  import { menuGroupLabel, scrollArea } from "@/shell-common/classes";
  import { focusStageHeading } from "@/shell-common/stageHeading";
  import { jumpLabel } from "@/shell-common/strings";
  import { watch } from "./reactive.svelte";
  import type { SvelteShell } from "./shell";
  import {
    type NumberedGroup,
    numberedGroups,
    SWITCHER_LIST_ID as listId,
    switcherOptionId as optionId,
  } from "@/shell-common/switcherView";
  import CommandForm from "./CommandForm.svelte";
  import ModalDialog from "./ModalDialog.svelte";
  import SwitcherOption from "./SwitcherOption.svelte";

  let { shell }: { shell: SvelteShell } = $props();
  const { switcher } = shell;
  const { strings } = shell.context.config;
  const switcherState = controllerState(switcher);
  const snapshot = $derived(switcherState.current);
  let input: HTMLInputElement | undefined = $state();
  const label = jumpLabel(strings);
  watch(
    () => snapshot.activeIndex,
    (index) => {
      if (index >= 0)
        document.getElementById(optionId(index))?.scrollIntoView({ block: "nearest" });
    },
  );
  const dismiss = () => {
    switcher.close();
    requestAnimationFrame(() => {
      if (nothingFocused()) focusStageHeading();
    });
  };
  const onInput = (event: Event) => {
    if (event.target instanceof HTMLInputElement) switcher.setQuery(event.target.value);
  };
  const onKeydown = (event: KeyboardEvent) => {
    if (switcher.key(event.key)) event.preventDefault();
  };
  const back = () => {
    switcher.back();
    void tick().then(() => input?.focus());
  };
</script>

{#snippet option(row: NumberedGroup["options"][number])}
  <SwitcherOption
    id={optionId(row.index)}
    {shell}
    option={row.option}
    active={row.index === snapshot.activeIndex}
    onhover={() => switcher.setActive(row.index)}
    onchoose={() => switcher.choose(row.option)}
  />
{/snippet}

{#if snapshot.open}
  {#key snapshot.session}
    <ModalDialog {label} placement="top" initialFocus={() => input} ondismiss={dismiss}>
      {#if snapshot.form}
        <CommandForm
          form={snapshot.form}
          {strings}
          formId="chlorofil-switcher-form"
          setField={switcher.setField}
          run={switcher.run}
          onback={back}
        />
      {:else}
        <div class="shrink-0 border-b border-border p-3">
          <input
            bind:this={input}
            role="combobox"
            aria-expanded={snapshot.options.length > 0 ? "true" : "false"}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={snapshot.activeIndex < 0
              ? undefined
              : optionId(snapshot.activeIndex)}
            aria-label={label}
            placeholder={strings.jumpPlaceholder}
            spellcheck={false}
            value={snapshot.query}
            class="w-full bg-transparent px-1 py-1 text-base text-foreground placeholder:text-muted-foreground focus:outline-none"
            oninput={onInput}
            onkeydown={onKeydown}
          />
        </div>
        <div
          id={listId}
          role="listbox"
          aria-label={strings.cardsSection}
          class={cn("min-h-0 flex-1 overflow-y-auto p-1", scrollArea)}
        >
          {#each numberedGroups(snapshot.groups) as group (group.label || "results")}
            {#if group.label}
              <div role="group" aria-label={group.label}>
                <div aria-hidden="true" class={menuGroupLabel}>{group.label}</div>
                {#each group.options as row (row.option.key)}
                  {@render option(row)}
                {/each}
              </div>
            {:else}
              {#each group.options as row (row.option.key)}
                {@render option(row)}
              {/each}
            {/if}
          {/each}
          {#if snapshot.hint !== null}
            <p class="px-3 py-6 text-center text-sm text-muted-foreground">{snapshot.hint}</p>
          {/if}
        </div>
      {/if}
      <div aria-live="polite" class="sr-only">{snapshot.announcement}</div>
    </ModalDialog>
  {/key}
{/if}
