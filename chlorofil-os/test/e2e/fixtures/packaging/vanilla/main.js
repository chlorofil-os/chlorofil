/**
 * Vanilla host page (plan Phase 9d criterion 7): no bundler and no framework, only the packed
 * `@chlorofil-os/core` and `@chlorofil-os/elements` through an import map, plus `theme.css`. The
 * page registers the elements package's framework-free built-ins `containerType` (the root type)
 * and `noteType` (decision 177), and the sample `tally` plugin built on its own against
 * `@chlorofil-os/core/pluginApi.js` (plugins/tally.js), then defines the elements. All share the
 * page's one core: the plugin's type shows in the element's workspace.
 */
import { registerCardType } from "@chlorofil-os/core";
import { containerType, defineChlorofilElements, noteType } from "@chlorofil-os/elements";
import { tallyType } from "./plugins/tally.js";

registerCardType(containerType);
registerCardType(noteType);
registerCardType(tallyType);
defineChlorofilElements();
