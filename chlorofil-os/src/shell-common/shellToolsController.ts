/**
 * The shell tools' controller (spec 07-commands §5, 06-persistence-sync §3, §9.3, plan decisions
 * 222, 229): what a shell registers with the command registry while it is mounted, written once
 * for every shell. `start()` registers the `ui.*` tools with the other controllers as their hooks
 * (panel, switcher, card menu, title targets), the export and import tools, the download of files
 * a `ui` call returns, `ui.file.add` while the mount has a blob store, and the share tools at L4;
 * its stop unregisters them. The import flow is here too: the file picker, the file's checks
 * (`checkImport`), the confirmation, the import and its failure notice. Dialogs and browser
 * modules (pickers, download) are the shell's, passed as options. The snapshot is whether the
 * tools are registered: a shell renders its body only then, so no control paints disabled for a
 * tool that does not exist yet.
 */
import {
  type BlobAccess,
  type CardId,
  type CardNode,
  type JsonValue,
  messageOf,
  type PanelHost,
  type ToolFileData,
} from "@/core";
import type { ShareApi } from "@/core/browser/shareClient";
import {
  callUi,
  type Controller,
  createController,
  type ShellContext,
  type Stop,
} from "./controller";
import { checkImport, type PendingImport } from "./dialogs";
import { resultText } from "./strings";
import { downloadFileResults, registerFileTools } from "./tools/fileTools";
import { registerShareTools } from "./tools/shareTools";
import { registerTransferTools } from "./tools/transfer";
import { type PickerRequest, registerUiTools } from "./tools/ui";

/** The dialogs the tools open, each drawn by the shell. */
export interface ShellToolDialogs {
  /** The card's Settings dialog (spec 05-shell §4.4). */
  readonly settings: (id: CardId) => void;
  /** The card picker (spec 05-shell §4.5, 04-facts-query §6). */
  readonly picker: (request: PickerRequest) => void;
  /**
   * The import's confirmation (spec 06-persistence-sync §3); the shell calls `runImport` when
   * confirmed.
   */
  readonly confirmImport: (pending: PendingImport) => void;
  /** The "Import failed" notice with `message`. */
  readonly importFailed: (message: string) => void;
  /** The Share dialog of a card (L4, spec 06-persistence-sync §9.3). */
  readonly share: (id: CardId) => void;
}

/** What a mount offers the tools; each field absent when it does not. */
export interface ShellToolOffers {
  /**
   * More than one workspace (decision 108): an import is added as a new workspace (the
   * default) or replaces the current one.
   */
  readonly importAsNew?: ((tree: CardNode) => Promise<void>) | undefined;
  /** The types the root of an import as new may have: the mount's `rootTypes` (decision 298). */
  readonly rootTypes?: readonly string[] | undefined;
  /** The backend's blob store (decision 164): `ui.file.add`. */
  readonly blobs?: BlobAccess | undefined;
  /**
   * The adapter's share API (spec 06-persistence-sync §9.3) and the `#/s/<token>` URL of a link
   * token; the share tools are registered while `api.available()`.
   */
  readonly share?:
    | { readonly api: ShareApi; readonly link: (token: string) => string }
    | null
    | undefined;
}

/** The browser modules the tools use. */
export interface ShellToolFiles {
  /** The file picker for an import: the chosen file's text, null when cancelled. */
  readonly pickImport: () => Promise<string | null>;
  /** Saves a file a `ui` call returned (decision 167). */
  readonly download: (file: ToolFileData) => void;
  /** The file picker of `ui.file.add` (decision 164); null when cancelled. */
  readonly pick: () => Promise<File | null>;
}

