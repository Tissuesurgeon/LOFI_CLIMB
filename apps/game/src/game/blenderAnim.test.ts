import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LOFI_ANIM, animDisplayH, atlasFrame, atlasRef, isAnimKey, poseGroup, selectAnim, type AnimInput } from "./blenderAnim.js";
import { RECOVER_TICKS, TAKEOFF_PUSH_TICKS } from "./poses.js";

const base: AnimInput = {
  key: "pWalk0",
  walkPhase: 0,
  ticksSinceTakeoff: 100,
  ticksSinceLand: 100,
  ticksInGroup: 0,
  nowMs: 0,
  msSinceHit: 0,
  reduceMotion: false,
};

describe("blender Lofi animation", () => {
  it("has contiguous groups that fill the atlas", () => {
    let next = 0;
    for (const g of Object.values(LOFI_ANIM.groups)) {
      expect(g.start).toBe(next);
      next += g.count;
    }
    expect(next).toBe(71);
    expect(LOFI_ANIM.sheets.reduce((n, s) => n + s.count, 0)).toBe(71);
    for (const s of LOFI_ANIM.sheets) {
      expect(existsSync(new URL(`../../public/${s.path}`, import.meta.url))).toBe(true);
      // each atlas stays within 2048 px a side
      expect(LOFI_ANIM.cols * LOFI_ANIM.frameW).toBeLessThanOrEqual(2048);
      expect(Math.ceil(s.count / LOFI_ANIM.cols) * LOFI_ANIM.frameH).toBeLessThanOrEqual(2048);
    }
  });

  it("maps every painted pose to a group", () => {
    expect(poseGroup("pWalk3")).toBe("walk");
    expect(poseGroup("pJump5")).toBe("jump_apex_high");
    expect(poseGroup("pHit")).toBe("hit");
    expect(poseGroup("pScramble")).toBe("walk");
  });

  it("walks all 24 frames over one walk phase cycle, with each painted key on its own frame", () => {
    const frames = new Set(Array.from({ length: 48 }, (_, k) => selectAnim({ ...base, walkPhase: (k / 48) * 8 }).frame));
    expect(frames.size).toBe(24);
    expect(selectAnim({ ...base, walkPhase: 2 }).frame).toBe(6);
  });

  it("follows takeoff and landing ticks to the end of each group", () => {
    expect(selectAnim({ ...base, key: "pJump1", ticksSinceTakeoff: 0 }).frame).toBe(0);
    expect(selectAnim({ ...base, key: "pJump2", ticksSinceTakeoff: TAKEOFF_PUSH_TICKS - 1 }).frame).toBe(2);
    expect(selectAnim({ ...base, key: "pJump7", ticksSinceLand: 0 }).frame).toBe(0);
    expect(selectAnim({ ...base, key: "pJump8", ticksSinceLand: RECOVER_TICKS - 1 }).frame).toBe(4);
  });

  it("plays apex-high through once on sim ticks and loops the other air holds on time", () => {
    expect(selectAnim({ ...base, key: "pJump5", ticksInGroup: 0 })).toEqual({ group: "jump_apex_high", frame: 0 });
    expect(selectAnim({ ...base, key: "pJump5", ticksInGroup: 5 }).frame).toBe(2);
    expect(selectAnim({ ...base, key: "pJump5", ticksInGroup: 500 }).frame).toBe(3);
    expect(selectAnim({ ...base, key: "pJump3", ticksInGroup: 500, nowMs: (1000 / 12) * 7 + 1 }).frame).toBe(1);
  });

  it("loops the duck hold by time and holds the last hit frame", () => {
    expect(selectAnim({ ...base, key: "pDuck", nowMs: (1000 / 12) * 3 + 1 }).frame).toBe(3);
    expect(selectAnim({ ...base, key: "pHit", msSinceHit: 5000 }).frame).toBe(7);
    expect(atlasFrame("hit", 7)).toBe(70);
    expect(atlasRef("walk", 0)).toEqual({ key: "lofiAnimA", frame: 0 });
    expect(atlasRef("jump_rise", 0)).toEqual({ key: "lofiAnimB", frame: 6 });
    expect(atlasRef("hit", 7)).toEqual({ key: "lofiAnimC", frame: 22 });
    expect(isAnimKey("lofiAnimB")).toBe(true);
    expect(isAnimKey("pHit")).toBe(false);
  });

  it("shows the standing figure at the painted figure's height", () => {
    expect(animDisplayH(100) * LOFI_ANIM.charHFrac).toBeCloseTo((100 * 417) / 440);
  });
});
