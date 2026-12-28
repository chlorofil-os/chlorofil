/** What the shells' form handlers read from an event's target. */

/** The value of the input or select an event came from ("" otherwise). */
export function inputValue(event: Event): string {
  const { target } = event;
  return target instanceof HTMLInputElement || target instanceof HTMLSelectElement
    ? target.value
    : "";
}

/** Whether the checkbox an event came from is checked. */
export function inputChecked(event: Event): boolean {
  return event.target instanceof HTMLInputElement && event.target.checked;
}

/** Selects the text of the input an event came from (a link to copy by hand). */
export function selectInput(event: Event): void {
  if (event.target instanceof HTMLInputElement) event.target.select();
}
