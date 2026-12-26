/** Reads the loosely typed JSON of a chain event. */
import { fromBase64 } from "@mysten/sui/utils";

export type Json = Record<string, unknown>;

export const str = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
export const num = (v: unknown) => Number(str(v));
export const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** A `vector<u8>` comes as base64 text or as a list of numbers, depending on the node. */
export function hexOf(v: unknown): string {
  const bytes = typeof v === "string" ? fromBase64(v) : Uint8Array.from(list(v).map(num));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
