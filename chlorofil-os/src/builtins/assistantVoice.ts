/** Dictation writes a draft only. Audio messages use the regular file upload path (decision 291). */
import type { AssistantBridge } from "@/core/assistant/provider";
import type { ShellStrings } from "@/shell-common/strings";
import { composerButton, type composer } from "./assistantComposer";

interface Recognizer {
  interimResults: boolean;
  continuous: boolean;
  onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
  onerror: () => void;
  onend: () => void;
  start(): void;
  stop(): void;
  abort(): void;
}

type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognizer;
  webkitSpeechRecognition?: new () => Recognizer;
};

export function voice(
  input: HTMLTextAreaElement,
  editor: ReturnType<typeof composer>,
  bridge: AssistantBridge,
  s: ShellStrings,
  upload: (file: File) => Promise<void>,
  changed: () => void,
) {
  const speech = window as SpeechWindow;
  const Recognition = speech.SpeechRecognition ?? speech.webkitSpeechRecognition;
  const options = bridge.source.options;
  let active: Recognizer | undefined;
  let recorder: MediaRecorder | undefined;
  let stream: MediaStream | undefined;
  let requesting = false;
  let disposed = false;
  const fail = () => {
    if (!disposed) editor.status.textContent = s.assistantVoiceError;
  };
  const dictate = composerButton(s.assistantDictate, () => {
    if (!Recognition) return;
    if (active) {
      active.stop();
      return;
    }
    const base = input.value;
    try {
      const rec = new Recognition();
      active = rec;
      rec.continuous = true;
      rec.interimResults = true;
      rec.onresult = (event) => {
        if (disposed || active !== rec) return;
        const text = Array.from(event.results, (r) => r[0]?.transcript ?? "").join("");
        input.value = base + (base && !/\s$/.test(base) ? " " : "") + text;
        input.dispatchEvent(new Event("input", { bubbles: true }));
      };
      rec.onerror = () => {
        if (active === rec) {
          active = undefined;
          fail();
          changed();
        }
      };
      rec.onend = () => {
        if (active === rec) {
          active = undefined;
          changed();
        }
      };
      rec.start();
      changed();
    } catch {
      active = undefined;
      fail();
      changed();
    }
  });
  const stopTracks = () => {
    stream?.getTracks().forEach((track) => track.stop());
    stream = undefined;
  };
  const record = async () => {
    if (recorder) {
      if (recorder.state !== "inactive") recorder.stop();
      return;
    }
    if (requesting) return;
    requesting = true;
    changed();
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (disposed || editor.panel.disabled) {
        stopTracks();
        return;
      }
      const rec = new MediaRecorder(stream, { mimeType: "audio/webm" });
      recorder = rec;
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      rec.onerror = () => {
        recorder = undefined;
        stopTracks();
        fail();
        changed();
      };
      rec.onstop = () => {
        stopTracks();
        if (disposed || recorder !== rec) return;
        recorder = undefined;
        if (chunks.length) void upload(new File(chunks, "audio.webm", { type: "audio/webm" }));
        else fail();
        changed();
      };
      rec.start();
    } catch {
      recorder = undefined;
      stopTracks();
      fail();
    } finally {
      requesting = false;
      if (!disposed) changed();
    }
  };
  const audio = composerButton(s.assistantRecord, () => void record());
  if (options && options.dictation && Recognition) editor.bar.append(dictate);
  const supportsAudio =
    typeof MediaRecorder !== "undefined" &&
    MediaRecorder.isTypeSupported("audio/webm") &&
    "mediaDevices" in navigator &&
    typeof navigator.mediaDevices.getUserMedia === "function";
  if (supportsAudio) editor.bar.append(audio);
  const busy = () => !!active || !!recorder || requesting;
  const dispose = () => {
    disposed = true;
    active?.abort();
    if (recorder && recorder.state !== "inactive") recorder.stop();
    stopTracks();
  };
  const update = () => {
    const caps = bridge.attachments?.();
    audio.hidden =
      !caps?.mimes.includes("audio/webm") ||
      !caps.maxFiles ||
      (!!options && options.maxFileParts === 0);
    audio.disabled = !!active || requesting;
    dictate.disabled = !!recorder || requesting;
    input.readOnly = !!active;
    audio.textContent = recorder ? s.assistantEndRecording : s.assistantRecord;
    dictate.textContent = active ? s.assistantEndDictation : s.assistantDictate;
  };
  return { busy, update, dispose };
}
