/**
 * Whether the mount option `assistant` resolves to a model provider (spec 08-assistant §5), without
 * loading the provider code. The backend is asked once per option object; a failed request is a no.
 * `providerFor` and the shells' offer of the assistant share the answer.
 */
import type { AssistantOptions } from "../../assistant/provider";
import { createHttpClient } from "../httpClient";

const asked = new WeakMap<object, Promise<boolean>>();

/** A promise only for the backend's answer (`requireFeature`). */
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
