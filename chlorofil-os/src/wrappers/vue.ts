/**
 * `<ChlorofilWorkspace>` for Vue 3 (decision 222; spec 09-architecture §5.5): the Web
 * Components shell (`<chlorofil-workspace>`, §5.2) as a Vue component. Its props are the element's
 * inputs in camelCase (wrappers/workspace.ts): the properties bound as DOM properties, the rest as
 * the element's attributes, all on the element before it is inserted, so it starts once with them;
 * a prop that changes identity is set again (a property restarts the shell, `workspace-id` only
 * switches). The element's outbound events and `error` are emitted as `focus-change`,
 * `theme-change`, `save-error`, `sync-status`, `tool-called`, `workspace-change` and `error`, each
 * with the event's `detail`. `class`, `style` and other attributes fall through to the element.
 * Exposes `element()` (the `<chlorofil-workspace>`, with its read-only `store` and `commands`),
 * `focusCard(id)` and `hold(reason)`. The host registers the card types (`registerBuiltInCardTypes`
 * from `@chlorofil-os/elements`, its own) before mounting it, or passes them as `registry`.
 */
import { defineComponent, h, type PropType, shallowRef } from "vue";
import type {
  FocusChangeDetail,
  PageHold,
  SaveErrorDetail,
  SyncStatus,
  ThemeChangeDetail,
  ToolCalledDetail,
  WorkspaceChangeDetail,
} from "@/core";
import {
  type ChlorofilWorkspace as WorkspaceElement,
  defineChlorofilElements,
  WORKSPACE_TAG,
} from "@/elements/workspace";
import {
  WORKSPACE_EVENT_KEYS,
  WORKSPACE_EVENT_NAMES,
  WORKSPACE_PROPERTY_KEYS,
  type WorkspaceErrorDetail,
  type WorkspaceEventKey,
  type WorkspaceInputs,
  workspaceAttributes,
  workspaceEventDetail,
  workspacePropertyValue,
} from "./workspace";

export type {
  WorkspaceErrorDetail,
  WorkspaceEventDetails,
  WorkspaceInputs,
  WorkspaceRouting,
} from "./workspace";

/** True for an event that carries a `detail` (the emits' runtime check). */
const hasDetail = (detail: unknown): boolean => detail !== undefined && detail !== null;

/** What `<ChlorofilWorkspace>` exposes through a template ref. */
export interface ChlorofilWorkspaceExposed {
  /** The `<chlorofil-workspace>` element; null before mount. */
  element(): WorkspaceElement | null;
  /** `workspace.nav.focus` on card `id` (the element's `focusCard`). */
  focusCard(id: string): void;
  /** A page hold (spec 05-shell §1.5); undefined before mount. */
  hold(reason: string): PageHold | undefined;
}

export const ChlorofilWorkspace = defineComponent({
  name: "ChlorofilWorkspace",
  props: {
    registry: { type: Array as PropType<WorkspaceInputs["registry"]>, default: undefined },
    storage: { type: Object as PropType<WorkspaceInputs["storage"]>, default: undefined },
    directory: { type: Object as PropType<WorkspaceInputs["directory"]>, default: undefined },
    options: { type: Object as PropType<WorkspaceInputs["options"]>, default: undefined },
    iconResolver: {
      type: Function as PropType<WorkspaceInputs["iconResolver"]>,
      default: undefined,
    },
    storageKey: { type: String as PropType<WorkspaceInputs["storageKey"]>, default: undefined },
    routing: { type: String as PropType<WorkspaceInputs["routing"]>, default: undefined },
    layout: { type: String as PropType<WorkspaceInputs["layout"]>, default: undefined },
    layoutUserCanChange: {
      type: Boolean as PropType<WorkspaceInputs["layoutUserCanChange"]>,
      default: undefined,
    },
    workspaces: { type: Boolean as PropType<WorkspaceInputs["workspaces"]>, default: undefined },
    workspaceId: { type: String as PropType<WorkspaceInputs["workspaceId"]>, default: undefined },
    motionScale: { type: Number as PropType<WorkspaceInputs["motionScale"]>, default: undefined },
  },
  emits: {
    focusChange: (detail: FocusChangeDetail) => hasDetail(detail),
    themeChange: (detail: ThemeChangeDetail) => hasDetail(detail),
    saveError: (detail: SaveErrorDetail) => hasDetail(detail),
    syncStatus: (detail: SyncStatus) => hasDetail(detail),
    toolCalled: (detail: ToolCalledDetail) => hasDetail(detail),
    workspaceChange: (detail: WorkspaceChangeDetail) => hasDetail(detail),
    error: (detail: WorkspaceErrorDetail) => hasDetail(detail),
  },
  setup(props, { emit, expose }) {
    defineChlorofilElements();
    const element = shallowRef<WorkspaceElement | null>(null);
    const forward = emit as (event: WorkspaceEventKey, detail: unknown) => void;
    const listeners = Object.fromEntries(
      WORKSPACE_EVENT_KEYS.map((key) => [
        `on:${WORKSPACE_EVENT_NAMES[key]}`,
        (event: Event) => forward(key, workspaceEventDetail(key, event)),
      ]),
    );
    const exposed: ChlorofilWorkspaceExposed = {
      element: () => element.value,
      focusCard: (id) => element.value?.focusCard(id),
      hold: (reason) => element.value?.hold(reason),
    };
    expose(exposed);
    return () =>
      h(WORKSPACE_TAG, {
        ref: element,
        ...Object.fromEntries(
          WORKSPACE_PROPERTY_KEYS.map((key) => [
            `.${key}`,
            workspacePropertyValue(key, props[key]),
          ]),
        ),
        ...Object.fromEntries(
          Object.entries(workspaceAttributes(props)).map(([name, value]) => [`^${name}`, value]),
        ),
        ...listeners,
      });
  },
});
