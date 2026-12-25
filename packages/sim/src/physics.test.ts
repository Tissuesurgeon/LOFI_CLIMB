import { describe, expect, it } from "vitest";
import { jumpArc, KIND, speedAt, type CourseSource, type Entry } from "./course.js";
import { ACTION, type Action } from "./log.js";
import { applyModifier, DEFAULT_PARAMS as PLAYABLE, type Params } from "./params.js";
import { CLASSIC_PARAMS as DEFAULT_PARAMS } from "./classicParams.fixture.js";
import { cloneState, createState, type State } from "./state.js";
import { applyAction, step } from "./step.js";

const P = DEFAULT_PARAMS;
const FAR: Entry = {
  obstacle: { kind: KIND.SPIKES, x: 1_000_000_000, w: 80, yBottom: 0, yTop: 80 },
  gap: 1_000,
  flake: null,
};
const OPEN: CourseSource = { entry: () => FAR };
const { JUMP_DOWN, JUMP_UP, DUCK_DOWN, DUCK_UP } = ACTION;

function play(p: Params, inputs: Record<number, Action[]>, ticks: number): State[] {
  const s = createState();
  const frames: State[] = [];
  for (let t = 0; t < ticks; t += 1) {
    for (const action of inputs[t] ?? []) applyAction(s, action, p);
    step(s, OPEN, p);
    frames.push(cloneState(s));
  }
  return frames;
}

const peak = (frames: State[]) => Math.max(...frames.map((f) => f.y));
const landedAt = (frames: State[]) => frames.findIndex((f, i) => i > 0 && !f.airborne);

