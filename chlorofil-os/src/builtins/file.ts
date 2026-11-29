/**
 * The built-in `file` type (spec 02-card-types §4, 06-persistence-sync §10, decisions 164, 220): a
 * leaf holding one stored blob and its file name. Made from an upload (`fromFile`: Plus picks and
 * uploads the file, `ui.file.add`), so it is offered only while the backend advertises level L5;
 * without it an existing file card shows the file as unavailable. Copies share the blob; the purge
 * that removes the last card holding it removes the blob (`blobs`). Named after the file. Its
 * framework-free thumbnail (a leaf row embeds it) renders the summary only, "name · size"; in a
 * roomy tile under a file glyph that fills it. The full view (also the Settings view, as a leaf
 * never reaches the stage) previews an image, downloads the file and replaces it, through
 * `ctx.blobs`; it touches no DOM outside its container (spec 03-views §1 rule 8): the picker input
 * and the download link are its own.
 */
import {
  type CardTypeDef,
  type CardView,
  formatBytes,
  type FullContext,
  isBlobInfo,
  isRefusal,
  type ThumbnailContext,
} from "@/core";
import { textButton } from "@/shell-common/dialog";
import { h, iconElement, reconcile } from "@/shell-common/dom";
import {
  DEFAULT_SHELL_STRINGS,
  fill,
  refusalText,
  type ShellStrings,
} from "@/shell-common/strings";
import { tileHasRoom } from "@/shell-common/tiles";
import { registerWordedViews, type WordedViews } from "@/shell-common/wordedViews";
import { drawnView, oncePerStrings } from "./drawn";
import {
  FILE_NAME_MAX,
  FILE_TYPE,
  type FileData,
  fileSummary,
  hasFile,
  isFileData,
  isImage,
  NO_FILE,
} from "./fileData";
import { INLINE_ICONS } from "./inlineIcons";

/**
 * The glyph's share of the tile's free side, its bounds in px, and the name line under it (20 +
 * 8px).
 */
const GLYPH_SHARE = 0.6;
const GLYPH_MIN = 24;
const GLYPH_MAX = 160;
const NAME_LINE = 28;

/** The glyph's px size in `ctx.tile`, or 0 for the one-line form (no tile, or a 1×1). */
function glyphSize(ctx: ThumbnailContext): number {
  const { tile } = ctx;
  if (!tile || !tileHasRoom(tile)) return 0;
  const side = Math.min(tile.width, tile.height - NAME_LINE) * GLYPH_SHARE;
  return Math.round(Math.max(GLYPH_MIN, Math.min(GLYPH_MAX, side)));
}

/** Whether the summary's `mime` fact names an image. */
function imageMime(ctx: ThumbnailContext): boolean {
  const mime = ctx.summary.facts?.["mime"];
  return typeof mime === "string" && mime.startsWith("image/");
}

/**
 * Icon and "name · size" from the summary (spec 02-card-types §1.1: no data). In a tile with room
 * (`ctx.tile`, decision 215; not a 1×1) a file glyph (an image's for an image `mime` fact) fills
 * the tile above the name, sized by the tile's box; else one line.
 */
const fileThumbnail = (): CardView<ThumbnailContext> =>
  drawnView<ThumbnailContext>(
    (ctx) => JSON.stringify([ctx.summary.text ?? "", glyphSize(ctx), imageMime(ctx)]),
    (ctx) => {
      const text = ctx.summary.text ?? "";
      const size = glyphSize(ctx);
      if (size === 0) {
        return {
          el: h(
            "p",
            { class: "flex min-w-0 items-center gap-2 text-sm text-card-foreground" },
            iconElement(INLINE_ICONS.paperclip, undefined, 24, "h-4 w-4"),
            h("span", { class: "truncate" }, text),
          ),
        };
      }
      const glyph = iconElement(
        imageMime(ctx) ? INLINE_ICONS.fileImage : INLINE_ICONS.fileText,
        undefined,
        size,
        "text-muted-foreground",
      );
      glyph.setAttribute("stroke-width", "1.25");
      return {
        el: h(
          "div",
          {
            "data-file-tile": "",
            class:
              "flex h-full min-h-0 flex-col items-center justify-center gap-2 overflow-hidden text-card-foreground",
          },
          glyph,
          h("p", { class: "w-full truncate text-center text-sm" }, text),
        ),
      };
    },
  );

/**
 * Image preview, Download and Replace (spec 02-card-types §4). Download reads the blob and saves
 * it under the file name through the view's own link; Replace picks a file, uploads it (a file
 * over `limits.maxBlobBytes` is refused before it is sent, the limit worded) and writes the new
 * blob with `ctx.setData`. Without a blob store (no backend, or one without L5) the file shows as
 * unavailable; a viewer (`ctx.readOnly`) gets no Replace. The image's object URL is read through
 * `ctx.blobs` and revoked when the blob changes or the view unmounts.
 */
