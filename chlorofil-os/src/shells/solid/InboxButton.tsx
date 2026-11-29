/**
 * The bell (spec 05-shell §5.3), as the React shell's `InboxButton`: left of `[⋯]` while the
 * backend offers notifications, the unread count over it (`data-inbox-count`) and in its label; it
 * opens the inbox (`ui.inbox.open`).
 *
 * @jsxImportSource solid-js
 */
import { type JSX, Show } from "solid-js";
import { bellCount } from "@/shell-common/classes";
import { callUi } from "@/shell-common/controller";
import type { InboxModel } from "@/shell-common/notifications";
import { useBell, useInbox } from "./notices";
import type { SolidShell } from "./shell";
import { IconButton } from "./IconButton";

export function InboxButton(props: { shell: SolidShell; inbox: InboxModel }): JSX.Element {
  const { shell, inbox } = props;
  const { context } = shell;
  const bell = useBell(useInbox(inbox), context.config.strings);
  const open = () => void callUi(context, "ui.inbox.open", {});

  return (
    <span class="relative inline-flex shrink-0">
      <IconButton
        icon="bell"
        label={bell.label()}
        resolver={shell.iconResolver}
        data-inbox-button=""
        onPress={open}
      />
      <Show when={bell.count()}>
        {(count) => (
          <span aria-hidden="true" data-inbox-count={bell.unread()} class={bellCount}>
            {count()}
          </span>
        )}
      </Show>
    </span>
  );
}
