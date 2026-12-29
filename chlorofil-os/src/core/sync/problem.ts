/** Refusals from the backend (spec 06-persistence-sync §5.1). */
import type { components } from "../contract/openapi";

export type Problem = components["schemas"]["Problem"];

/** A 4xx/5xx answer, with its Problem Details. */
export class ProblemError extends Error {
  constructor(readonly problem: Problem) {
    super(problem.title);
  }
}

/** Whether a refusal of `status` is retried with backoff. */
export function retried(status: number): boolean {
  return status >= 500 || status === 429;
}

/** What the status says once the workspace is gone. */
export const GONE_MESSAGES = {
  deleted: "This workspace was deleted",
  lost: "You no longer have access",
} as const;

/** The batch that empties a device cache. */
export const CLEARED_CACHE = {
  clear: true,
  put: new Map<string, unknown>(),
  remove: new Set<string>(),
};

/** Whether a refusal says the workspace is gone for this caller (spec 06-persistence-sync §9.6). */
export function goneOfProblem(problem: Problem): "deleted" | "lost" | null {
  const { status, type } = problem;
  if (status === 410 && type === "urn:chlorofil:problem:workspace-gone") return "deleted";
  if (status === 403 && type === "urn:chlorofil:problem:not-member") return "lost";
  return null;
}

/** Null for any error but a `ProblemError`. */
export function goneOf(error: unknown): "deleted" | "lost" | null {
  return error instanceof ProblemError ? goneOfProblem(error.problem) : null;
}
