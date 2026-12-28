/**
 * The Invalid data full view of every shell (spec 02-card-types §2.1 data lifecycle): the notice,
 * the stored data as read-only JSON and "Reset to default" after a confirmation (spec 03-views §1
 * rule 8: the dialog is inside the view). A framework-free card view mounted through the shared
 * mount loop, so the reset is the card's own `ctx.setData`.
 */
import type { CardTypeDef, CardView, FullContext, IconRef } from "@/core";
import { cn } from "@/lib/cn";
import { scrollArea } from "./classes";
import { fill, type ShellStrings, typeLabel } from "./strings";
import { confirmDialog, textButton } from "./dialog";
import { h, iconElement, type IconResolver } from "./dom";
import { oncePerPair } from "./wordedViews";

const ICON: IconRef = { name: "file-warning" };

/**
 * The Invalid data full view of `def`'s cards in `strings`' wording, made once per pair. Without a
 * `resolver` the shell draws the icon (`ctx.mountIcon`).
 */
export const invalidDataView = oncePerPair(
  (
    def: CardTypeDef,
    strings: ShellStrings,
    resolver?: IconResolver,
  ): CardView<FullContext> => ({
    mount(container, ctx) {
      let current = ctx;
      const icon = resolver
        ? iconElement(ICON, resolver, 32, "text-destructive")
        : h("span", { class: "flex text-destructive" });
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
            icon,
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
      const drawn = resolver ? undefined : ctx.mountIcon(icon, ICON, 32);
      draw();
      return {
        update(next) {
          current = next;
          draw();
        },
        unmount() {
          drawn?.unmount();
          container.replaceChildren();
        },
      };
    },
  }),
);
