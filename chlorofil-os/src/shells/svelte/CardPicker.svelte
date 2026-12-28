<script lang="ts">
  /**
   * The card picker's dialog (spec 05-shell §4.5, §4.9; pickerController.ts): a Move / Copy radio
   * group (none in link mode), a filter field (APG combobox) and the list of cards.
   */
  import { onMount, tick } from "svelte";
  import { controllerStart, controllerState } from "@/bindings/svelte";
  import { cn } from "@/lib/cn";
  import { fieldInput, focusRing, scrollArea } from "@/shell-common/classes";
  import { PICKER_MODES, type PickerMode } from "@/shell-common/picker";
  import { createPickerController } from "@/shell-common/pickerController";
  import type { PickerRequest } from "@/shell-common/tools/ui";
  import { textButton } from "@/shell-common/dialogParts";
  import { inputValue } from "@/shell-common/inputEvents";
  import type { SvelteShell } from "./shell";
  import Icon from "./Icon.svelte";
  import ModalDialog from "./ModalDialog.svelte";

  let {
    shell,
    request,
    onclose,
  }: { shell: SvelteShell; request: PickerRequest; onclose?: () => void } = $props();
  const { strings } = shell.context.config;
  const picker = createPickerController(shell.context, request, () => onclose?.());
  onMount(() => controllerStart(picker));
  const snapshot = controllerState(picker);
  const view = $derived(snapshot.current);
  const uid = $props.id();
  const titleId = `${uid}-title`;
  const listId = `${uid}-list`;
  const optionId = `${uid}-option`;
  let input: HTMLInputElement | undefined = $state();
  const modeButtons: HTMLButtonElement[] = $state([]);
  const rowId = (i: number) => `${optionId}-${String(i)}`;
  const modeLabel = (value: PickerMode) =>
    value === "move" ? strings.pickerMove : strings.pickerCopy;
  const onInputKey = (event: KeyboardEvent) => {
    const { handled, shown } = picker.key(event.key);
    if (!handled) return;
    event.preventDefault();
    if (shown !== undefined)
      document.getElementById(rowId(shown))?.scrollIntoView({ block: "nearest" });
  };
  const onModeKey = (event: KeyboardEvent) => {
    const next = picker.modeKey(event.key);
    if (!next) return;
    event.preventDefault();
    void tick().then(() => modeButtons[PICKER_MODES.indexOf(next)]?.focus());
  };
  const onInput = (event: Event) => picker.setQuery(inputValue(event));
</script>

<ModalDialog
  labelledBy={titleId}
  placement="top"
  initialFocus={() => input}
  panelClass="p-0"
  ondismiss={() => onclose?.()}
>
  <div class="flex min-h-0 flex-1 flex-col gap-3 p-4">
    <h2 id={titleId} class="shrink-0 truncate text-lg font-semibold text-foreground">
      {view.title}
    </h2>
    {#if request.mode !== "link"}
      <div
        role="radiogroup"
        aria-label={strings.pickerMode}
        class="inline-flex shrink-0 self-start rounded-sm border border-border p-0.5"
      >
        {#each PICKER_MODES as value, i (value)}
          <button
            bind:this={modeButtons[i]}
            type="button"
            role="radio"
            aria-checked={view.mode === value ? "true" : "false"}
            tabindex={view.mode === value ? 0 : -1}
            class={cn(
              "rounded-sm px-3 py-1 text-sm font-medium transition-colors",
              focusRing,
              view.mode === value
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
            onclick={() => picker.setMode(value)}
            onkeydown={onModeKey}
          >
            {modeLabel(value)}
          </button>
        {/each}
      </div>
    {/if}
    <input
      bind:this={input}
      type="text"
      role="combobox"
      aria-label={strings.pickerFilter}
      aria-expanded="true"
      aria-controls={listId}
      aria-autocomplete="list"
      aria-activedescendant={view.rows[view.active] ? rowId(view.active) : undefined}
      placeholder={strings.pickerFilter}
      spellcheck={false}
      value={view.query}
      class={cn(fieldInput, "w-full shrink-0")}
      oninput={onInput}
      onkeydown={onInputKey}
    />
    <div
      id={listId}
      role="listbox"
      aria-label={strings.pickerList}
      class={cn("min-h-0 flex-1 overflow-y-auto rounded-sm border border-border py-1", scrollArea)}
      onmouseleave={() => picker.hover(null)}
    >
      {#each view.rows as row, i (row.id)}
        <div
          id={rowId(i)}
          role="option"
          aria-selected={i === view.active ? "true" : "false"}
          aria-disabled={row.reason !== null ? "true" : undefined}
          aria-label={row.label}
          aria-description={row.reason ?? undefined}
          title={row.reason ?? undefined}
          data-picker-id={row.id}
          style:padding-left={`${String(row.indent)}px`}
          class={cn(
            "flex min-h-8 cursor-default items-center gap-2 py-1 pr-3 text-sm [@media(pointer:coarse)]:min-h-11",
            i === view.lit && "bg-accent",
            row.reason !== null ? "text-muted-foreground" : "text-foreground",
          )}
          onpointermove={() => picker.hover(i)}
          onmousedown={(event) => event.preventDefault()}
          onclick={() => picker.click(i)}
        >
          <Icon
            icon={row.icon}
            px={16}
            iconClass="shrink-0 text-muted-foreground"
            resolver={shell.iconResolver}
          />
          <span class="min-w-0 truncate">{row.title}</span>
          {#if row.location}
            <span class="min-w-0 shrink truncate text-xs text-muted-foreground">{row.location}</span>
          {/if}
          {#if row.reason !== null && i === view.lit}
            <span data-picker-reason="" class="ml-auto shrink-0 text-xs italic">{row.reason}</span>
          {/if}
        </div>
      {/each}
    </div>
    <p aria-live="polite" class="shrink-0 text-sm text-destructive empty:hidden">{view.error}</p>
    <div class="flex shrink-0 justify-end">
      <button type="button" class={textButton()} onclick={() => onclose?.()}>
        {strings.cancel}
      </button>
    </div>
  </div>
</ModalDialog>
