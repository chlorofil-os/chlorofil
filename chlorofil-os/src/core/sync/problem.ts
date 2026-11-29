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
