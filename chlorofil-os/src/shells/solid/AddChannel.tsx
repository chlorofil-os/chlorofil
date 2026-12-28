/**
 * Add a channel (channelsController.ts): the connector, then its generated form, or Connect for an
 * OAuth connector (the browser goes to the backend's flow).
 *
 * @jsxImportSource solid-js
 */
import { createUniqueId, For, type JSX, Show, untrack } from "solid-js";
import type { ChannelTarget, NotificationsApi } from "@/core/browser/services";
import type { Connector } from "@/core/notifications";
import { fieldInput, fieldSelect } from "@/shell-common/classes";
import { fill, type ShellStrings } from "@/shell-common/strings";
import { textButton } from "@/shell-common/dialogParts";
import { inputValue } from "@/shell-common/inputEvents";
import { KeyedFor } from "./dom";
import { useControllerSnapshot } from "@/bindings/solid";
import { createAddChannel } from "@/shell-common/channelsController";
import { ChannelFieldInput } from "./ChannelFieldInput";

export function AddChannel(props: {
  api: NotificationsApi;
  target: ChannelTarget;
  choices: readonly Connector[];
  strings: ShellStrings;
  onAdded: () => void;
  onFailure: (error: unknown) => void;
}): JSX.Element {
  const form = untrack(() =>
    createAddChannel({
      api: props.api,
      target: props.target,
      choices: props.choices,
      onAdded: () => {
        props.onAdded();
      },
      onFailure: (error) => {
        props.onFailure(error);
      },
    }),
  );
  const view = useControllerSnapshot(form);
  const kindId = `${createUniqueId()}-kind`;
  const strings = props.strings;
  return (
    <Show when={view().connector}>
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
                    value={view().title}
                    maxlength="100"
                    placeholder={connector().title}
                    on:input={(event) => {
                      form.setTitle(inputValue(event));
                    }}
                  />
                </label>
                <KeyedFor each={view().fields} by={(field) => `${connector().kind}:${field.name}`}>
                  {(field) => (
                    <ChannelFieldInput
                      field={field()}
                      value={view().values[field().name]}
                      error={view().errors[field().name]}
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
