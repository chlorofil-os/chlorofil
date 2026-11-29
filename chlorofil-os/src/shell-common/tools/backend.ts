/**
 * A backend request inside a tool handler (the share and notification tools): a refusal the
 * backend answered is the refusal `refused` with the Problem `type` in `params.problem` and its
 * title as reason (clients branch on the type, spec 06-persistence-sync §5.1); a network failure is
 * `failed`.
 */
import { messageOf, type Refusal, refuse } from "@/core/refusal";
import { ProblemError } from "@/core/sync/problem";
import { ToolError } from "@/core/toolResults";

/** A rejected backend request as a refusal. */
export function backendRefusal(error: unknown): Refusal {
  if (error instanceof ProblemError) {
    return refuse("refused", error.problem.title, { problem: error.problem.type });
  }
  const message = messageOf(error);
  return refuse("failed", message, { message });
}

/** Runs `request`, a rejection becoming its refusal (`ToolError`). */
export async function viaBackend<T>(request: () => Promise<T>): Promise<T> {
  try {
    return await request();
  } catch (error) {
    throw new ToolError(backendRefusal(error));
  }
}
