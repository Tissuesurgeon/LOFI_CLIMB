import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { POSE_FILES, advanceWalkPhase, landingTicks, posePath, selectPose, walkBob, walkPhase, walkUnitsPerFrame, type PoseInput } from "./poses.js";

const base: PoseInput = {
  alive: true,
  ducking: false,
  airborne: false,
  rising: false,
  vmag: 0,
  holdTicks: 0,
  holdMax: 14,
  ticksSinceTakeoff: 100,
  ticksSinceLand: 100,
  ticksSinceStart: 100,
  walkPhase: 0,
  reduceMotion: false,
};

describe("selectPose", () => {
  it("walks through all eight cycle frames", () => {
    const keys = Array.from({ length: 8 }, (_, f) => selectPose({ ...base, walkPhase: f + 0.5 }));
    expect(new Set(keys).size).toBe(8);
  });

  it("follows the real jump state", () => {
    const air = { ...base, airborne: true, rising: true, vmag: 28 };
    expect(selectPose({ ...air, ticksSinceTakeoff: 0 })).toBe("pJump1");
    expect(selectPose({ ...air, ticksSinceTakeoff: 3 })).toBe("pJump2");
    expect(selectPose({ ...air, ticksSinceTakeoff: 8, vmag: 20 })).toBe("pJump3");
    expect(selectPose({ ...air, ticksSinceTakeoff: 15, vmag: 3, holdTicks: 2 })).toBe("pJump4");
    expect(selectPose({ ...air, ticksSinceTakeoff: 15, vmag: 3, holdTicks: 14 })).toBe("pJump5");
    expect(selectPose({ ...air, ticksSinceTakeoff: 25, rising: false, vmag: 16 })).toBe("pJump6");
    expect(selectPose({ ...base, ticksSinceLand: 1 })).toBe("pJump7");
    expect(selectPose({ ...base, ticksSinceLand: 7 })).toBe("pJump8");
  });

  it("covers duck, hit and the start scramble", () => {
    expect(selectPose({ ...base, ducking: true })).toBe("pDuck");
    expect(selectPose({ ...base, alive: false, ducking: true })).toBe("pHit");
    expect(selectPose({ ...base, ticksSinceStart: 2 })).toBe("pPullup");
    expect(selectPose({ ...base, ticksSinceStart: 20 })).toBe("pScramble");
  });

  it("holds one frame with reduced motion", () => {
    expect(selectPose({ ...base, reduceMotion: true, walkPhase: 5 })).toBe("pWalk0");
  });
});

describe("walk timing", () => {
  it("steps faster as the run speeds up, but stays under one frame per tick", () => {
    const slowTicksPerFrame = walkUnitsPerFrame(12) / 12;
    const fastTicksPerFrame = walkUnitsPerFrame(22) / 22;
    expect(fastTicksPerFrame).toBeLessThan(slowTicksPerFrame);
    // The atlas has 3 frames per cycle frame, so 2+ ticks a cycle frame stays smooth.
    expect(fastTicksPerFrame).toBeGreaterThan(2);
  });

  it("runs with a longer stride at a readable cadence", () => {
    for (const v of [14, 18, 22, 26]) {
      const cyclesPerSecond = (v / (walkUnitsPerFrame(v, "run") * 8)) * 60;
      expect(cyclesPerSecond).toBeGreaterThan(1.8);
      expect(cyclesPerSecond).toBeLessThan(3.3);
      // within 15% of the planted stride, so the feet do not visibly slide
      expect(Math.abs(walkUnitsPerFrame(v, "run") / 54 - 1)).toBeLessThan(0.15);
    }
  });

  it("lands longer when hard and quicker at speed", () => {
    expect(landingTicks(true, 9).recover).toBeGreaterThan(landingTicks(false, 9).recover);
    expect(landingTicks(false, 22).recover).toBeLessThan(landingTicks(false, 9).recover);
  });

  it("wraps the phase and bobs down on the down frames", () => {
    expect(walkPhase(walkUnitsPerFrame(12) * 9, 12)).toBeCloseTo(1);
    expect(walkBob(1)).toBeCloseTo(1);
    expect(walkBob(3)).toBeCloseTo(-1);
  });

  it("maps every pose to a webp under art/runner/poses", () => {
    expect(Object.keys(POSE_FILES)).toHaveLength(21);
    expect(posePath("pJump5")).toBe("art/runner/poses/lofi-p-jump-05-apex-high.webp");
    for (const key of Object.keys(POSE_FILES) as (keyof typeof POSE_FILES)[]) {
      expect(existsSync(new URL(`../../public/${posePath(key)}`, import.meta.url))).toBe(true);
    }
  });

  it("advances the walk phase smoothly by distance, whatever the total distance", () => {
    // Far into a run with a speed that wobbles, each frame still moves the cycle a little.
    let phase = 0;
    for (let i = 0; i < 200; i++) {
      const speed = 9 + Math.sin(i) * 0.4;
      const next = advanceWalkPhase(phase, 9, speed);
      const step = (next - phase + 8) % 8;
      expect(step).toBeGreaterThan(0.2);
      expect(step).toBeLessThan(0.35);
      phase = next;
    }
    expect(advanceWalkPhase(3, 1e6, 9)).toBe(0);
  });
});
