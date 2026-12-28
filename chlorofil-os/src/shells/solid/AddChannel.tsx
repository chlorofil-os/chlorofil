/**
 * Add a channel (`data-add-channel`), as the React shell's `AddChannel`: the connector, then its
 * generated form (a form connector, validated against its `configSchema` before it is sent) or
 * Connect (`data-connect`, an OAuth connector: the browser goes to the backend's flow). State:
 * notifications.ts `useAddChannel`.
 *
 * @jsxImportSource solid-js
 */
import { createUniqueId, For, type JSX, Show } from "solid-js";
import type { ChannelTarget, NotificationsApi } from "@/core/browser/services";
import type { Connector } from "@/core/notifications";
import { fieldInput, fieldSelect } from "@/shell-common/classes";
import { fill, type ShellStrings } from "@/shell-common/strings";
import { textButton } from "@/shell-common/dialogParts";
import { inputValue } from "@/shell-common/inputEvents";
import { KeyedFor } from "./dom";
import { useAddChannel } from "./notifications";
import { ChannelFieldInput } from "./ChannelFieldInput";

export function AddChannel(props: {
  api: NotificationsApi;
  target: ChannelTarget;
  choices: readonly Connector[];
  strings: ShellStrings;
  onAdded: () => void;
  onFailure: (error: unknown) => void;
}): JSX.Element {
  const form = useAddChannel(
    props.api,
    props.target,
    props.choices,
    () => {
      props.onAdded();
    },
    (error) => {
      props.onFailure(error);
    },
  );
  const kindId = `${createUniqueId()}-kind`;
  const strings = props.strings;
  return (
    <Show when={form.connector}>
      {(connector) => (
        <div
          data-add-channel=""
          class="mt-3 flex flex-col gap-2 rounded-md border border-border p-3"
        >
          <label for={kindId} class="text-xs text-muted-foreground">
            {strings.channelKind}
          </label>
          <select
            id={kindId}
            class={fieldSelect}
            value={connector().kind}
            on:change={(event) => {
              form.chooseKind(inputValue(event));
            }}
          >
            <For each={props.choices}>
              {(choice) => (
                <option value={choice.kind} selected={choice.kind === connector().kind}>
                  {choice.title}
                </option>
              )}
            </For>
          </select>
          <Show
            when={connector().connect === "oauth"}
            fallback={
              <form
                novalidate
                class="flex flex-col gap-2"
                on:submit={(event) => {
                  event.preventDefault();
                  form.submit();
                }}
              >
                <label class="flex flex-col gap-1 text-xs text-muted-foreground">
                  {strings.channelName}
                  <input
                    class={fieldInput}
                    value={form.title}
                    maxlength="100"
                    placeholder={connector().title}
                    on:input={(event) => {
                      form.title = inputValue(event);
                    }}
                  />
                </label>
                <KeyedFor each={form.fields} by={(field) => `${connector().kind}:${field.name}`}>
                  {(field) => (
                    <ChannelFieldInput
                      field={field()}
                      value={form.values[field().name]}
                      error={form.tried ? form.errors[field().name] : undefined}
                      strings={strings}
                      onChange={(value) => {
                        form.setValue(field().name, value);
                      }}
                    />
                  )}
                </KeyedFor>
                <div>
                  <button type="submit" class={textButton("primary")}>
                    {strings.addChannel}
                  </button>
                </div>
              </form>
            }
          >
            <div>
              <button
                type="button"
                class={textButton("primary")}
                data-connect={connector().kind}
                on:click={() => {
                  form.connect();
                }}
              >
                {fill(strings.connectChannel, { title: connector().title })}
              </button>
            </div>
          </Show>
        </div>
      )}
    </Show>
  );
}