export interface ShellToolsOptions {
  readonly panel: PanelHost;
  /** The title targets of `ui.card.beginRename` (shell-common/cardActionsController.ts). */
  readonly titles: {
    readonly hasTitle: (id: CardId) => boolean;
    readonly startRename: (id: CardId) => boolean;
  };
  /** `ui.switcher.open` (shell-common/switcherController.ts). */
  readonly switcher: { readonly open: (query: string) => void };
  /** `ui.cardMenu.open` (shell-common/menuController.ts). */
  readonly cardMenu: { readonly show: (id: CardId) => boolean };
  readonly dialogs: ShellToolDialogs;
  readonly files: ShellToolFiles;
  /** Pending saves are written before an export or import; an import replaces the workspace. */
  readonly persistence: { readonly flush: () => unknown; readonly replaced: () => void };
  /**
   * What the mount offers now, read on every start: a shell whose offers change (the backend's
   * capabilities arrived, another workspace became active) restarts the controller.
   */
  readonly offers: () => ShellToolOffers;
}

export interface ShellToolsSnapshot {
  /** The tools are registered. */
  readonly ready: boolean;
}

export interface ShellToolsController extends Controller<ShellToolsSnapshot> {
  /**
   * `workspace.import` of a checked `file` after its confirmation, `into` a new workspace or the
   * current one; a refusal opens the "Import failed" notice in the app's words.
   */
  readonly runImport: (file: JsonValue, into?: "new" | "current") => void;
}

const READY: ShellToolsSnapshot = { ready: true };
const NOT_READY: ShellToolsSnapshot = { ready: false };

/** The tools of one mounted shell. */
export function createShellToolsController(
  shell: ShellContext,
  options: ShellToolsOptions,
): ShellToolsController {
  const { store, registry, layout, config } = shell;
  const { strings } = config;
  const { dialogs, files, persistence } = options;

  const openImport = (): boolean => {
    void files.pickImport().then(
      (text) => {
        if (text === null) return;
        const { tree } = store.getState();
        const checked = checkImport(registry, strings, tree, text, options.offers().rootTypes);
        if ("error" in checked) dialogs.importFailed(checked.error);
        else dialogs.confirmImport(checked.pending);
      },
      (error: unknown) => dialogs.importFailed(messageOf(error)),
    );
    return true;
  };

  const { controller } = createController<ShellToolsSnapshot>(NOT_READY, (state) => {
    const { importAsNew, rootTypes, blobs, share } = options.offers();
    const stops: Stop[] = [
      registerUiTools(registry, {
        layout,
        panel: options.panel,
        dock: true,
        dockBottom: config.dock.bottom,
        hasTitle: options.titles.hasTitle,
        beginRename: options.titles.startRename,
        openSwitcher: options.switcher.open,
        openCardMenu: options.cardMenu.show,
        openSettings: dialogs.settings,
        openPicker: dialogs.picker,
      }),
      registerTransferTools(registry, {
        openImport,
        flush: () => void persistence.flush(),
        replaced: persistence.replaced,
        ...(importAsNew ? { importAsNew } : {}),
        ...(rootTypes ? { rootTypes } : {}),
      }),
      downloadFileResults(registry, files.download),
    ];
    if (blobs) stops.push(registerFileTools(registry, { pick: files.pick, blobs: () => blobs }));
    if (share?.api.available()) {
      const { api, link } = share;
      stops.push(
        registerShareTools(registry, {
          open: dialogs.share,
          grant: (cardId, principal, role) => api.grant(cardId, principal, role),
          revoke: (cardId, grantId) => api.revokeGrant(cardId, grantId),
          createLink: async (cardId, role, expiresAt) => {
            const made = await api.createLink(cardId, role, expiresAt);
            return {
              id: made.id,
              role: made.role,
              url: made.token ? link(made.token) : "",
              expiresAt: made.expiresAt ?? null,
            };
          },
        }),
      );
    }
    state.set(READY);
    return [...stops, () => state.set(NOT_READY)];
  });

  return {
    ...controller,
    runImport: (file, into) =>
      void callUi(shell, "workspace.import", into ? { file, into } : { file }).then((result) => {
        if (result.isError) dialogs.importFailed(resultText(strings, result) ?? "");
      }),
  };
}
