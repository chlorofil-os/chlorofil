/**
 * Dev-only scripted model provider: `window.__chlorofil.assistant.useStub(script)`
 * in dev builds. Each provider turn takes the next step of the script: text (streamed in
 * sentence-sized pieces) and/or tool calls with registry or model names, each step or argument
 * optionally a function of the request. Every request is kept in `requests` (without the signal)
 * for checks. Imported only behind `import.meta.env.DEV`, so production builds leave it out.
 */
import { toModelName } from "../../assistant/names";
import type { AssistantEvent, ModelProvider, TurnRequest } from "../../assistant/provider";
import type { JsonValue } from "../../jsonSchema";

/** What a stub request records. */
export type StubRequest = Omit<TurnRequest, "signal">;

export interface StubCall {
  readonly name: string;
  readonly args?: JsonValue | ((request: StubRequest) => JsonValue);
}

export interface StubStep {
  readonly text?: string;
  readonly toolCalls?: readonly StubCall[];
  /** Waits this long before answering (a turn to Stop). */
  readonly delayMs?: number;
  /** Default `tool-calls` with calls, else `stop`. */
  readonly end?: "stop" | "length" | "error";
  readonly message?: string;
}

export type StubScript = readonly (StubStep | ((request: StubRequest) => StubStep))[];

export interface StubProvider extends ModelProvider {
  readonly requests: StubRequest[];
}

/** Resolves after `ms`, or rejects when `signal` aborts first. */
function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    });
  });
}

export function createStubProvider(script: StubScript): StubProvider {
  const requests: StubRequest[] = [];
  let next = 0;
  let calls = 0;
  return {
    id: "stub",
    label: "Stub",
    requests,
    async *turn({ signal, ...request }: TurnRequest): AsyncGenerator<AssistantEvent> {
      const recorded = JSON.parse(JSON.stringify(request)) as StubRequest;
      requests.push(recorded);
      const entry = script[next++] ?? { text: "The stub script has no more turns." };
      const step = typeof entry === "function" ? entry(recorded) : entry;
      if (step.delayMs) await wait(step.delayMs, signal);
      for (const piece of step.text ? step.text.split(/(?<=[.!?\n]\s)/) : []) {
        yield { type: "text-delta", text: piece };
      }
      for (const call of step.toolCalls ?? []) {
        const args = typeof call.args === "function" ? call.args(recorded) : (call.args ?? {});
        yield { type: "tool-call", id: `stub_${++calls}`, name: toModelName(call.name), args };
      }
      const reason = step.end ?? (step.toolCalls?.length ? "tool-calls" : "stop");
      yield { type: "end", reason, ...(step.message ? { message: step.message } : {}) };
    },
  };
}
