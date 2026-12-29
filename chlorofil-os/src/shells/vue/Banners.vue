<script setup lang="ts">
/**
 * The storage banner (a failed save, else a failed cache write or the size warning) and the
 * page-hold strip (spec 05-shell §1.5, §10). Neither is dismissable.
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
