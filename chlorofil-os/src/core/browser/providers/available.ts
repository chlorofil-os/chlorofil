/**
 * Whether the mount option `assistant` resolves to a model provider (spec 08-assistant §5, plan
 * decision 116), without loading the provider code: never with no option or `false`; always with
 * the app's own `provider` or a plain `endpoint`; with `requireFeature` once the endpoint's `GET
 * /capabilities` advertises `features.assistant` (asked once per option object; a failed request is
 * a no). `providerFor` and the shells' offer of the assistant share the answer.
 */
import type { AssistantOptions } from "../../assistant/provider";
import { createHttpClient } from "../httpClient";

const asked = new WeakMap<object, Promise<boolean>>();

/** True or false when known now; a promise of the backend's answer for `requireFeature`. */
export function providerResolves(
  options: AssistantOptions | undefined,
): boolean | Promise<boolean> {
  if (!options) return false;
  if ("provider" in options || !options.requireFeature) return true;
  let answer = asked.get(options);
  if (!answer) {
    answer = createHttpClient(options.endpoint)
      .fetchCapabilities()
      .then(
        (caps) => caps.features?.assistant === true,
        () => false,
      );
    asked.set(options, answer);
  }
  return answer;
}
