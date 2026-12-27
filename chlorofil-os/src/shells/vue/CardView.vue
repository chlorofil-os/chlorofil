<script setup lang="ts">
/**
 * The one component that owns a card view's container (spec 03-views §1), as the React shell's
 * `CardViewHost`: resolves the view (its type's, worded, or the Unknown type / Invalid data notice;
 * a lazy one shows the DS skeleton meanwhile; at full size invalid data is shell-common's
 * `invalidDataView`, the stored JSON and "Reset to default", mounted as the card's view), runs
 * the shared mount loop on its box (views.ts `useMountedView`: a fresh container per mount, the
 * context from core, updates, unmount) and shows "This card failed to render" with Reload card
 * when it throws (rule 5). The layouts a view mounts (`ctx.mountLayout`) and its child icons
 * (`ctx.mountChildIcons`) are the parent's slots `layout` and `icons`, teleported into the
 * elements the view handed over, as are its reference tokens' inline tiles (`ctx.renderTile`,
 * `InlineTile`) and its runtime fields form (`ctx.mountFields`, `FieldsForm`). Full size with
 * `recommended`: the type's recommended actions (DS §3.9), centred under an empty card, else a
 * dismissable strip above it. The view's `ctx.confirm` and `ctx.pick` (spec 03-views §1.7) show
 * the shell's `ConfirmDialog` and a `PopupMenu` of `menuitemradio` items under the anchor.
 */
import { computed, type PropType, ref, shallowRef, useId } from "vue";
import { type CardNode, messageOf, type TileSpan } from "@/core";
import { cn } from "@/lib/cn";
import { buttonBase, buttonVariant } from "@/shell-common/classes";
import { fill } from "@/shell-common/strings";
import { invalidDataView } from "@/shell-common/invalidData";
import { type HostSize, viewSourceOf } from "@/shell-common/viewMount";
import { confirmShown, pickKey, pickLabelOf, selectedPickKey } from "@/shell-common/viewPrompts";
import type { MenuEntry } from "./menu";
import type { VueShell } from "./shell";
import { useCardTypesRevision } from "./tiles";
import { useLoadedView, useMountedView, useRecommended, VIEW_BOX } from "./views";
import ConfirmDialog from "./ConfirmDialog.vue";
import FieldsForm from "./FieldsForm.vue";
import Icon from "./Icon.vue";
import InlineTile from "./InlineTile.vue";
import PopupMenu from "./PopupMenu.vue";
import RecommendedActions from "./RecommendedActions.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  node: { type: Object as PropType<CardNode>, required: true },
  size: { type: String as PropType<HostSize>, required: true },
  tile: { type: Object as PropType<TileSpan>, default: undefined },
  recommended: { type: Boolean, default: false },
});
const { strings } = props.shell.context.config;
const revision = useCardTypesRevision();
const source = computed(() => {
  void revision.value;
  return viewSourceOf(props.node, props.size, strings);
});
const attempt = ref(0);
const loaded = useLoadedView(
  props.shell,
  () => (source.value.kind === "view" ? source.value.lazy : undefined),
  () => ({ id: props.node.id, size: props.size }),
  () => attempt.value,
);
const thrown = shallowRef<{ readonly error: unknown } | null>(null);
const failure = computed(() =>
  thrown.value ? thrown.value : loaded.value instanceof Error ? { error: loaded.value } : null,
);
const box = ref<HTMLElement | null>(null);
const withActions = props.recommended && props.size === "full";
const { layouts, tiles, forms, icons, tileBox, shown, confirmAsk, pickAsk } = useMountedView({
  shell: props.shell,
  box,
  id: () => props.node.id,
  size: props.size,
  view: () => {
    const at = source.value;
    if (at.kind === "invalid" && props.size === "full") {
      return invalidDataView(at.def, strings, props.shell.iconResolver);
    }
    const view = loaded.value;
    return view && view !== "loading" && !(view instanceof Error) ? view : undefined;
  },
  ...(props.tile ? { tile: () => props.tile } : {}),
  recommended: withActions,
  onError: (error: unknown) => {
    thrown.value = { error };
  },
});
const suggested = useRecommended(props.shell, props.node.id, shown);
const placement = computed(() => (withActions ? suggested.placement() : null));
const empty = computed(() => placement.value === "empty");
const notice = computed(() => {
  const at = source.value;
  if (at.kind === "unknown") {
    const type = props.node.type;
    return {
      icon: "file-question",
      title: fill(strings.unknownTypeTitle, { type }),
      body: props.size === "full" ? fill(strings.unknownTypeBody, { type }) : "",
      tone: "text-muted-foreground",
    };
  }
  if (at.kind === "invalid" && props.size !== "full") {
    return {
      icon: "file-warning",
      title: strings.invalidDataTitle,
      body: "",
      tone: "text-destructive",
    };
  }
  return null;
});
const reload = () => {
  thrown.value = null;
  attempt.value += 1;
};
const confirming = computed(() =>
  confirmAsk.value ? confirmShown(strings, confirmAsk.value.request) : null,
);
const pickMenuId = useId();
const pickEntries = computed((): readonly MenuEntry[] => {
  const ask = pickAsk.value;
  if (!ask) return [];
  return ask.options.items.map((item, i) => ({
    kind: "item",
    key: pickKey(i),
    label: item.label,
    role: "menuitemradio",
    checked: item.value === ask.options.selected,
    ...(item.description ? { description: item.description } : {}),
    ...(item.disabled ? { disabled: true } : {}),
    onSelect: () => ask.answer(item.value),
  }));
});
const pickClosed = (reason: string) => {
  if (reason !== "select") pickAsk.value?.answer(null);
};
</script>

