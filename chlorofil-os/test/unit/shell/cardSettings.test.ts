/** The React Settings dialog's wording, in a server render (no DOM: `Modal`'s effects do not run). */
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { expect, it } from "vitest";
import { WorkspaceContext, type WorkspaceInstances } from "@/bindings/react";
import { ROOT_ID } from "@/core/model";
import { shellConfigOf } from "@/shell-common/strings";
import { CardSettings } from "@/shell/CardSettings";
import { build, harness, registerTestTypes } from "../core/fixtures";

registerTestTypes();

it("words the Close button with the shell's strings", () => {
  const { store, registry } = harness(build(["a", ROOT_ID]));
  const settings = createElement(CardSettings, {
    cardId: "a",
    config: shellConfigOf({ strings: { close: "Schließen" } }),
    onClose: () => undefined,
  });
  const instances = { store, registry } as unknown as WorkspaceInstances;
  const html = renderToString(
    createElement(WorkspaceContext.Provider, { value: instances }, settings),
  );
  expect(html).toContain(">Schließen</button>");
  expect(html).not.toContain(">Close<");
});
