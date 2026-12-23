import { describe, expect, it } from "vitest";
import { CHEER_WAIT_TICKS, newStride, nextGait, stepStride, type Stride, type StrideInput } from "./gait.js";

function run(s: Stride, ticks: number, over: Partial<StrideInput> & { speed: number }, from = 0): Stride[] {
  const out: Stride[] = [];
  for (let i = 0; i < ticks; i += 1) {
    s = stepStride(s, { dx: over.speed, tick: from + i, airborne: false, ducking: false, hold: false, ...over });
    out.push(s);
  }
  return out;
}

describe("stride", () => {
  it("starts with one starting stride, then walks", () => {
    const frames = run(newStride(), 80, { speed: 9 });
    const end = frames.findIndex((f) => !f.starting);
    expect(end).toBeGreaterThan(20);
    expect(end).toBeLessThan(45);
    expect(frames.slice(end).every((f) => !f.starting && f.gait === "walk")).toBe(true);
  });

  it("breaks into a run only on the foot strike, and does not flicker around the switch speed", () => {
    let s = run(newStride(), 60, { speed: 9 }).at(-1)!;
    expect(s.phase).toBeGreaterThan(0.5);
    let changes = 0;
    for (let i = 0; i < 400; i += 1) {
      const prev = s;
      s = run(s, 1, { speed: 13 + Math.sin(i / 7) * 0.45 + (i > 60 ? 0.3 : 0) }, i)[0]!;
      if (s.gait !== prev.gait) {
        changes += 1;
        expect(s.phase).toBeLessThan(prev.phase);
      }
    }
    expect(changes).toBe(1);
    expect(s.gait).toBe("run");
    expect(nextGait("run", 13)).toBe("run");
    expect(nextGait("run", 12)).toBe("walk");
  });

  it("cheers for exactly one stride, from the next foot strike", () => {
    let s = run(newStride(), 100, { speed: 18 }).at(-1)!;
    s = { ...s, cheerAsked: 100 };
    const frames = run(s, 90, { speed: 18 }, 100);
    const on = frames.map((f) => f.cheering);
    const first = on.indexOf(true);
    const last = on.lastIndexOf(true);
    expect(first).toBeGreaterThanOrEqual(0);
    expect(on.slice(first, last + 1).every(Boolean)).toBe(true);
    expect(frames[first]!.phase).toBeLessThan(0.5);
    expect(last - first).toBeGreaterThan(15);
    expect(last - first).toBeLessThan(30);
  });

  it("drops a cheer for a jump or a duck, and forgets one it cannot start in time", () => {
    const cheering = { ...newStride(), starting: false, phase: 3, cheering: true };
    expect(run(cheering, 1, { speed: 18, airborne: true })[0]!.cheering).toBe(false);
    expect(run(cheering, 1, { speed: 18, ducking: true })[0]!.cheering).toBe(false);
    const asked = { ...cheering, cheering: false, cheerAsked: 0 };
    expect(run(asked, CHEER_WAIT_TICKS + 5, { speed: 18, ducking: true }).at(-1)!.cheerAsked).toBe(-1);
  });

  it("waits on the first frame while a landing plays", () => {
    const s = { ...newStride(), phase: 5 };
    expect(run(s, 10, { speed: 18, hold: true }).at(-1)!.phase).toBe(0);
  });
});