<template>
  <div
    v-if="failure"
    role="alert"
    class="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 p-4 text-center text-sm"
  >
    <p class="font-medium text-destructive">{{ strings.renderFailed }}</p>
    <p class="max-w-prose break-words text-muted-foreground">{{ messageOf(failure.error) }}</p>
    <button type="button" :class="cn(buttonBase, buttonVariant.secondary)" @click="reload">
      {{ strings.reload }}
    </button>
  </div>
  <div
    v-else-if="notice"
    :data-chlorofil-card="node.id"
    :data-size="size"
    :class="
      cn(VIEW_BOX, 'items-center justify-center gap-2 text-center', size === 'full' ? 'p-6' : 'p-2')
    "
  >
    <Icon
      :icon="{ name: notice.icon }"
      :px="size === 'full' ? 32 : 20"
      :icon-class="notice.tone"
      :resolver="shell.iconResolver"
    />
    <p :class="cn('font-medium', notice.tone)">{{ notice.title }}</p>
    <p v-if="notice.body" class="max-w-prose text-sm text-muted-foreground">{{ notice.body }}</p>
  </div>
  <div
    v-else-if="loaded === 'loading'"
    aria-hidden="true"
    class="min-h-16 flex-1 animate-pulse rounded-md bg-muted"
  />
  <div
    v-else-if="withActions"
    :class="cn('flex min-h-0 flex-1 flex-col', empty && 'justify-center')"
  >
    <RecommendedActions
      v-if="shown && placement === 'strip' && !suggested.dismissed.value"
      :shell="shell"
      :ctx="shown"
      :actions="suggested.actions()"
      placement="strip"
    />
    <div ref="box" :class="empty ? 'flex min-h-0 flex-col' : VIEW_BOX" />
    <RecommendedActions
      v-if="shown && empty"
      :shell="shell"
      :ctx="shown"
      :actions="suggested.actions()"
      placement="empty"
    />
  </div>
  <div v-else ref="box" :class="VIEW_BOX" />
  <Teleport v-for="portal in layouts" :key="portal.key" :to="portal.el">
    <slot name="layout" :spec="portal.what" />
  </Teleport>
  <Teleport v-for="portal in tiles" :key="portal.key" :to="portal.el">
    <InlineTile :shell="shell" :id="portal.what" />
  </Teleport>
  <Teleport v-for="portal in forms" :key="portal.key" :to="portal.el">
    <FieldsForm :shell="shell" :card-id="node.id" />
  </Teleport>
  <Teleport v-if="icons" :to="icons">
    <slot name="icons" :tile="tileBox" />
  </Teleport>
  <ConfirmDialog
    v-if="confirmAsk && confirming"
    :key="confirmAsk.key"
    :title="confirming.title"
    :message="confirming.message"
    :confirm-label="confirming.confirmLabel"
    :cancel-label="confirming.cancelLabel"
    :destructive="confirming.destructive"
    @confirm="confirmAsk.answer(true)"
    @cancel="confirmAsk.answer(false)"
  />
  <PopupMenu
    v-if="pickAsk"
    :id="pickMenuId"
    :key="pickAsk.key"
    :label="pickLabelOf(strings, pickAsk.options)"
    :entries="pickEntries"
    :anchor="pickAsk.anchor"
    :initial-key="selectedPickKey(pickAsk.options)"
    :opener="pickAsk.anchor"
    :resolver="shell.iconResolver"
    @close="pickClosed"
  />
</template>
