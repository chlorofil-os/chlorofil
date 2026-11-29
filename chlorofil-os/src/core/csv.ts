/**
 * CSV text (RFC 4180) for file results (decision 167): cells quoted when they hold a comma, a
 * quote, a line break or edge spaces, quotes doubled, rows ended by CRLF. Pure.
 */
import type { JsonValue } from "./jsonSchema";

/**
 * A JSON value as a cell's text: a string as is, a number or boolean as written, null or a
 * missing value empty, an array or object as its JSON.
 */
export function csvValue(value: JsonValue | undefined): string {
  if (value === undefined || value === null) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value);
}

/** One cell, quoted when it must be. */
export function csvCell(text: string): string {
  return /[",\r\n]|^\s|\s$/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** `rows` (the header first, when there is one) as CSV text, each row ended by CRLF. */
export function toCsv(rows: readonly (readonly string[])[]): string {
  return rows.map((row) => `${row.map(csvCell).join(",")}\r\n`).join("");
}
