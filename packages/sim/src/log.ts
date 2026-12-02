import { idiv } from "./int.js";

export const ACTION = {
  JUMP_DOWN: 0,
  JUMP_UP: 1,
  DUCK_DOWN: 2,
  DUCK_UP: 3,
} as const;
export type Action = (typeof ACTION)[keyof typeof ACTION];

/** An input applied at the start of `tick`. */
export interface InputEvent {
  tick: number;
  action: Action;
}

/** A varint holds at most 5 bytes (35 bits), the same limit `sim.move` enforces. */
export const MAX_VARINT_BYTES = 5;
const VARINT_LIMIT = 34_359_738_368;

export class LogError extends Error {
  override name = "LogError";
}

/** Each event is one unsigned LEB128 varint of `(delta_ticks << 2) | action`. */
export function encodeLog(events: readonly InputEvent[]): Uint8Array {
  const out: number[] = [];
  let previous = 0;
  for (const event of events) {
    if (!Number.isSafeInteger(event.tick) || event.tick < previous) throw new LogError("events must be in tick order");
    if (!Number.isInteger(event.action) || event.action < 0 || event.action > 3) throw new LogError("bad action");
    let value = (event.tick - previous) * 4 + event.action;
    if (value >= VARINT_LIMIT) throw new LogError("gap between events is too long");
    previous = event.tick;
    do {
      let byte = value % 128;
      value = idiv(value, 128);
      if (value > 0) byte += 128;
      out.push(byte);
    } while (value > 0);
  }
  return Uint8Array.from(out);
}

export function decodeLog(bytes: Uint8Array): InputEvent[] {
  const events: InputEvent[] = [];
  let tick = 0;
  let i = 0;
  while (i < bytes.length) {
    let value = 0;
    let scale = 1;
    let n = 0;
    for (;;) {
      if (i >= bytes.length) throw new LogError("truncated varint");
      if (n === MAX_VARINT_BYTES) throw new LogError("varint too long");
      const byte = bytes[i]!;
      i += 1;
      n += 1;
      value += (byte % 128) * scale;
      scale *= 128;
      if (byte < 128) break;
    }
    tick += idiv(value, 4);
    events.push({ tick, action: (value % 4) as Action });
  }
  return events;
}

/** Collects inputs as they happen and encodes them for `submit_run`. */
export class LogRecorder {
  private readonly list: InputEvent[] = [];

  record(tick: number, action: Action): void {
    this.list.push({ tick, action });
  }

  get events(): readonly InputEvent[] {
    return this.list;
  }

  toBytes(): Uint8Array {
    return encodeLog(this.list);
  }
}

export function toHex(bytes: Uint8Array): string {
  let hex = "";
  for (const byte of bytes) hex += byte.toString(16).padStart(2, "0");
  return hex;
}

const HEX_DIGITS = "0123456789abcdef";

export function fromHex(hex: string): Uint8Array {
  const clean = (hex.startsWith("0x") ? hex.slice(2) : hex).toLowerCase();
  if (clean.length % 2 !== 0) throw new LogError("bad hex");
  const out = new Uint8Array(idiv(clean.length, 2));
  for (let i = 0; i < out.length; i += 1) {
    const high = HEX_DIGITS.indexOf(clean[i * 2]!);
    const low = HEX_DIGITS.indexOf(clean[i * 2 + 1]!);
    if (high < 0 || low < 0) throw new LogError("bad hex");
    out[i] = high * 16 + low;
  }
  return out;
}
