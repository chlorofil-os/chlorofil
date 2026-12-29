/**
 * The backend requests of the directory, tenant and member tools, a rejection named as a refusal
 * (spec 07-commands §5.1). Pure.
 */
import { messageOf, type Refusal, refuse } from "../refusal";
import { ProblemError } from "../sync/problem";
import { ToolError } from "../toolResults";

const REFUSAL_OF_PROBLEM: Readonly<Record<string, Refusal["code"]>> = {
  "urn:chlorofil:problem:last-owner": "lastOwner",
  "urn:chlorofil:problem:last-admin": "lastAdmin",
  "urn:chlorofil:problem:not-member": "notMember",
  "urn:chlorofil:problem:forbidden": "notAllowed",
};

export function memberRefusal(error: unknown): Refusal {
  if (error instanceof ToolError) return error.refusal;
  if (error instanceof ProblemError) {
    const { type, title } = error.problem;
    const code = REFUSAL_OF_PROBLEM[type];
    return code
      ? refuse(code, title, { problem: type })
      : refuse("refused", title, { problem: type });
  }
  const message = messageOf(error);
  return refuse("failed", message, { message });
}

/** A rejection becomes its refusal, thrown as a `ToolError`. */
export async function via<T>(request: () => Promise<T>): Promise<T> {
  try {
    return await request();
  } catch (error) {
    throw new ToolError(memberRefusal(error));
  }
}
