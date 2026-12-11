import { describe, expect, it } from "vitest";
import { KIND, type CourseSource, type Entry, type Flake, type Kind } from "./course.js";
import { ACTION, type Action } from "./log.js";
import { type Params } from "./params.js";
import { CLASSIC_PARAMS as DEFAULT_PARAMS } from "./classicParams.fixture.js";
import { pointsOf } from "./run.js";
import { cloneState, createState, NO_CLEARANCE, type State } from "./state.js";
import { applyAction, step } from "./step.js";

const P = DEFAULT_PARAMS;
const { JUMP_DOWN, DUCK_DOWN } = ACTION;

function entry(kind: Kind, x: number, w: number, yBottom: number, yTop: number, flake: Flake | null = null): Entry {
  return { obstacle: { kind, x, w, yBottom, yTop }, gap: 1_000, flake };
}
const owl = (band: "low" | "mid" | "high", x: number, p: Params = P): Entry =>
  band === "low"
    ? entry(KIND.OWL_LOW, x, p.owlW, p.owlLowBottom, p.owlLowTop)
    : band === "mid"
      ? entry(KIND.OWL_MID, x, p.owlW, p.owlMidBottom, p.owlMidTop)
      : entry(KIND.OWL_HIGH, x, p.owlW, p.owlHighBottom, p.owlHighTop);
const far = entry(KIND.SPIKES, 1_000_000_000, 80, 0, 80);

function course(...list: Entry[]): CourseSource {
  return { entry: (i) => list[i] ?? far };
}

function play(c: CourseSource, inputs: Record<number, Action[]>, ticks: number, p: Params = P): State[] {
  const s = createState();
  const frames: State[] = [];
  for (let t = 0; t < ticks; t += 1) {
    for (const action of inputs[t] ?? []) applyAction(s, action, p);
    step(s, c, p);
    frames.push(cloneState(s));
  }
  return frames;
}

// At 22 units per tick Lofi's box [x, x + 120) overlaps an obstacle at 3000 from tick 130.
describe("owls", () => {
  it("a standing Lofi clears a high owl", () => {
    const end = play(course(owl("high", 3_000)), {}, 200).at(-1)!;
    expect(end.alive).toBe(true);
    expect(end.counters.owls).toBe(1);
    expect(end.bonus).toBe(P.pointsOwl);
    expect(end.minClear).toBe(NO_CLEARANCE);
  });

  it("a mid owl stops a standing Lofi", () => {
    expect(play(course(owl("mid", 3_000)), {}, 200).at(-1)!.alive).toBe(false);
  });

  it("ducking clears a mid owl", () => {
    const end = play(course(owl("mid", 3_000)), { 0: [DUCK_DOWN] }, 200).at(-1)!;
    expect(end.alive).toBe(true);
    expect(end.counters.owls).toBe(1);
    expect(end.counters.nearMisses).toBe(0);
  });

  it("jumping into a high owl ends the run", () => {
    const frames = play(course(owl("high", 3_000)), { 125: [JUMP_DOWN] }, 200);
    const death = frames.findIndex((f) => !f.alive);
    expect(death).toBeGreaterThan(125);
    expect(frames[death]!.airborne).toBe(true);
    expect(frames.at(-1)!.tick).toBe(death + 1);
  });

  it("a low owl must be jumped", () => {
    expect(play(course(owl("low", 3_000)), { 0: [DUCK_DOWN] }, 200).at(-1)!.alive).toBe(false);
    expect(play(course(owl("low", 3_000)), { 121: [JUMP_DOWN] }, 200).at(-1)!.alive).toBe(true);
  });
});

