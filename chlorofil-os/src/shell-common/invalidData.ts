/**
 * The Invalid data full view of the Web Components and Vue shells (spec 02-card-types §2.1 data
 * lifecycle), as the React shell's `InvalidDataFull`: the notice, the stored data as read-only
 * JSON and "Reset to default" after a confirmation (spec 03-views §1 rule 8: the dialog is inside
 * the view). A framework-free card view mounted through the shared mount loop, so the reset is the
 * card's own `ctx.setData`.
 */
import type { CardTypeDef, CardView, FullContext } from "@/core";
import { cn } from "@/lib/cn";
import { scrollArea } from "./classes";
import { fill, type ShellStrings, typeLabel } from "./strings";
import { confirmDialog, textButton } from "./dialog";
import { h, iconElement, type IconResolver } from "./dom";

const made = new WeakMap<ShellStrings, WeakMap<CardTypeDef, CardView<FullContext>>>();

/** The Invalid data full view of `def`'s cards in `strings`' wording, made once per pair. */
export function invalidDataView(
  def: CardTypeDef,
  strings: ShellStrings,
  resolver: IconResolver | undefined,
): CardView<FullContext> {
  let views = made.get(strings);
  if (!views) {
    views = new WeakMap();
    made.set(strings, views);
  }
  let view = views.get(def);
  if (!view) {
    view = invalidView(def, strings, resolver);
    views.set(def, view);
  }
  return view;
}

function invalidView(
  def: CardTypeDef,
  strings: ShellStrings,
  resolver: IconResolver | undefined,
): CardView<FullContext> {
  return {
    mount(container, ctx) {
      let current = ctx;
      const json = h("pre", {
        "aria-label": strings.storedData,
        "data-invalid-data": "",
        class: cn(
          "max-h-96 overflow-auto rounded-lg border border-border bg-muted p-4 font-mono text-xs text-foreground",
          scrollArea,
        ),
      });
      const draw = () => {
        json.textContent = JSON.stringify(current.data, null, 2);
      };
      const reset = textButton(strings.resetData, "secondary", { "data-reset-data": "" });
      reset.addEventListener("click", () =>
        confirmDialog(
          container,
          {
            title: strings.resetDataTitle,
            message: fill(strings.resetDataBody, { type: typeLabel(strings, def) }),
            confirmLabel: strings.reset,
          },
          {
            cancelLabel: strings.cancel,
            name: "reset-data",
            onConfirm: () => void current.setData(def.defaultData()),
          },
        ),
      );
      container.append(
        h(
          "div",
          { class: "flex flex-col gap-4" },
          h(
            "div",
            { class: "flex flex-col items-center justify-center gap-3 p-6 text-center" },
            iconElement({ name: "file-warning" }, resolver, 32, "text-destructive"),
            h("p", { class: "font-medium text-destructive" }, strings.invalidDataTitle),
            h(
              "p",
              { class: "max-w-prose text-sm text-muted-foreground" },
              fill(strings.invalidDataBody, { type: typeLabel(strings, def) }),
            ),
          ),
          json,
          h("div", {}, reset),
        ),
      );
      draw();
      return {
        update(next) {
          current = next;
          draw();
        },
        unmount() {
          container.replaceChildren();
        },
      };
    },
  };
}
