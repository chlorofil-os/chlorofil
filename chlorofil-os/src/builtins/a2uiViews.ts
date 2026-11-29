/**
 * Views of the declarative UI card (spec 08-assistant §4, decision 179), framework-free DOM
 * (decision 220). The thumbnail renders the summary only (spec 02-card-types §1.1); the full view
 * renders the surface's components from the root with the fixed catalogue (core/a2ui.ts), nothing
 * else: no markup, scripts, styles or URLs from the data reach the DOM. Inputs write their path
 * through the `updateData` action and buttons record `userAction`, both as caller `ui`; a
 * read-only card (`ctx.readOnly`) disables them.
 */
import {
  type A2uiComponent,
  type A2uiData,
  childIds,
  componentName,
  readPath,
  resolveText,
} from "@/core/a2ui";
import {
  type CardView,
  type FullContext,
  isRefusal,
  type JsonObject,
  type ThumbnailContext,
} from "@/core";
import { cn } from "@/lib/cn";
import { focusRing } from "@/shell-common/classes";
import { h } from "@/shell-common/dom";
import type { ShellStrings } from "@/shell-common/strings";

/** The thumbnail: the summary text, or `strings`' wording of an empty surface. */
export function a2uiThumbnail(strings: ShellStrings): CardView<ThumbnailContext> {
  return {
    mount(container, first) {
      let p: HTMLParagraphElement | undefined;
      const render = (ctx: ThumbnailContext) => {
        const text = ctx.summary.text ?? "";
        p?.remove();
        p = text
          ? h(
              "p",
              {
                class: "h-full overflow-hidden break-words text-sm leading-5 text-card-foreground",
              },
              text,
            )
          : h("p", { class: "text-sm italic text-muted-foreground" }, strings.a2uiEmpty);
        container.append(p);
      };
      render(first);
      return { update: render, unmount: () => p?.remove() };
    },
  };
}

const TEXT_CLASSES: Readonly<Record<string, string>> = {
  h1: "text-2xl font-semibold",
  h2: "text-xl font-semibold",
  h3: "text-lg font-semibold",
  h4: "text-base font-semibold",
  h5: "text-sm font-semibold",
  caption: "text-xs text-muted-foreground",
  body: "text-sm",
};

/** Brings a drawn component up to date with the current data model and read-only state. */
type Patch = (model: JsonObject, readOnly: boolean) => void;

/** What drawing a surface needs: the live `ctx`, the components by id, and where patches go. */
interface Draw {
  readonly ctx: () => FullContext<A2uiData>;
  readonly byId: ReadonlyMap<string, A2uiComponent>;
  readonly patches: Patch[];
}

/**
 * One component and, through `childIds`, its children; null for an unknown id. Values read from
 * the data model are set by patches, so a new data model updates the elements in place (a
 * TextField keeps its focus and caret).
 */
function component(draw: Draw, id: string): HTMLElement | null {
  const entry = draw.byId.get(id);
  if (!entry) return null;
  const { patches } = draw;
  const marks = { "data-a2ui-component": componentName(entry), "data-a2ui-id": id };
  const children = () => childIds(entry).map((child) => component(draw, child));
  if ("Text" in entry) {
    const { text, usageHint = "body" } = entry.Text;
    const p = h("p", {
      ...marks,
      class: cn("break-words text-card-foreground", TEXT_CLASSES[usageHint]),
    });
    patches.push((model) => {
      p.textContent = resolveText(text, model);
    });
    return p;
  }
  if ("Row" in entry) {
    return h(
      "div",
      { ...marks, class: "flex flex-row flex-wrap items-center gap-3" },
      ...children(),
    );
  }
  if ("Column" in entry) {
    return h("div", { ...marks, class: "flex flex-col gap-3" }, ...children());
  }
  if ("List" in entry) {
    return h(
      "ul",
      { ...marks, class: "flex flex-col gap-2" },
      ...children().map((child) => h("li", {}, child)),
    );
  }
  if ("Card" in entry) {
    return h(
      "div",
      { ...marks, class: "rounded-lg border border-border bg-card p-4" },
      ...children(),
    );
  }
  if ("Divider" in entry) return h("hr", { ...marks, class: "border-border" });
  if ("Button" in entry) {
    const button = h("button", {
      ...marks,
      type: "button",
      class: cn(
        "h-9 self-start rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50",
        focusRing,
      ),
    });
    button.addEventListener("click", () =>
      draw.ctx().callAction("userAction", { componentId: id }),
    );
    const { label } = entry.Button;
    patches.push((model, readOnly) => {
      button.disabled = readOnly;
      button.textContent = resolveText(label, model);
    });
    return button;
  }
  if ("CheckBox" in entry) {
    const { label, value } = entry.CheckBox;
    const box = h("input", { type: "checkbox", class: cn("size-4 accent-primary", focusRing) });
    const text = document.createTextNode("");
    box.addEventListener("change", () => {
      const outcome = draw.ctx().callAction("updateData", { path: value.path, value: box.checked });
      if (isRefusal(outcome)) box.checked = !box.checked;
    });
    patches.push((model, readOnly) => {
      box.checked = readPath(model, value.path) === true;
      box.disabled = readOnly;
      text.data = resolveText(label, model);
    });
    return h(
      "label",
      { ...marks, class: "flex items-center gap-2 text-sm text-card-foreground" },
      box,
      text,
    );
  }
  const { label, text } = entry.TextField;
  const caption = h("span", { class: "text-muted-foreground" });
  const input = h("input", {
    type: "text",
    class: cn(
      "h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground",
      focusRing,
    ),
  });
  let incoming: string | undefined;
  input.addEventListener("input", () => {
    draw.ctx().callAction("updateData", { path: text.path, value: input.value });
  });
  patches.push((model, readOnly) => {
    const stored = readPath(model, text.path);
    const next = typeof stored === "string" ? stored : "";
    if (next !== incoming) {
      incoming = next;
      input.value = next;
    }
    input.disabled = readOnly;
    caption.textContent = resolveText(label, model);
  });
  return h("div", marks, h("label", { class: "flex flex-col gap-1 text-sm" }, caption, input));
}

/**
 * The surface from its root; `strings` words an empty one. Drawn again when the root or the
 * components change; a new data model or read-only state patches the drawn elements.
 */
export function a2uiFull(strings: ShellStrings): CardView<FullContext<A2uiData>> {
  return {
    mount(container, first) {
      let ctx = first;
      const surface = h("div", {
        "data-a2ui-surface": "",
        class: "flex min-h-0 flex-1 flex-col gap-3 overflow-auto p-1",
      });
      let shape = "";
      let patches: Patch[] = [];
      const render = () => {
        const { root, components, dataModel } = ctx.data;
        const nextShape = JSON.stringify([root, components]);
        if (nextShape !== shape) {
          shape = nextShape;
          patches = [];
          const draw: Draw = {
            ctx: () => ctx,
            byId: new Map(components.map((entry) => [entry.id, entry.component])),
            patches,
          };
          surface.replaceChildren(
            ...(root === undefined
              ? [h("p", { class: "text-sm italic text-muted-foreground" }, strings.a2uiEmpty)]
              : [component(draw, root)].filter((el): el is HTMLElement => el !== null)),
          );
        }
        for (const patch of patches) patch(dataModel, ctx.readOnly);
      };
      render();
      container.append(surface);
      return {
        update(next) {
          ctx = next;
          render();
        },
        unmount: () => surface.remove(),
      };
    },
  };
}