describe("spikes and crevasses", () => {
  it("jumping clears spikes for 10 points", () => {
    const c = course(entry(KIND.SPIKES, 3_000, 120, 0, 100));
    expect(play(c, {}, 200).at(-1)!.alive).toBe(false);
    const end = play(c, { 123: [JUMP_DOWN] }, 200).at(-1)!;
    expect(end.alive).toBe(true);
    expect(end.counters.spikes).toBe(1);
    expect(end.bonus).toBe(P.pointsSpikes);
  });

  it("Lofi falls into a crevasse when his centre is over it on the trail", () => {
    const frames = play(course(entry(KIND.CREVASSE, 3_000, 200, 0, 0)), {}, 200);
    const death = frames.findIndex((f) => !f.alive);
    expect(frames[death]!.x + P.lofiW / 2).toBeGreaterThanOrEqual(3_000);
    expect(frames[death - 1]!.x + P.lofiW / 2).toBeLessThan(3_000);
  });

  it("jumping a crevasse scores 20", () => {
    const end = play(course(entry(KIND.CREVASSE, 3_000, 200, 0, 0)), { 125: [JUMP_DOWN] }, 200).at(-1)!;
    expect(end.alive).toBe(true);
    expect(end.counters.crevasses).toBe(1);
    expect(end.bonus).toBe(P.pointsCrevasse);
  });
});

describe("near misses", () => {
  it("score 50 x combo up to 4, and an ordinary clear resets the combo", () => {
    const p: Params = { ...P, lofiDuckH: 190 };
    const c = course(
      owl("mid", 3_000, p),
      owl("mid", 4_000, p),
      owl("mid", 5_000, p),
      owl("mid", 6_000, p),
      owl("mid", 7_000, p),
      owl("high", 8_000, p),
      owl("mid", 9_000, p),
    );
    const frames = play(c, { 0: [DUCK_DOWN] }, 500, p);
    const end = frames.at(-1)!;
    expect(end.alive).toBe(true);
    expect(end.counters.owls).toBe(7);
    expect(end.counters.nearMisses).toBe(6);
    expect(end.counters.bestNearStreak).toBe(5);
    expect(end.nearStreak).toBe(1);
    expect(end.bonus).toBe(7 * 15 + 50 * (1 + 2 + 3 + 4 + 4) + 50 * 1);
    const gains = frames.map((f, i) => f.bonus - (frames[i - 1]?.bonus ?? 0)).filter((g) => g > 0);
    expect(gains).toEqual([65, 115, 165, 215, 215, 15, 65]);
  });

  it("count once per obstacle, at the tick its right edge passes Lofi", () => {
    const p: Params = { ...P, lofiDuckH: 190 };
    const frames = play(course(owl("mid", 3_000, p)), { 0: [DUCK_DOWN] }, 300, p);
    const scored = frames.findIndex((f) => f.bonus > 0);
    expect(frames[scored]!.x).toBeGreaterThanOrEqual(3_000 + p.owlW);
    expect(frames[scored - 1]!.x).toBeLessThan(3_000 + p.owlW);
  });
});

describe("snowflakes", () => {
  const withFlake = (flake: Flake) => course({ ...owl("high", 500), flake });

  it("are collected on touch: 5 points, golden 50", () => {
    const plain = play(withFlake({ x: 3_000, y: 150, golden: false }), {}, 200).at(-1)!;
    expect(plain.counters.snowflakes).toBe(1);
    expect(plain.counters.golden).toBe(0);
    expect(plain.bonus).toBe(P.pointsOwl + P.pointsFlake);
    const gold = play(withFlake({ x: 3_000, y: 150, golden: true }), {}, 200).at(-1)!;
    expect(gold.counters.golden).toBe(1);
    expect(gold.bonus).toBe(P.pointsOwl + P.pointsGolden);
  });

  it("are missed when out of reach and dropped once passed", () => {
    const end = play(withFlake({ x: 3_000, y: 300, golden: false }), { 0: [DUCK_DOWN] }, 200).at(-1)!;
    expect(end.counters.snowflakes).toBe(0);
    expect(end.flake).toBeNull();
  });
});

describe("points", () => {
  it("are metres plus the bonus", () => {
    const end = play(course(owl("high", 3_000)), {}, 300).at(-1)!;
    expect(pointsOf(end, P)).toBe(Math.floor(end.x / 100) + P.pointsOwl);
  });

  it("stop changing once Lofi is down", () => {
    const frames = play(course(owl("mid", 3_000)), {}, 300);
    const death = frames.findIndex((f) => !f.alive);
    expect(frames.at(-1)).toEqual(frames[death]);
  });
});
