/**
 * Plus (spec 05-shell §4.2), `<chlorofil-lit-add-button>`, as the Solid shell's `AddButton`: named
 * `label`; with at most one entry the card accepts now it adds it without a menu, else opens a
 * `PopupMenu` listing them.
 */
import { html, nothing, type PropertyDeclarations, type TemplateResult } from "lit";
import { keyed } from "lit/directives/keyed.js";
import type { CardNode, CardTypeDef } from "@/core";
import { addEntries, templateChoices } from "@/shell-common/controls";
import type { MenuEntry } from "@/shell-common/menuEntries";
import { iconButton } from "./controls";
import { ShellElement } from "./element";
import { MenuButton, popupMenu } from "./menu";
import type { LitShell } from "./shell";

export class LitAddButton extends ShellElement {
  static override properties: PropertyDeclarations = {
    shell: { attribute: false },
    node: { attribute: false },
    label: {},
    types: { attribute: false },
    size: {},
    reason: { attribute: false },
    onAdd: { attribute: false },
  };

  declare shell: LitShell;
  declare node: CardNode;
  declare label: string;
  declare types: readonly CardTypeDef[];
  declare size: "xs" | "sm";
  declare reason: string | null | undefined;
  declare onAdd: (() => void) | undefined;

  private readonly button = new MenuButton(this, () => {
    const choices = this.entries();
    if (choices.length > 1) return false;
    const only = choices[0];
    if (only?.kind === "item") only.onSelect();
    return true;
  });

  constructor() {
    super();
    this.size = "sm";
    this.types = [];
  }

  private entries(): MenuEntry[] {
    const { registry, store, config } = this.shell.context;
    const node = this.node;
    return addEntries(registry, config.strings, node, this.types, store.getState().tree).map(
      (entry) => ({
        kind: "item",
        key: entry.type,
        label: entry.label,
        icon: entry.icon,
        onSelect: () => {
          this.onAdd?.();
          this.shell.actions.add(node.id, entry);
        },
      }),
    );
  }

  protected override render(): TemplateResult {
    const shell = this.shell;
    const { store, registry } = shell.context;
    const many =
      this.types.length + templateChoices(registry, this.node, store.getState().tree).length > 1;
    const opened = this.button.opened();
    return html`${iconButton({
      icon: "plus",
      label: this.label,
      size: this.size,
      reason: this.reason,
      resolver: shell.iconResolver,
      attrs: many ? this.button.aria() : undefined,
      onPress: (event) => {
        if (!this.reason) this.button.onClick(event);
      },
      onKeyDown: (event) => {
        if (many && !this.reason) this.button.onKeyDown(event);
      },
    })}
    ${opened
      ? keyed(
          this.button.session,
          popupMenu({
            id: this.button.id,
            label: this.label,
            entries: this.entries(),
            anchor: opened.opener,
            initialFocus: opened.focus,
            opener: opened.opener,
            resolver: shell.iconResolver,
            onClose: this.button.close,
          }),
        )
      : nothing}`;
  }
}