describe("jump", () => {
  it("peaks at 144 units on a tap", () => {
    const frames = play(P, { 0: [JUMP_DOWN, JUMP_UP] }, 60);
    expect(peak(frames)).toBe(144);
    expect(frames.at(-1)!.y).toBe(0);
  });

  it("peaks at 254 units on a full hold and follows the documented arc", () => {
    const frames = play(P, { 0: [JUMP_DOWN] }, 60);
    expect(peak(frames)).toBe(254);
    expect(frames.slice(0, 24).map((f) => f.y)).toEqual(jumpArc(P));
    expect(landedAt(frames)).toBe(24);
    expect(frames[24]!.y).toBe(0);
  });

  it("cannot go higher by holding past holdMax", () => {
    expect(peak(play(P, { 0: [JUMP_DOWN] }, 200))).toBe(254);
  });

  it("lands in between when released early", () => {
    const top = peak(play(P, { 0: [JUMP_DOWN], 4: [JUMP_UP] }, 60));
    expect(top).toBeGreaterThan(144);
    expect(top).toBeLessThan(254);
  });

  it("only starts on the ground, with no double jump and no buffered jump", () => {
    const frames = play(P, { 0: [JUMP_DOWN, JUMP_UP], 10: [JUMP_DOWN, JUMP_UP], 15: [JUMP_DOWN] }, 80);
    expect(peak(frames)).toBe(144);
    expect(frames.slice(30).every((f) => !f.airborne && f.y === 0)).toBe(true);
  });

  it("ignores a second press within minJumpGapTicks", () => {
    const s = createState();
    applyAction(s, JUMP_DOWN, P);
    applyAction(s, JUMP_UP, P);
    step(s, OPEN, P);
    step(s, OPEN, P);
    applyAction(s, JUMP_DOWN, P);
    expect(s.jumpHeld).toBe(false);
    expect(s.lastPressTick).toBe(0);
    step(s, OPEN, P);
    applyAction(s, JUMP_DOWN, P);
    expect(s.jumpHeld).toBe(true);
    expect(s.lastPressTick).toBe(3);
  });

  it("falls fast while Down is held in the air", () => {
    const normal = landedAt(play(P, { 0: [JUMP_DOWN], 12: [JUMP_UP] }, 60));
    const fast = landedAt(play(P, { 0: [JUMP_DOWN], 12: [JUMP_UP, DUCK_DOWN] }, 60));
    expect(fast).toBeLessThan(normal);
  });

  it("falls faster than it rises in the playable table", () => {
    const tap = play(PLAYABLE, { 0: [JUMP_DOWN, JUMP_UP] }, 80);
    const hold = play(PLAYABLE, { 0: [JUMP_DOWN] }, 80);
    expect([peak(tap), landedAt(tap)]).toEqual([225, 27]);
    expect([peak(hold), landedAt(hold)]).toEqual([325, 33]);
    for (const frames of [tap, hold]) {
      const top = frames.findIndex((f) => f.y === peak(frames));
      expect(landedAt(frames) - top).toBeLessThan(top + 1);
    }
  });

  it("clears the first small snowball with a tap", () => {
    // At the starting speed Lofi's box overlaps an 80-wide ball for 200 / 9 ticks.
    const over = play(PLAYABLE, { 0: [JUMP_DOWN, JUMP_UP] }, 80).filter((f) => f.y >= PLAYABLE.spikeHMax).length;
    expect(over * PLAYABLE.v0).toBeGreaterThan(PLAYABLE.spikeWMax + PLAYABLE.lofiW);
  });

  it("gives a quick press a fair window over the first small snowball", () => {
    const ball: Entry = { obstacle: { kind: KIND.SPIKES, x: 1_600, w: 80, yBottom: 0, yTop: 80 }, gap: 1_000, flake: null };
    const course: CourseSource = { entry: (i) => (i === 0 ? ball : FAR) };
    const window = (hold: number) => {
      let good = 0;
      for (let press = 0; press < 200; press += 1) {
        const s = createState();
        while (s.alive && (s.entry === 0 || s.airborne)) {
          if (s.tick === press) applyAction(s, JUMP_DOWN, PLAYABLE);
          if (s.tick === press + hold) applyAction(s, JUMP_UP, PLAYABLE);
          step(s, course, PLAYABLE);
        }
        if (s.alive) good += 1;
      }
      return good;
    };
    // A finger is down for about 6 ticks: 0.2 s to get it right. Even the shortest tap gets 0.13 s.
    expect(window(6)).toBeGreaterThanOrEqual(12);
    expect(window(0)).toBeGreaterThanOrEqual(8);
  });

  it("jumps higher in Low Gravity week", () => {
    expect(peak(play(applyModifier(P, 2), { 0: [JUMP_DOWN] }, 120))).toBeGreaterThan(254);
  });
});

describe("duck", () => {
  it("only ducks on the ground", () => {
    const frames = play(P, { 0: [DUCK_DOWN], 5: [JUMP_DOWN], 6: [JUMP_UP] }, 40);
    expect(frames[0]!.ducking).toBe(true);
    expect(frames[5]!.airborne).toBe(true);
    expect(frames[5]!.ducking).toBe(false);
    expect(frames.at(-1)!.ducking).toBe(true);
    const up = play(P, { 0: [DUCK_DOWN], 3: [DUCK_UP] }, 5);
    expect(up[3]!.ducking).toBe(false);
  });
});

describe("speed", () => {
  it("moves by the speed at the current x, rising with distance", () => {
    const frames = play(P, {}, 12_000);
    let x = 0;
    for (const f of frames) {
      expect(f.x - x).toBe(speedAt(x, P));
      x = f.x;
    }
    expect(speedAt(x, P)).toBe(P.vMax);
  });
});

describe("inputs that change nothing", () => {
  it("are ignored, so a noisy log plays like a clean one", () => {
    const clean = play(P, { 0: [JUMP_DOWN], 10: [JUMP_UP] }, 40);
    const noisy = play(
      P,
      { 0: [JUMP_UP, JUMP_DOWN, DUCK_UP], 1: [JUMP_DOWN], 10: [JUMP_UP], 11: [JUMP_UP], 12: [DUCK_UP] },
      40,
    );
    expect(noisy).toEqual(clean);
  });
});
