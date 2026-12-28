/**
 * The channel lists of the Notifications settings (spec 05-shell §5, decision 126): one target's
 * channels with Send test and Remove, and the forms that edit a listed channel and add one,
 * generated from its connector's `configSchema` and validated before they are sent.
 */
import { channelsReturnUrl } from "@/core/browser/history";
import type { ChannelTarget, NotificationsApi } from "@/core/browser/services";
import type { Channel, Connector } from "@/core/notifications";
import { type Controller, createController } from "./controller";
import {
  addableConnectors,
  channelConfig,
  channelEditErrors,
  channelEditFields,
  channelErrors,
  type ChannelField,
  channelFields,
  type ChannelFormValues,
  channelsRefused,
  channelValues,
} from "./notifications";
import { fill, type ShellStrings } from "./strings";

export interface ChannelSectionSnapshot {
  readonly channels: readonly Channel[];
  /** The list was refused for access: the section does not show. */
  readonly hidden: boolean;
  /** The id of the channel whose edit form is open. */
  readonly editing: string | null;
}

export interface ChannelSectionController extends Controller<ChannelSectionSnapshot> {
  /** Connectors a channel of the target can be added from. */
  readonly choices: readonly Connector[];
  readonly connectorOf: (channel: Channel) => Connector | undefined;
  readonly reload: () => void;
  readonly test: (channel: Channel) => void;
  readonly remove: (channel: Channel) => void;
  readonly toggleEdit: (channel: Channel) => void;
  /** An edit closed: saved (the list is read again) or cancelled (null). */
  readonly edited: (saved: Channel | null) => void;
}

interface ChannelSectionOptions {
  readonly api: NotificationsApi;
  readonly strings: ShellStrings;
  readonly target: ChannelTarget;
  readonly connectors: readonly Connector[];
  /** A list refused for access (403, 404, 501) hides the section instead of failing. */
  readonly optional: boolean;
  readonly onList?: ((channels: readonly Channel[]) => void) | undefined;
  readonly onStatus: (status: string) => void;
  readonly onFailure: (error: unknown) => void;
}

/** The channels of `options.target`, read on start. */
export function createChannelSection(options: ChannelSectionOptions): ChannelSectionController {
  const { api, target, connectors, strings, optional, onList, onStatus, onFailure } = options;
  let live = false;
  const { controller, state } = createController<ChannelSectionSnapshot>(
    { channels: [], hidden: false, editing: null },
    () => {
      live = true;
      reload();
      return () => {
        live = false;
      };
    },
  );
  const patch = (next: Partial<ChannelSectionSnapshot>) =>
    state.update((now) => ({ ...now, ...next }));
  const reload = () =>
    void api.channels(target).then(
      (channels) => {
        if (!live) return;
        patch({ channels });
        onList?.(channels);
      },
      (error: unknown) => {
        if (!live) return;
        if (optional && channelsRefused(error)) patch({ hidden: true });
        else onFailure(error);
      },
    );
  return {
    ...controller,
    choices: addableConnectors(connectors, target),
    connectorOf: ({ kind }) => connectors.find((c) => c.kind === kind),
    reload,
    test: ({ id, title }) =>
      void api
        .testChannel(target, id)
        .then(() => onStatus(fill(strings.testSent, { title })), onFailure),
    remove: ({ id }) => void api.removeChannel(target, id).then(reload, onFailure),
    toggleEdit: ({ id }) =>
      state.update((now) => ({ ...now, editing: now.editing === id ? null : id })),
    edited: (saved) => {
      patch({ editing: null });
      if (!saved) return;
      onStatus(fill(strings.channelSaved, { title: saved.title }));
      reload();
    },
  };
}

/** What a channel form's inputs hold. */
interface ChannelDraft {
  readonly connector: Connector | undefined;
  /** The generated inputs; the same array until the connector changes. */
  readonly fields: readonly ChannelField[];
  readonly values: ChannelFormValues;
  readonly title: string;
  /** Deliver to this channel (the edit form). */
  readonly enabled: boolean;
}

type FieldErrors = Readonly<Record<string, "required" | "invalid">>;

export interface ChannelFormSnapshot extends ChannelDraft {
  /** The refused fields, from the first submit on. */
  readonly errors: FieldErrors;
}

