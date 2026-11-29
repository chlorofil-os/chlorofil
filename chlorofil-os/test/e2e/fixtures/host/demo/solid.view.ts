/**
 * The Solid counter's views: components without JSX, so no Solid JSX transform meets
 * React's. They build their elements once and bind the changing text with `insert`, the runtime
 * call compiled Solid JSX makes; mounted through `fromSolid` (spec 03-views §2).
 */
import type { JSX } from "solid-js";
import { insert } from "solid-js/web";
import type { FullContext, ThumbnailContext } from "@/core";
import { fromSolid } from "@/adapters/solid";
import { type CounterData, DEMO_CLASSES, increment } from "./counter";

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  demo?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (demo) node.dataset["demo"] = demo;
  return node;
}

function Thumbnail(props: { ctx: () => ThumbnailContext }): JSX.Element {
  const text = el("p", DEMO_CLASSES.thumbnail);
  insert(text, () => `Solid · ${props.ctx().summary.text ?? ""}`);
  return text;
}

function Full(props: { ctx: () => FullContext<CounterData> }): JSX.Element {
  const box = el("div", DEMO_CLASSES.box, "solid");
  const heading = el("p", DEMO_CLASSES.heading);
  heading.textContent = "Solid counter";
  const count = el("p", "", "count");
  insert(count, () => `Count: ${props.ctx().data.count}`);
  const path = el("p", DEMO_CLASSES.muted, "path-length");
  insert(path, () => `ctx.path.length: ${props.ctx().path.length}`);
  const button = el("button", DEMO_CLASSES.button);
  button.type = "button";
  button.textContent = "Increment";
  button.addEventListener("click", () => props.ctx().setData(increment));
  box.append(heading, count, path, button);
  return box;
}

export const thumbnail = fromSolid<ThumbnailContext>(Thumbnail);
export const full = fromSolid<FullContext<CounterData>>(Full);
