/** A shared controller drawn by a part of the Web Components shell. */
import type { Controller, Stop } from "@/shell-common/controller";

/** Draws `controller`'s snapshot now and on every change, and starts it. Returns the stop. */
export function drawController<S>(controller: Controller<S>, draw: (view: S) => void): Stop {
  const redraw = () => draw(controller.snapshot());
  redraw();
  const off = controller.subscribe(redraw);
  const stop = controller.start();
  return () => {
    off();
    stop();
  };
}

/** `el`'s text, left alone while it is the same: a live region speaks only a change. */
export function showText(el: HTMLElement, text: string): void {
  if (el.textContent !== text) el.textContent = text;
}