export interface ChannelFormController extends Controller<ChannelFormSnapshot> {
  readonly setValue: (name: string, value: string | boolean) => void;
  readonly setTitle: (title: string) => void;
  readonly setEnabled: (enabled: boolean) => void;
  /** Sends the form, or shows its errors. */
  readonly submit: () => void;
}

/** The form both kinds share; `reset` hides the errors until the next submit. */
function createChannelForm(
  initial: ChannelDraft,
  errorsOf: (draft: ChannelDraft) => FieldErrors,
  send: (draft: ChannelDraft, title: { readonly title?: string }) => void,
) {
  let tried = false;
  const { controller, state } = createController<ChannelFormSnapshot>({ ...initial, errors: {} });
  const patch = (next: Partial<ChannelDraft>) =>
    state.update((now) => {
      const draft = { ...now, ...next };
      return { ...draft, errors: tried ? errorsOf(draft) : {} };
    });
  const form: ChannelFormController = {
    ...controller,
    setValue: (name, value) => patch({ values: { ...state.get().values, [name]: value } }),
    setTitle: (title) => patch({ title }),
    setEnabled: (enabled) => patch({ enabled }),
    submit: () => {
      tried = true;
      patch({});
      const { errors, ...draft } = state.get();
      if (Object.keys(errors).length > 0) return;
      const title = draft.title.trim();
      send(draft, title ? { title } : {});
    },
  };
  const reset = (next: Partial<ChannelDraft>) => {
    tried = false;
    patch(next);
  };
  return { form, reset };
}

export interface EditChannelController extends ChannelFormController {
  /** The secret fields, shown empty and sent only when typed. */
  readonly secrets: ReadonlySet<string>;
}

interface ChannelFormOptions {
  readonly api: NotificationsApi;
  readonly target: ChannelTarget;
  readonly onFailure: (error: unknown) => void;
}

/** The edit form of `channel`: its title, on / off and, for a `form` connector, its config. */
export function createEditChannel({
  api,
  target,
  channel,
  connector: from,
  onDone,
  onFailure,
}: ChannelFormOptions & {
  readonly channel: Channel;
  readonly connector: Connector | undefined;
  readonly onDone: (saved: Channel) => void;
}): EditChannelController {
  const connector = from?.connect === "form" ? from : undefined;
  const fields = connector ? channelEditFields(connector) : [];
  const { form } = createChannelForm(
    {
      connector,
      fields,
      values: channelValues(fields, channel.config),
      title: channel.title,
      enabled: channel.enabled,
    },
    ({ values }) => (connector ? channelEditErrors(connector, fields, values) : {}),
    ({ values, enabled }, title) =>
      void api
        .updateChannel(target, channel.id, {
          ...title,
          enabled,
          ...(connector ? { config: channelConfig(fields, values) } : {}),
        })
        .then(onDone, onFailure),
  );
  return { ...form, secrets: new Set(connector?.secretFields ?? []) };
}

export interface AddChannelController extends ChannelFormController {
  readonly chooseKind: (kind: string) => void;
  /** An OAuth connector: leaves for the backend's flow, back at `#/settings/channels`. */
  readonly connect: () => void;
}

/** The form that adds a channel from one of `choices`, the first at first. */
export function createAddChannel({
  api,
  target,
  choices,
  onAdded,
  onFailure,
}: ChannelFormOptions & {
  readonly choices: readonly Connector[];
  readonly onAdded: () => void;
}): AddChannelController {
  const formOf = (connector: Connector | undefined) => ({
    connector,
    fields: connector ? channelFields(connector) : [],
    values: {},
  });
  const { form, reset } = createChannelForm(
    { ...formOf(choices[0]), title: "", enabled: true },
    ({ connector, fields, values }) => (connector ? channelErrors(connector, fields, values) : {}),
    ({ connector, fields, values }, title) => {
      if (!connector) return;
      void api
        .addChannel(target, {
          kind: connector.kind,
          ...title,
          config: channelConfig(fields, values),
        })
        .then(() => {
          reset({ values: {}, title: "" });
          onAdded();
        }, onFailure);
    },
  );
  return {
    ...form,
    chooseKind: (kind) => reset(formOf(choices.find((c) => c.kind === kind) ?? choices[0])),
    connect: () => {
      const { connector } = form.snapshot();
      if (!connector) return;
      void api.connect(target, connector.kind, channelsReturnUrl()).then((url) => {
        location.assign(url);
      }, onFailure);
    },
  };
}
