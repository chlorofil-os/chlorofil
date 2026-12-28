/** The change test of a shell's `watch` and `watchPre`: `run` runs when it is due for `next`. */
export function changeGate<T>(
  immediate: boolean,
): (next: T, run: (next: T, previous: T | undefined) => void) => void {
  let seen = false;
  let previous: T | undefined;
  return (next, run) => {
    if (seen && next === previous) return;
    const first = !seen;
    const was = previous;
    seen = true;
    previous = next;
    if (first && !immediate) return;
    run(next, was);
  };
}
