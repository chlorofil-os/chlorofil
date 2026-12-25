/** L5 uploads and transcript previews. The loop only sees references (decision 288). */
import { formatBytes, isRefusal, type FullContext } from "@/core";
import { MAX_FILE_PARTS } from "@/core/assistant/limits";
import type { AssistantBridge } from "@/core/assistant/provider";
import type { UserPart } from "@/core/assistant/parts";
import { h } from "@/shell-common/dom";
import type { ShellStrings } from "@/shell-common/strings";
import { composerButton, type composer, type Draft } from "./assistantComposer";

type FilePart = Extract<UserPart, { type: "file" }>;

export function attachments(
  root: HTMLElement,
  editor: ReturnType<typeof composer>,
  draft: Draft,
  bridge: AssistantBridge,
  ctx: () => FullContext,
  s: ShellStrings,
  changed: () => void,
) {
  const source = bridge.source.options;
  const maxFiles = source ? (source.maxFileParts ?? MAX_FILE_PARTS) : MAX_FILE_PARTS;
  const limits = () => (ctx().blobs?.available() ? bridge.attachments?.() : undefined);
  const picker = h("input", {
    type: "file",
    hidden: "",
    multiple: "",
    "aria-label": s.assistantFiles,
  });
  const attach = composerButton(s.assistantAttach, () => picker.click());
  const progress = h("span", { role: "status" });
  const previews = new Map<string, string>();
  const fetching = new Set<string>();
  let disposed = false;
  const unmounted = () => disposed;
  let pending = 0;
  const update = () => {
    const allowed = limits();
    attach.hidden = !allowed?.maxFiles || maxFiles === 0;
    picker.accept = allowed?.mimes.join(",") ?? "";
  };
  const upload = async (file: File) => {
    const caps = limits();
    const api = ctx().blobs;
    if (unmounted() || editor.panel.disabled || !caps || !api) return;
    if (!caps.mimes.includes(file.type) || file.size > caps.maxBytes) {
      editor.status.textContent = s.assistantUnsupported;
      return;
    }
    if (
      draft.chips.filter((c) => c.type === "file").length + pending >=
      Math.min(caps.maxFiles, maxFiles)
    ) {
      editor.status.textContent = s.assistantLimit;
      return;
    }
    pending++;
    progress.textContent = s.assistantUploading;
    changed();
    try {
      const blob = await api.upload(file);
      if (isRefusal(blob)) {
        editor.status.textContent = s.assistantUploadFailed;
        return;
      }
      if (disposed || !editor.add({ type: "file", blob, name: file.name }))
        bridge.releaseFiles?.([blob.id]);
    } catch {
      editor.status.textContent = s.assistantUploadFailed;
    } finally {
      pending--;
      if (!pending) progress.textContent = "";
      if (!disposed) changed();
    }
  };
  const submitFiles = (files: FileList | null | undefined) => {
    for (const file of Array.from(files ?? [])) void upload(file);
    picker.value = "";
  };
  picker.addEventListener("change", () => submitFiles(picker.files));
  root.addEventListener("paste", (e) => {
    if (!limits() || !e.clipboardData?.files.length) return;
    e.preventDefault();
    e.stopPropagation();
    submitFiles(e.clipboardData.files);
  });
  for (const type of ["dragover", "drop"] as const)
    root.addEventListener(type, (e) => {
      if (!limits() || !e.dataTransfer?.types.includes("Files")) return;
      e.preventDefault();
      e.stopPropagation();
      if (type === "drop") submitFiles(e.dataTransfer.files);
    });
  editor.bar.append(picker, attach, progress);
  const preview = (file: FilePart) => {
    const { id, mime, size } = file.blob;
    const caption = file.name + " · " + formatBytes(size);
    const api = ctx().blobs;
    if (!mime.startsWith("image/") || !api?.available()) return h("div", {}, caption);
    const image = h("img", { alt: caption, class: "mt-1 max-h-28 max-w-full rounded" });
    const cached = previews.get(id);
    if (cached) image.src = cached;
    else if (!fetching.has(id)) {
      fetching.add(id);
      void api.read(id).then((blob) => {
        fetching.delete(id);
        if (disposed || isRefusal(blob)) return;
        const url = URL.createObjectURL(blob);
        previews.set(id, url);
        image.src = url;
        for (const el of root.querySelectorAll("img[data-attachment]"))
          if (el instanceof HTMLImageElement && el.dataset["attachment"] === id) el.src = url;
      });
    }
    image.dataset["attachment"] = id;
    return image;
  };
  const release = (held: Set<string>) => {
    for (const [id, url] of previews)
      if (!held.has(id)) {
        URL.revokeObjectURL(url);
        previews.delete(id);
      }
  };
  return {
    upload,
    update,
    preview,
    release,
    busy: () => pending > 0,
    dispose() {
      disposed = true;
      release(new Set());
    },
  };
}
