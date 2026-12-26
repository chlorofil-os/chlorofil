/**
 * Refusals from the backend (spec 06-persistence-sync §5.1): the contract's Problem Details and the
 * error every transport rejects with for a 4xx/5xx answer.
 */
import type { components } from "../contract/openapi";

export type Problem = components["schemas"]["Problem"];

/** A 4xx/5xx answer, with its Problem Details (spec 06-persistence-sync §5.1). */
export class ProblemError extends Error {
  constructor(readonly problem: Problem) {
    super(problem.title);
  }
}

/**
 * Whether a refusal of `status` is retried with backoff (spec 06-persistence-sync §8): 5xx and 429.
 */
export function retried(status: number): boolean {
  return status >= 500 || status === 429;
}

/** What the status says once the workspace is gone (spec 06-persistence-sync §9.6). */
export const GONE_MESSAGES = {
  deleted: "This workspace was deleted",
  lost: "You no longer have access",
} as const;

/** The batch that empties a device cache (a deleted workspace, decision 314). */
export const CLEARED_CACHE = {
  clear: true,
  put: new Map<string, unknown>(),
  remove: new Set<string>(),
};

/**
 * Whether a refusal says the workspace is gone for this caller (decisions 314, 320): a 410
 * `workspace-gone` is `deleted`, a 403 `not-member` is `lost`; null otherwise.
 */
export function goneOfProblem(problem: Problem): "deleted" | "lost" | null {
  const { status, type } = problem;
  if (status === 410 && type === "urn:chlorofil:problem:workspace-gone") return "deleted";
  if (status === 403 && type === "urn:chlorofil:problem:not-member") return "lost";
  return null;
}

/** `goneOfProblem` of a `ProblemError`; null for any other error. */
export function goneOf(error: unknown): "deleted" | "lost" | null {
  return error instanceof ProblemError ? goneOfProblem(error.problem) : null;
}
