<script setup lang="ts">
/**
 * The storage banner and the page-hold indicator (spec 06-persistence-sync §1.1, 05-shell §1.5,
 * §10), as the React shell's `SaveFailureBanner` and `PageHoldBanner`: "Not saved" (`role="alert"`,
 * the backend's Problem title, Sign in after a 401) while the status is `error`, else
 * (`role="status"`) the failed cache write (decision 268) or the size warning while the workspace
 * is over 4MB; then, while the mount's page holds have any, the newest hold's reason (and how many
 * more) as a polite status strip (`data-page-hold`). Neither is dismissable. Under the stage card's
 * title bar in layout `cards`, in the top bar in `classic`.
 */
import type { PropType } from "vue";
import { pageHoldBanner, saveFailureBanner, sizeWarningBanner } from "@/shell-common/classes";
import { usePageHoldText, useStorageBanner } from "./banners";
import type { VueShell } from "./shell";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
});
const { strings } = props.shell.context.config;
const banner = useStorageBanner(props.shell);
const held = usePageHoldText(props.shell);
</script>

<template>
  <div v-if="banner && banner.kind !== 'error'" role="status" :class="sizeWarningBanner">
    {{ banner.text }}
  </div>
  <div v-else-if="banner" role="alert" :class="saveFailureBanner">
    {{ banner.text
    }}<template v-if="banner.loginUrl"
      >{{ " "
      }}<a :href="banner.loginUrl" class="underline underline-offset-2">{{
        strings.signIn
      }}</a></template
    >
  </div>
  <div v-if="held" role="status" data-page-hold="" :class="pageHoldBanner">{{ held }}</div>
</template>
