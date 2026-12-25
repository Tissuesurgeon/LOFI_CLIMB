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

describe("the golden ice star", () => {
  // At 22 units per tick the star at 2600 is touched on tick 112, and an obstacle at X from tick (X - 120) / 22.
  const star = (list: Entry[]): CourseSource => {
    const first = owl("high", 500);
    return course({ ...first, flake: { x: 2_600, y: 150, golden: true } }, ...list);
  };
  const ball = (x: number, size: number) => entry(size === 80 ? KIND.SPIKES : KIND.BOULDER, x, size, 0, size);

  it("lets Lofi run through both sizes of snowball for their usual points", () => {
    const end = play(star([ball(3_500, 80), ball(5_000, 145)]), {}, 300).at(-1)!;
    expect(end.alive).toBe(true);
    expect(end.counters).toMatchObject({ spikes: 1, boulders: 1, golden: 1, nearMisses: 0 });
    expect(end.bonus).toBe(P.pointsOwl + P.pointsGolden + P.pointsSpikes + P.pointsBoulder);
  });

  it("does not work on any owl, or on a snowball without the star", () => {
    expect(play(star([owl("low", 3_500)]), {}, 300).at(-1)!.alive).toBe(false);
    expect(play(star([owl("mid", 3_500)]), {}, 300).at(-1)!.alive).toBe(false);
    const jumps = Array.from({ length: 12 }, (_, i) => play(star([owl("high", 3_500)]), { [145 + i]: [JUMP_DOWN] }, 300).at(-1)!.alive);
    expect(jumps).toContain(false);
    expect(play(course(ball(3_500, 80)), {}, 300).at(-1)!.alive).toBe(false);
  });

  it("lasts exactly powerTicks ticks after the pickup", () => {
    const frames = play(star([]), {}, 300);
    const pickup = frames.findIndex((s) => s.counters.golden === 1);
    expect(frames[pickup]!.powerUntil).toBe(pickup + 1 + P.powerTicks);
    // The ball is first touched on tick `hit`; the power covers ticks pickup + 1 to pickup + powerTicks.
    const hit = play(course(owl("high", 500), ball(4_000, 80)), {}, 300).findIndex((s) => !s.alive);
    const alive = (powerTicks: number) => play(star([ball(4_000, 80)]), {}, 300, { ...P, powerTicks }).at(-1)!.alive;
    expect(alive(hit - pickup)).toBe(true);
    expect(alive(hit - pickup - 1)).toBe(false);
  });

  it("keeps a smashed snowball harmless when the power runs out halfway through it", () => {
    const pickup = play(star([]), {}, 300).findIndex((s) => s.counters.golden === 1);
    const hit = play(course(owl("high", 500), ball(4_000, 80)), {}, 300).findIndex((s) => !s.alive);
    const p = { ...P, powerTicks: hit - pickup };
    const frames = play(star([ball(4_000, 80), ball(5_000, 80)]), {}, 400, p);
    expect(frames[hit + 1]).toMatchObject({ alive: true, smashed: true });
    // The next one is whole again, and ends the run.
    expect(frames.at(-1)).toMatchObject({ alive: false, smashed: false });
    expect(frames.at(-1)!.counters.spikes).toBe(1);
  });

  it("starts the time again on a second star instead of adding to it", () => {
    const second = { ...owl("high", 3_500), flake: { x: 5_000, y: 150, golden: true } };
    const frames = play(star([second]), {}, 300);
    const again = frames.findIndex((s) => s.counters.golden === 2);
    expect(frames[again]!.powerUntil).toBe(again + 1 + P.powerTicks);
  });

  it("neither adds to nor breaks a near-miss streak", () => {
    const s = createState();
    Object.assign(s, { powerUntil: 1_000, nearStreak: 2, x: 2_800 });
    const c = course(ball(3_000, 80));
    for (let t = 0; t < 40; t += 1) step(s, c, P);
    expect(s).toMatchObject({ alive: true, nearStreak: 2, smashed: false });
    expect(s.counters).toMatchObject({ spikes: 1, nearMisses: 0 });
  });
});
