/**
 * The framework's dev and e2e host page (index.html, plan decision 147): the React shell with the
 * options of the dev-build URL parameters (devParams.ts). Dev builds also register the e2e fixture
 * card types (test/e2e/fixtures/host/types.ts) after the built-in ones; a production build drops
 * that import with the dead branch. The e2e builds replace the mount line by its text
 * (test/e2e/setup.mjs). Not a product.
 */
import { loadWorkspaceIfAsked, optionsAsked, resetIfAsked } from "./devParams";
import { mountChlorofil } from "./mount";
import "./index.css";

const container = document.getElementById("root");
if (!container) throw new Error("index.html has no #root element");

resetIfAsked();
await loadWorkspaceIfAsked();
const fixtures = import.meta.env.DEV ? await import("../test/e2e/fixtures/host/types") : undefined;
const options = optionsAsked();
fixtures?.registerAskedBuiltIns();
mountChlorofil(container, options);
fixtures?.registerFixtureTypes();
