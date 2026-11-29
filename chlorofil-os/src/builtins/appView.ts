/**
 * `app` views (spec 02-card-types §5.1), framework-free DOM (decision 220): the full view hosts the
 * app through the shell's MCP Apps host (the vanilla view of core/browser/appHost.ts, mounted
 * inside this one), or asks for a URL while the card has no app; the Settings view takes a URL or a
 * pasted HTML document and the declared domains. Both change the source only through
 * `card.app.setSource`. Worded by the shell's `strings` (app.ts `appViews`).
 */
import { type CardView, type CardViewHandle, type FullContext, isRefusal } from "@/core";
import { appFullView } from "@/core/browser/appHost";
import { cn } from "@/lib/cn";
import { fieldInput, fieldTextarea } from "@/shell-common/classes";
import { textButton } from "@/shell-common/dialog";
import { h } from "@/shell-common/dom";
import { refusalText, type ShellStrings } from "@/shell-common/strings";
import { type AppCardData, appSource } from "./appData";

const HOSTED = appFullView<AppCardData>(appSource);

const FIELD = cn(fieldInput, "w-full");
const AREA = cn(fieldTextarea, "w-full");

let ids = 0;

/** A fresh element id for a label's control. */
function freshId(name: string): string {
  ids += 1;
  return `chlorofil-app-${name}-${ids}`;
}

/** One origin per line or comma. */
const origins = (text: string): string[] =>
  text
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean);

/** `card.app.setSource` on the card: "" on success, else the refusal in the app's words. */
function setSource(
  ctx: FullContext<AppCardData>,
  strings: ShellStrings,
  args: Record<string, string | string[]>,
): string {
  const outcome = ctx.callAction("setSource", args);
  return isRefusal(outcome) ? refusalText(strings, outcome) : "";
}

/** The host view mounted once in its box, handed every new `ctx` (it reloads on a new source). */
function hostedApp(
  container: HTMLElement,
  first: FullContext<AppCardData>,
): CardViewHandle<FullContext<AppCardData>> {
  const box = h("div", { "data-app-host": "", class: "flex min-h-0 flex-1 flex-col" });
  container.append(box);
  const mounted = HOSTED.mount(box, first);
  return {
    update: (next) => mounted.update(next),
    unmount() {
      mounted.unmount();
      box.remove();
    },
  };
}

/** "Add app…" (spec 02-card-types §5.1): an https URL; a pasted document goes through Settings. */
function addApp(
  container: HTMLElement,
  first: FullContext<AppCardData>,
  strings: ShellStrings,
): CardViewHandle<FullContext<AppCardData>> {
  let ctx = first;
  const id = freshId("url");
  const url = h("input", {
    id,
    type: "url",
    placeholder: strings.appAddPlaceholder,
    class: FIELD,
  });
  const button = textButton(strings.appAddButton, "primary", {}, "self-start");
  button.disabled = true;
  const problem = h("p", {
    "aria-live": "polite",
    class: "text-sm text-destructive empty:hidden",
  });
  const form = h(
    "form",
    { class: "m-auto flex w-full max-w-md flex-col gap-2 p-6" },
    h("label", { for: id, class: "text-sm font-medium text-foreground" }, strings.appAdd),
    url,
    h("p", { class: "text-xs text-muted-foreground" }, strings.appAddHint),
    button,
    problem,
  );
  const add = () => {
    problem.textContent = setSource(ctx, strings, {
      src: url.value.trim(),
      connectDomains: [],
      resourceDomains: [],
    });
  };
  url.addEventListener("input", () => {
    button.disabled = !url.value.trim();
  });
  button.addEventListener("click", add);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    add();
  });
  container.append(form);
  return {
    update(next) {
      ctx = next;
    },
    unmount: () => form.remove(),
  };
}

/**
 * The app full view worded by `strings`: the app, or the "Add app" URL field while the card has
 * none; drawn again when the card gains or loses its source.
 */
export function appFull(strings: ShellStrings): CardView<FullContext<AppCardData>> {
  const open = (container: HTMLElement, ctx: FullContext<AppCardData>) =>
    appSource(ctx.data) ? hostedApp(container, ctx) : addApp(container, ctx, strings);
  return {
    mount(container, first) {
      let hosted = !!appSource(first.data);
      let shown = open(container, first);
      return {
        update(next) {
          const now = !!appSource(next.data);
          if (now === hosted) {
            shown.update(next);
            return;
          }
          hosted = now;
          shown.unmount();
          shown = open(container, next);
        },
        unmount: () => shown.unmount(),
      };
    },
  };
}

/**
 * The app's source in Settings (spec 02-card-types §5.1), worded by `strings`: a URL or a pasted
 * HTML document (≤ 256KB), and the exact https origins it may connect to and load resources from,
 * filled from the data at mount. Apply calls `setSource`.
 */
export function appSettings(strings: ShellStrings): CardView<FullContext<AppCardData>> {
  return {
    mount(container, first) {
      let ctx = first;
      const { data } = first;
      const field = (key: string, label: string, control: HTMLElement) => {
        const id = freshId(key);
        control.id = id;
        return h(
          "div",
          { class: "flex flex-col gap-1" },
          h("label", { for: id, class: "text-sm font-medium text-foreground" }, label),
          control,
        );
      };
      const src = h("input", { type: "url", class: FIELD });
      src.value = data.src ?? "";
      const html = h("textarea", { rows: 6, spellcheck: "false", class: cn(AREA, "font-mono") });
      html.value = data.html ?? "";
      const connect = h("textarea", { rows: 2, class: AREA });
      connect.value = data.connectDomains.join("\n");
      const resource = h("textarea", { rows: 2, class: AREA });
      resource.value = data.resourceDomains.join("\n");
      const apply = textButton(strings.appApply, "primary");
      const status = h("p", { "aria-live": "polite", class: "text-sm text-muted-foreground" });
      apply.addEventListener("click", () => {
        const source = html.value.trim() ? { html: html.value } : { src: src.value.trim() };
        const problem = setSource(ctx, strings, {
          ...source,
          connectDomains: origins(connect.value),
          resourceDomains: origins(resource.value),
        });
        status.textContent = problem || strings.appApplied;
      });
      const root = h(
        "div",
        { "data-app-settings": "", class: "flex flex-col gap-3" },
        field("src", strings.appUrl, src),
        field("html", strings.appHtml, html),
        field("connect", strings.appConnect, connect),
        field("resource", strings.appResources, resource),
        h("div", { class: "flex items-center gap-3" }, apply, status),
      );
      container.append(root);
      return {
        update(next) {
          ctx = next;
        },
        unmount: () => root.remove(),
      };
    },
  };
}
