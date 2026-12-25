import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BLINK_MS, DUCK_IN_TICKS, DUCK_OUT_TICKS, LOFI_ANIM, airShare, animDisplayH, blinkAt, atlasFrame, atlasRef, isAnimKey, poseGroup, selectAnim, type AnimInput } from "./blenderAnim.js";
import { CRASH_MS } from "./feel.js";
import { LOFI_HEAD, LOFI_LIDS } from "./lofiHead.js";
import { RECOVER_TICKS, TAKEOFF_PUSH_TICKS } from "./poses.js";

const base: AnimInput = {
  key: "pWalk0",
  walkPhase: 0,
  ticksSinceTakeoff: 100,
  ticksSinceLand: 100,
  ticksInGroup: 0,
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
    expect(next).toBe(143);
    expect(LOFI_ANIM.sheets.reduce((n, s) => n + s.count, 0)).toBe(143);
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

  it("plays apex-high through once on sim ticks", () => {
    expect(selectAnim({ ...base, key: "pJump5", ticksInGroup: 0 })).toEqual({ group: "jump_apex_high", frame: 0 });
    expect(selectAnim({ ...base, key: "pJump5", ticksInGroup: 5 }).frame).toBe(2);
    expect(selectAnim({ ...base, key: "pJump5", ticksInGroup: 500 }).frame).toBe(3);
  });

  it("keeps his arms up when he falls from the high apex", () => {
    const fall = (vy: number, highJump: boolean) => selectAnim({ ...base, key: "pJump6", vy, highJump }).frame;
    expect(fall(-10, false)).toBeLessThan(10);
    expect(fall(-10, true)).toBe(10);
    expect(fall(-60, true)).toBe(13);
  });

  it("follows the real vertical speed in the air, never backwards", () => {
    let last = -1;
    for (let vy = 31; vy >= -60; vy -= 1) {
      const a = selectAnim({ ...base, key: vy >= 0 ? "pJump3" : "pJump6", vy });
      expect(a.group).toBe("jump_air");
      expect(a.frame).toBeGreaterThanOrEqual(last);
      last = a.frame;
    }
    expect(last).toBe(LOFI_ANIM.groups.jump_air.count - 1);
    expect(airShare(0)).toBe(0.5);
  });

  it("picks the gait, the start, the cheer and the hard landing", () => {
    expect(selectAnim({ ...base, gait: "run", walkPhase: 4 })).toEqual({ group: "run", frame: 12 });
    expect(selectAnim({ ...base, gait: "run", starting: true }).group).toBe("start");
    expect(selectAnim({ ...base, gait: "run", cheering: true, walkPhase: 4 })).toEqual({ group: "cheer", frame: 6 });
    // getting up from the duck comes first
    expect(selectAnim({ ...base, cheering: true, ticksSinceUnduck: 0 }).group).toBe("duck_out");
    const land = { ...base, key: "pJump7" as const, hardLanding: true, landTicks: 8, recoverTicks: 13 };
    expect(selectAnim({ ...land, ticksSinceLand: 0 })).toEqual({ group: "jump_land_hard", frame: 0 });
    expect(selectAnim({ ...land, ticksSinceLand: 7 }).frame).toBe(5);
    expect(selectAnim({ ...land, key: "pJump8", ticksSinceLand: 12 })).toEqual({ group: "jump_recover", frame: 4 });
  });

  it("drops into the knuckle-run, steps it with the ground, and pushes back up", () => {
    const duck = { ...base, key: "pDuck" as const, ticksSinceUnduck: 999 };
    expect(selectAnim({ ...duck, ticksSinceDuck: 0 })).toEqual({ group: "duck_in", frame: 0 });
    expect(selectAnim({ ...duck, ticksSinceDuck: DUCK_IN_TICKS - 1 })).toEqual({ group: "duck_in", frame: 3 });
    expect(selectAnim({ ...duck, ticksSinceDuck: DUCK_IN_TICKS }).group).toBe("duck");
    // two knuckle-run cycles per walk cycle, on the walk phase
    expect(selectAnim({ ...duck, ticksSinceDuck: 99, walkPhase: 0 }).frame).toBe(0);
    expect(selectAnim({ ...duck, ticksSinceDuck: 99, walkPhase: 2 }).frame).toBe(6);
    expect(selectAnim({ ...duck, ticksSinceDuck: 99, walkPhase: 4 }).frame).toBe(0);
    expect(selectAnim({ ...base, ticksSinceUnduck: 0 })).toEqual({ group: "duck_out", frame: 0 });
    expect(selectAnim({ ...base, ticksSinceUnduck: DUCK_OUT_TICKS - 1 })).toEqual({ group: "duck_out", frame: 3 });
    expect(selectAnim({ ...base, ticksSinceUnduck: DUCK_OUT_TICKS }).group).toBe("walk");
    // no transitions with reduced motion
    expect(selectAnim({ ...duck, ticksSinceDuck: 0, reduceMotion: true }).group).toBe("duck");
  });

  it("tumbles once and ends lying in the snow", () => {
    let last = -1;
    for (let ms = 0; ms <= CRASH_MS - 160; ms += 10) {
      const { frame } = selectAnim({ ...base, key: "pHit", msSinceHit: ms });
      expect(frame).toBeGreaterThanOrEqual(last);
      last = frame;
    }
    for (let ms = CRASH_MS; ms < 6000; ms += 90) expect(selectAnim({ ...base, key: "pHit", msSinceHit: ms }).frame).toBeGreaterThanOrEqual(11);
  });

  it("finds every frame in its atlas", () => {
    expect(atlasRef("walk", 0)).toEqual({ key: "lofiAnimA", frame: 0 });
    expect(atlasRef("run", 0)).toEqual({ key: "lofiAnimB", frame: 0 });
    expect(atlasRef("cheer", 11)).toEqual({ key: "lofiAnimF", frame: 22 });
    expect(atlasFrame("cheer", 11)).toBe(142);
    expect(isAnimKey("lofiAnimB")).toBe(true);
    expect(isAnimKey("pHit")).toBe(false);
  });

  it("has a head pivot for every atlas frame and the lids art", () => {
    expect(LOFI_HEAD.length).toBe(143);
    expect(existsSync(new URL(`../../public/${LOFI_LIDS.path}`, import.meta.url))).toBe(true);
    // no blink over the wide-eyed hit frames
    const hit = LOFI_ANIM.groups.hit;
    expect(LOFI_HEAD.slice(hit.start, hit.start + hit.count).every((h) => h[5] === 0)).toBe(true);
    expect(LOFI_HEAD.slice(0, 24).every((h) => h[5] === 1)).toBe(true);
  });

  it("blinks briefly every few seconds, never for long", () => {
    let shut = 0;
    let blinks = 0;
    let run = 0;
    let longest = 0;
    const step = 10;
    for (let ms = 0; ms < 60_000; ms += step) {
      if (blinkAt(ms)) {
        shut += step;
        run += step;
        if (run === step) blinks++;
        longest = Math.max(longest, run);
      } else run = 0;
    }
    expect(blinks).toBeGreaterThanOrEqual(10);
    expect(blinks).toBeLessThanOrEqual(30);
    expect(longest).toBeLessThanOrEqual(BLINK_MS);
    expect(shut / 60_000).toBeLessThan(0.08);
    expect(blinkAt(-1)).toBe(false);
    expect(blinkAt(Number.NaN)).toBe(false);
  });

  it("shows the standing figure at the painted figure's height", () => {
    expect(animDisplayH(100) * LOFI_ANIM.charHFrac).toBeCloseTo((100 * 417) / 440);
  });
});
