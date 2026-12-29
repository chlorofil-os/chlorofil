/**
 * Dev builds only, for checks from the console: the command registry, card-type and function
 * registration, the assistant's scripted stub provider (which wins over the mount option while
 * set), the root store and the mount handle. The Web Components shell sets only `assistant`. An
 * ambient declaration, so the package types never reference the dev stub provider.
 */
interface Window {
  __chlorofil?: {
    registry?: import("./core").CommandRegistry;
    workspaces?: import("./core").WorkspacesStore;
    registerCardType?: typeof import("./core").registerCardType;
    registerFunction?: typeof import("./core").registerFunction;
    setFunctionPolicy?: typeof import("./core").setFunctionPolicy;
    /** The handle `mountChlorofil` returned. */
    mount?: import("./mount").ChlorofilMount;
    assistant: {
      useStub: (
        script: import("./core/browser/providers/stub").StubScript,
      ) => import("./core/browser/providers/stub").StubProvider;
      clearStub: () => void;
    };
  };
}
