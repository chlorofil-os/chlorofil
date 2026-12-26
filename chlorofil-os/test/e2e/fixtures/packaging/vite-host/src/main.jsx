/**
 * Vite + Tailwind 3 + shadcn/ui host (plan Phase 9d criterion 8): its own tokens in src/index.css,
 * the `chlorofil` preset and `chlorofilContent` in tailwind.config.js, no `theme.css`. A shadcn
 * `Button` sits in the host's header; `@chlorofil-os/react`'s workspace mounts below it. The
 * mount handle and `NOTE_TYPE` are `window.__hostMount` and `window.__hostNoteType` for the suite.
 * With `?selective` the workspace mounts with `builtInTypes: false` and in-memory storage, the host
 * registering only `containerType` and `noteType`; `window.__hostIds` holds the exported type ids
 * and `window.__hostRegistered(types)` which of `types` are registered.
 */
import { StrictMode, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { getCardType, registerCardType } from "@chlorofil-os/core";
import {
  ASSISTANT_TYPE,
  containerType,
  createFixedWorkspaceDirectory,
  FILE_TYPE,
  mountChlorofil,
  NOTE_TYPE,
  noteType,
  QUERY_TYPE,
} from "@chlorofil-os/react";
import { Button } from "@/components/ui/button";
import "./index.css";

const SELECTIVE = new URLSearchParams(location.search).has("selective");

/** In-memory storage for the `?selective` workspace: always fresh. */
const MEMORY = {
  workspace: { load: async () => null, save: async () => {} },
  audit: { load: () => [], save: () => {}, clear: () => {} },
};

/** The options of the mount: the defaults, or `?selective`'s. */
const OPTIONS = SELECTIVE
  ? { builtInTypes: false, directory: createFixedWorkspaceDirectory(MEMORY) }
  : {};

if (SELECTIVE) {
  registerCardType(containerType);
  registerCardType(noteType);
}
window.__hostIds = { NOTE_TYPE, QUERY_TYPE, FILE_TYPE, ASSISTANT_TYPE };
window.__hostRegistered = (types) => types.map((type) => !!getCardType(type));

/** The workspace, mounted into a host element (it renders its own React root). */
function Workspace() {
  const ref = useRef(null);
  useEffect(() => {
    const mount = mountChlorofil(ref.current, OPTIONS);
    window.__hostMount = mount;
    window.__hostNoteType = NOTE_TYPE;
    return () => mount.unmount();
  }, []);
  return <div ref={ref} data-host-workspace className="min-h-0 flex-1" />;
}

/** Host chrome: a header with a shadcn Button above the workspace. */
function App() {
  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center gap-4 border-b p-2">
        <span className="font-semibold">Host app</span>
        <Button data-host-button>Host button</Button>
      </header>
      <Workspace />
    </div>
  );
}

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
