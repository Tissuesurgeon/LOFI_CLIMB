import { describe, expect, it } from "vitest";
import { ACTION, applyAction, createState, DEFAULT_PARAMS, step, type CourseSource } from "@lofi/sim";
import { ballChunks, CRASH, CRASH_MS, crashAt, HARD_LANDING, landingWeight, snowArc, speedShare, Spring } from "./feel.js";

/** The fall speed of a real jump as it reaches the snow. */
function impact(hold: number, fastFallAt = -1): number {
  const far: CourseSource = { entry: () => ({ obstacle: { kind: 0, x: 1e9, w: 80, yBottom: 0, yTop: 80 }, gap: 0, flake: null }) };
  const s = createState();
  applyAction(s, ACTION.JUMP_DOWN, DEFAULT_PARAMS);
  let last = 0;
  for (let t = 0; t < 100; t += 1) {
    if (t === hold) applyAction(s, ACTION.JUMP_UP, DEFAULT_PARAMS);
    if (t === fastFallAt) applyAction(s, ACTION.DUCK_DOWN, DEFAULT_PARAMS);
    step(s, far, DEFAULT_PARAMS);
    if (!s.airborne) return last;
    last = s.vmag;
  }
  return last;
}

describe("landing weight", () => {
  it("grows from a tap to a full hold to a fast fall, and only the last is hard", () => {
    const tap = landingWeight(impact(0));
    const hold = landingWeight(impact(30));
    const fast = landingWeight(impact(30, 22));
    expect(tap).toBeGreaterThan(0);
    expect(hold).toBeGreaterThan(tap);
    expect(fast).toBeGreaterThan(hold);
    expect(hold).toBeLessThan(HARD_LANDING);
    expect(fast).toBeGreaterThanOrEqual(HARD_LANDING);
    expect(landingWeight(500)).toBe(1);
  });
});

describe("spring", () => {
  it("settles on its target without overshooting, at any frame rate", () => {
    for (const dt of [4, 16.7, 50, 100]) {
      const s = new Spring(11);
      for (let t = 0; t < 1500; t += dt) expect(s.step(100, dt)).toBeLessThanOrEqual(100.001);
      expect(s.x).toBeCloseTo(100, 0);
    }
  });

  it("comes back from a kick", () => {
    const s = new Spring(11);
    s.kick(-200);
    expect(s.step(0, 50)).toBeLessThan(0);
    for (let i = 0; i < 100; i += 1) s.step(0, 16);
    expect(Math.abs(s.x)).toBeLessThan(0.01);
  });
});

describe("crash", () => {
  it("throws him back once, bounces lower, and stops", () => {
    expect(crashAt(0)).toEqual({ back: 0, up: 0 });
    let back = 0;
    let throwPeak = 0;
    let bouncePeak = 0;
    for (let ms = 0; ms <= CRASH_MS; ms += 5) {
      const p = crashAt(ms);
      expect(p.back).toBeGreaterThanOrEqual(back - 1e-9);
      expect(p.back - back).toBeLessThan(0.03);
      expect(p.up).toBeGreaterThanOrEqual(-1e-9);
      back = p.back;
      if (ms < CRASH.hold + CRASH.air) throwPeak = Math.max(throwPeak, p.up);
      else bouncePeak = Math.max(bouncePeak, p.up);
    }
    expect(throwPeak).toBeCloseTo(1, 1);
    expect(bouncePeak).toBeLessThan(0.2);
    expect(crashAt(99_999)).toEqual({ back: 1, up: 0 });
    // The run-over card waits for this, so it stays under a second.
    expect(CRASH_MS).toBeLessThan(1000);
  });
});

describe("broken snowball", () => {
  it("throws every chunk up and brings each one down to the snow", () => {
    for (const size of [30, 60, 140]) {
      const chunks = ballChunks(size);
      expect(chunks).toBe(ballChunks(size));
      for (const c of chunks) {
        // it starts inside the ball
        expect(Math.hypot(c.x, c.y) + c.r).toBeLessThan(size * 0.56);
        expect(c.landsAt).toBeGreaterThan(3);
        expect(c.landsAt).toBeLessThan(110);
      }
    }
  });
});

describe("thrown snow", () => {
  it("goes up, comes down, and drifts downhill", () => {
    expect(snowArc(4, 0, 2).y).toBeGreaterThan(0);
    expect(snowArc(60, 0, 2).y).toBeLessThan(0);
    expect(snowArc(20, 0, 2).x).toBeLessThan(0);
    expect(speedShare(12)).toBe(0);
    expect(speedShare(22)).toBe(1);
  });
});
