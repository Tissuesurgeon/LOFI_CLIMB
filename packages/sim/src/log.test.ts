import { describe, expect, it } from "vitest";
import { ACTION, decodeLog, encodeLog, fromHex, LogError, LogRecorder, toHex, type InputEvent } from "./log.js";
import { Rng } from "./rng.js";

describe("input log", () => {
  it("encodes (delta << 2 | action) as LEB128", () => {
    expect([...encodeLog([{ tick: 0, action: ACTION.JUMP_DOWN }])]).toEqual([0x00]);
    expect([...encodeLog([{ tick: 3, action: ACTION.DUCK_UP }])]).toEqual([0x0f]);
    expect([...encodeLog([{ tick: 40, action: ACTION.JUMP_UP }])]).toEqual([0xa1, 0x01]);
    expect([...encodeLog([{ tick: 1 << 20, action: ACTION.DUCK_DOWN }])]).toEqual([0x82, 0x80, 0x80, 0x02]);
    expect(
      [...encodeLog([
        { tick: 10, action: ACTION.JUMP_DOWN },
        { tick: 10, action: ACTION.JUMP_UP },
      ])],
    ).toEqual([0x28, 0x01]);
  });

  it("round-trips random logs", () => {
    const rng = new Rng(2026n);
    for (let n = 0; n < 200; n += 1) {
      const events: InputEvent[] = [];
      let tick = 0;
      const count = rng.nextRange(0, 300);
      for (let i = 0; i < count; i += 1) {
        tick += rng.nextRange(0, 4) === 0 ? rng.nextRange(0, 100_000) : rng.nextRange(0, 60);
        events.push({ tick, action: rng.nextRange(0, 4) as InputEvent["action"] });
      }
      expect(decodeLog(encodeLog(events))).toEqual(events);
    }
  });

  it("rejects bad events and bad bytes", () => {
    expect(() =>
      encodeLog([
        { tick: 5, action: 0 },
        { tick: 4, action: 1 },
      ]),
    ).toThrow(LogError);
    expect(() => encodeLog([{ tick: 0, action: 4 as never }])).toThrow(LogError);
    expect(() => decodeLog(Uint8Array.from([0x80]))).toThrow(LogError);
    expect(() => decodeLog(Uint8Array.from([0x80, 0x80, 0x80, 0x80, 0x80, 0x01]))).toThrow(LogError);
    expect(decodeLog(Uint8Array.from([0xff, 0xff, 0xff, 0xff, 0x7f]))).toEqual([
      { tick: 8_589_934_591, action: 3 },
    ]);
  });

  it("converts to and from hex", () => {
    const bytes = Uint8Array.from([0, 1, 0xab, 0xff]);
    expect(toHex(bytes)).toBe("0001abff");
    expect(fromHex("0x0001ABFF")).toEqual(bytes);
    expect(() => fromHex("abc")).toThrow(LogError);
    expect(() => fromHex("zz")).toThrow(LogError);
  });

  it("records events in order", () => {
    const recorder = new LogRecorder();
    recorder.record(2, ACTION.JUMP_DOWN);
    recorder.record(9, ACTION.JUMP_UP);
    expect(decodeLog(recorder.toBytes())).toEqual(recorder.events);
  });
});
