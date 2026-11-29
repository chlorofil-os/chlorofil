/**
 * Dev builds only, for checks from the console (`mount.tsx`): the command registry (spec
 * 07-commands), card-type and function registration (spec 02-card-types §2.1, §2.5, the plugin
 * API's `registerCardType`, `registerFunction`, `setFunctionPolicy`), and the assistant's scripted
 * stub provider, which wins over the mount option while set; with more than one workspace the
 * root store, and the mount handle. The Web Components shell (elements/workspace.ts) sets only
 * `assistant`. An ambient declaration, so the package types never reference the dev stub provider.
 */
interface Window {
  __chlorofil?: {
    registry?: import("./core").CommandRegistry;
    workspaces?: import("./core").WorkspacesStore;
    registerCardType?: typeof import("./core").registerCardType;
    registerFunction?: typeof import("./core").registerFunction;
    setFunctionPolicy?: typeof import("./core").setFunctionPolicy;
    /** The handle `mountChlorofil` returned (spec 09-architecture §5.1). */
    mount?: import("./mount").ChlorofilMount;
    assistant: {
      useStub: (
        script: import("./core/browser/providers/stub").StubScript,
      ) => import("./core/browser/providers/stub").StubProvider;
      clearStub: () => void;
    };
  };
}