const fileFull = (strings: ShellStrings): CardView<FullContext<FileData>> => ({
  mount(container, first) {
    let ctx = first;
    let error: string | null = null;
    let busy = false;
    let previewKey = "";
    let previewUrl: string | null = null;
    let previewBlobs: unknown = undefined;
    let previewRun = 0;

    const summary = h("p", { class: "text-sm text-card-foreground" });
    const unavailable = h(
      "p",
      { "data-file-unavailable": "", class: "text-sm text-muted-foreground" },
      strings.fileUnavailable,
    );
    const preview = h("img", {
      "data-file-preview": "",
      class: "max-h-96 max-w-full self-start rounded-md border border-border object-contain",
    });
    const download = textButton(strings.fileDownload, "primary", { "data-file-download": "" });
    const replace = textButton(strings.fileReplace, "secondary", { "data-file-replace": "" });
    const actions = h("div", { class: "flex flex-wrap gap-2" });
    const alert = h("p", { role: "alert", class: "text-sm text-destructive" });
    const input = h("input", { type: "file", hidden: true, tabindex: -1, "aria-hidden": "true" });
    const link = h("a", { hidden: true, "aria-hidden": "true", tabindex: -1 });
    const parts: Readonly<Record<string, Element>> = {
      summary,
      unavailable,
      preview,
      actions,
      alert,
      input,
      link,
    };
    const buttons: Readonly<Record<string, Element>> = { download, replace };
    const shown = new Map<string, Element>();
    const shownButtons = new Map<string, Element>();
    const root = h("div", { "data-file-view": "", class: "flex max-w-prose flex-col gap-3" });

    const setPreview = (url: string | null) => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      previewUrl = url;
    };
    const syncPreview = (wanted: boolean) => {
      const { blobs } = ctx;
      const id = ctx.data.blob.id;
      const key = wanted && blobs && id ? id : "";
      if (key === previewKey && blobs === previewBlobs) return;
      previewKey = key;
      previewBlobs = blobs;
      previewRun += 1;
      setPreview(null);
      if (!key || !blobs) return;
      const mine = previewRun;
      void blobs.read(id).then((read) => {
        if (mine !== previewRun || isRefusal(read)) return;
        setPreview(URL.createObjectURL(read));
        render();
      });
    };
    const render = () => {
      const { data, blobs } = ctx;
      const available = !!blobs?.available();
      const present = hasFile(data);
      syncPreview(available && present && isImage(data));
      summary.textContent = present ? (ctx.summary.text ?? "") : strings.fileNone;
      if (previewUrl) {
        preview.src = previewUrl;
        preview.alt = fill(strings.filePreview, { name: data.name });
      }
      replace.disabled = busy;
      replace.textContent = busy
        ? strings.fileUploading
        : present
          ? strings.fileReplace
          : strings.fileUpload;
      alert.textContent = error ?? "";
      const buttonKeys = [...(present ? ["download"] : []), ...(ctx.readOnly ? [] : ["replace"])];
      reconcile(actions, buttonKeys, shownButtons, (key) => buttons[key] ?? h("span"));
      const keys = [
        "summary",
        ...(available ? [] : ["unavailable"]),
        ...(previewUrl ? ["preview"] : []),
        ...(available ? ["actions"] : []),
        ...(error ? ["alert"] : []),
        "input",
        "link",
      ];
      reconcile(root, keys, shown, (key) => parts[key] ?? h("span"));
    };
    const fail = (message: string) => {
      error = message;
      render();
    };

    download.addEventListener("click", () => {
      const { blobs, data } = ctx;
      if (!blobs) return;
      error = null;
      render();
      void blobs.read(data.blob.id).then((read) => {
        if (isRefusal(read)) {
          fail(refusalText(strings, read));
          return;
        }
        const url = URL.createObjectURL(read);
        link.href = url;
        link.download = data.name || "file";
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 0);
      });
    });
    replace.addEventListener("click", () => input.click());
    input.addEventListener("change", () => {
      const file = input.files?.[0];
      input.value = "";
      const { blobs } = ctx;
      if (!file || !blobs) return;
      error = null;
      busy = true;
      render();
      void blobs.upload(file).then((stored) => {
        busy = false;
        if (isRefusal(stored)) {
          fail(refusalText(strings, stored));
          return;
        }
        const written = ctx.setData({ blob: stored, name: file.name });
        if (isRefusal(written)) fail(refusalText(strings, written));
        else render();
      });
    });

    render();
    container.append(root);
    return {
      update(next) {
        ctx = next;
        render();
      },
      unmount() {
        previewRun += 1;
        setPreview(null);
        root.remove();
      },
    };
  },
});

/** The file views worded by `strings`, made once per strings object (the host picks them). */
export const fileViews: WordedViews<FileData> = oncePerStrings((strings) => {
  const full = fileFull(strings);
  return { thumbnail: fileThumbnail(), full, settings: full };
});

/**
 * `{ blob: BlobInfo, name }`, leaf. Summary "name · size" with facts `{ mime, size }`; its
 * full view (also its Settings view) previews an image and offers Download and Replace; its card
 * menu offers Download (`ui.file.download`, decision 199) while the mount has a blob store.
 */
export const fileType: CardTypeDef<FileData> = {
  type: FILE_TYPE,
  label: "File",
  icon: { name: "paperclip" },
  defaultData: () => NO_FILE,
  isValid: isFileData,
  acceptsChildren: false,
  leaf: true,
  blobs: (data) => (isBlobInfo(data.blob) ? [data.blob] : []),
  fromFile: (blob, name) => ({ blob, name: name.slice(0, FILE_NAME_MAX) }),
  suggestTitle: ({ data }) => (isFileData(data) && data.name ? data.name : "File"),
  summarize: fileSummary,
  describe: (data) =>
    hasFile(data)
      ? `File ${data.name} (${data.blob.mime}, ${formatBytes(data.blob.size)})`
      : "No file",
  commands: {
    menu: [
      {
        label: "Download",
        icon: { name: "download" },
        when: (data) => isFileData(data) && hasFile(data),
        tool: { name: "ui.file.download", args: (cardId) => ({ cardId }) },
      },
    ],
  },
  views: fileViews(DEFAULT_SHELL_STRINGS),
};

registerWordedViews(fileType, fileViews);
