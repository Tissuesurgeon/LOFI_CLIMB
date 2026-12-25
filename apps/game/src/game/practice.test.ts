import { describe, expect, it } from "vitest";
import { ACTION, clearWidth, jumpArc, speedAt, DEFAULT_PARAMS, Course, KIND, type Action } from "@lofi/sim";
import {
  practiceWeek,
  weekPracticeSeed,
  calendarWeek,
  formatAltitude,
  formatPoints,
  formatScore,
  liveRank,
  parseRuns,
  practiceParams,
  rememberRun,
  seedStoredRuns,
  snapshotOf,
  startPractice,
  tickPractice,
  weekBoard,
} from "./practice.js";
import { InputQueue } from "./inputQueue.js";

describe("practice", () => {
  it("formats points with a leading zero and a comma", () => {
    expect(formatPoints(4820)).toBe("04,820");
    expect(formatPoints(0)).toBe("00,000");
  });

  it("starts a run that can jump and duck", () => {
    const run = startPractice(0, 1n);
    expect(run.sim.state.alive).toBe(true);
    tickPractice(run, [ACTION.JUMP_DOWN]);
    tickPractice(run, []);
    expect(run.sim.state.airborne || run.sim.state.y > 0).toBe(true);
    for (let i = 0; i < 40; i += 1) tickPractice(run, i === 20 ? [ACTION.JUMP_UP] : []);
    tickPractice(run, [ACTION.DUCK_DOWN]);
    tickPractice(run, []);
    const snap = snapshotOf(run);
    expect(snap.points).toBeGreaterThanOrEqual(0);
    expect(snap.modifierName.length).toBeGreaterThan(0);
  });

  it("starts at a run and speeds up with distance", () => {
    const params = practiceParams(0);
    expect(params.v0).toBe(12);
    expect(speedAt(0, params)).toBe(12);
    // 100 m is still climbing; the cap is the far end of a long run.
    expect(speedAt(100 * params.unitsPerM, params)).toBe(17);
    expect(speedAt(260 * params.unitsPerM, params)).toBe(params.vMax);
    const fast = practiceParams(4);
    expect(fast.v0).toBeGreaterThan(params.v0);
    expect(fast.v0).toBeLessThan(fast.vMax);
    expect(speedAt(100 * fast.unitsPerM, fast)).toBeGreaterThan(fast.v0);
    expect(speedAt(100 * fast.unitsPerM, fast)).toBeGreaterThan(speedAt(100 * params.unitsPerM, params));
    const arc = jumpArc(params);
    expect(clearWidth(arc, params.spikeHMax, params.v0, params)).toBeGreaterThanOrEqual(params.spikeWMin);
    const vWhenBouldersStart = speedAt(params.boulderFromM * params.unitsPerM, params);
    expect(clearWidth(arc, params.boulderSMin, vWhenBouldersStart, params)).toBeGreaterThanOrEqual(params.boulderSMin);
  });

  it("records a hold jump higher than a tap", () => {
    const tap = jumpArc({ ...DEFAULT_PARAMS, holdMax: 0 });
    const hold = jumpArc(DEFAULT_PARAMS);
    expect(Math.max(...hold)).toBeGreaterThan(Math.max(...tap));
    expect(Math.max(...hold)).toBe(325);
  });

  it("formats altitude in metres without leading zeros", () => {
    expect(formatAltitude(4820)).toBe("4,820 m");
    expect(formatAltitude(11)).toBe("11 m");
  });

  it("uses only rolling snowballs and owls, with 10/15/20 clear points", () => {
    const params = practiceParams(0);
    expect(params.weightCrevasse).toBe(0);
    expect(params.crevasseFromM).toBeGreaterThan(10_000);
    expect(params.pointsSpikes).toBe(10);
    expect(params.pointsOwl).toBe(15);
    expect(params.pointsBoulder).toBe(20);
    expect(params.speedStep).toBe(20 * params.unitsPerM);
    expect(params.owlFromM).toBeGreaterThan(params.boulderFromM);
    expect(params.gapTicks).toBeGreaterThanOrEqual(60);
    const kinds = new Set<number>();
    const course = new Course(6n, params);
    for (let i = 0; i < 50; i += 1) kinds.add(course.entry(i).obstacle.kind);
    expect(kinds.has(KIND.CREVASSE)).toBe(false);
    for (const kind of kinds) {
      expect(
        kind === KIND.SPIKES ||
          kind === KIND.BOULDER ||
          kind === KIND.OWL_LOW ||
          kind === KIND.OWL_MID ||
          kind === KIND.OWL_HIGH,
      ).toBe(true);
    }
    expect(kinds.has(KIND.SPIKES) || kinds.has(KIND.BOULDER)).toBe(true);
    expect(kinds.has(KIND.OWL_LOW) || kinds.has(KIND.OWL_MID) || kinds.has(KIND.OWL_HIGH)).toBe(true);
  });

  it("opens with snowballs you can jump, and a careful run clears the first stretch", () => {
    for (const seed of [1n, 2n, 7n, 42n]) {
      const run = startPractice(0, seed);
      const first = run.sim.course.entry(0).obstacle.kind;
      expect(first === KIND.SPIKES || first === KIND.BOULDER).toBe(true);
      let releaseAt = -1;
      let ducking = false;
      for (let n = 0; n < 3_600 && run.sim.state.alive; n += 1) {
        const s = run.sim.state;
        const p = run.params;
        const o = run.sim.course.entry(s.entry).obstacle;
        const v = Math.max(1, speedAt(s.x, p));
        const until = Math.ceil((o.x - (s.x + p.lofiW)) / v);
        const actions: Action[] = [];
        const owl = o.kind === KIND.OWL_LOW || o.kind === KIND.OWL_MID || o.kind === KIND.OWL_HIGH;
        const mustDuck = owl && o.yBottom >= p.lofiDuckH && o.yBottom < p.lofiH;
        const mustJump = !mustDuck && o.kind !== KIND.OWL_HIGH && o.kind !== KIND.OWL_MID && o.yTop > 0;
        const stillUnder = s.x < o.x + o.w + 40;
        if (mustDuck && until <= 20 && stillUnder) {
          if (!ducking) {
            actions.push(ACTION.DUCK_DOWN);
            ducking = true;
          }
        } else if (ducking) {
          actions.push(ACTION.DUCK_UP);
          ducking = false;
        }
        if (mustJump && !s.airborne && until <= 9 && until >= 2) {
          actions.push(ACTION.JUMP_DOWN);
          releaseAt = s.tick + 14;
        }
        if (s.tick === releaseAt) actions.push(ACTION.JUMP_UP);
        tickPractice(run, actions);
      }
      expect(run.sim.state.x, `seed ${seed}`).toBeGreaterThan(20_000);
    }
  });

  it("keeps snowballs jump-clearable at the practice start speed", () => {
    const params = practiceParams(0);
    const arc = jumpArc(params);
    expect(clearWidth(arc, params.spikeHMax, params.v0, params)).toBeGreaterThanOrEqual(params.spikeWMin);
    const vBoulder = speedAt(params.boulderFromM * params.unitsPerM, params);
    expect(clearWidth(arc, params.boulderSMin, vBoulder, params)).toBeGreaterThanOrEqual(params.boulderSMin);
  });
});

describe("input queue", () => {
  it("emits press and release once", () => {
    const q = new InputQueue();
    q.pressJump();
    q.pressJump();
    expect(q.drain()).toEqual([ACTION.JUMP_DOWN]);
    expect(q.drain()).toEqual([]);
    q.releaseJump();
    expect(q.drain()).toEqual([ACTION.JUMP_UP]);
  });

  it("keeps a jump that was pressed in the air until landing", () => {
    const q = new InputQueue();
    q.pressJump();
    expect(q.drain(true)).toEqual([]);
    expect(q.drain(true)).toEqual([]);
    expect(q.drain(false)).toEqual([ACTION.JUMP_DOWN]);
  });

  it("keeps a tap pressed in the air and replays it as a short hop on landing", () => {
    const q = new InputQueue();
    q.pressJump();
    expect(q.drain(true)).toEqual([]);
    q.releaseJump();
    expect(q.drain(true)).toEqual([ACTION.JUMP_UP]);
    expect(q.drain(true)).toEqual([]);
    expect(q.drain(false)).toEqual([ACTION.JUMP_DOWN, ACTION.JUMP_UP]);
    expect(q.drain(false)).toEqual([]);
  });

  it("keeps only real practice runs and ignores a mock board", () => {
    expect(parseRuns(null)).toEqual([]);
    expect(parseRuns("{")).toEqual([]);
    expect(parseRuns(JSON.stringify([{ name: "Ada", points: 4200 }]))).toEqual([]);
    const runs = rememberRun([], { points: 120, week: 70, name: "Night Shift" });
    const again = rememberRun(runs, { points: 80, week: 70, name: "Night Shift" });
    expect(weekBoard(again, 70)).toEqual([
      { place: 1, name: "Night Shift", points: 120, kind: "practice" },
      { place: 2, name: "Night Shift", points: 80, kind: "practice" },
    ]);
    expect(weekBoard(again, 71)).toEqual([]);
    expect(liveRank(again, 70, 80)).toBe(2);
    expect(liveRank(again, 70, 120)).toBe(1);
    expect(liveRank([], 70, 0)).toBe(1);
    expect(seedStoredRuns(317, { seed: "1", modifier: 5, logHex: "", points: 80, name: "You" }, 70)).toEqual([
      { points: 317, week: 70, name: "Practice" },
      { points: 80, week: 70, name: "Night Shift" },
    ]);
    expect(seedStoredRuns(0, null, 70)).toEqual([]);
  });

  it("loads runs saved with and without the newer details", () => {
    const old = { points: 90, week: 70, name: "Daily #3" };
    const full = { points: 120, week: 70, name: "Night Shift", distanceM: 40, kind: "practice", at: 1000 };
    const runs = parseRuns(JSON.stringify([old, full, { ...full, distanceM: "far", kind: "x", at: -1 }]));
    expect(runs).toEqual([old, full, { points: 120, week: 70, name: "Night Shift" }]);
    expect(weekBoard(runs, 70).at(-1)).toEqual({ place: 3, name: "Daily #3", points: 90, kind: "daily" });
  });

  it("marks the run that just finished, not the top one", () => {
    const runs = [500, 300, 100].map((points, i) => ({ points, week: 70, name: "Night Shift", at: i + 1 }));
    expect(weekBoard(runs, 70, 2).map((row) => Boolean(row.latest))).toEqual([false, true, false]);
    expect(weekBoard(runs, 70).some((row) => row.latest)).toBe(false);
  });

  it("keeps the best ten runs of each of the last four weeks", () => {
    let runs: ReturnType<typeof parseRuns> = [];
    for (let week = 70; week < 75; week += 1) {
      // earlier weeks score far higher
      for (let i = 0; i < 12; i += 1) runs = rememberRun(runs, { points: (80 - week) * 1000 + i, week, name: "Night Shift" });
    }
    expect(runs).toHaveLength(40);
    expect(weekBoard(runs, 70)).toEqual([]);
    expect(weekBoard(runs, 74)).toHaveLength(10);
    expect(weekBoard(runs, 74)[0]!.points).toBe(6011);
  });

  it("writes scores without leading zeros", () => {
    expect([0, 85, 4820, 1234567].map(formatScore)).toEqual(["0", "85", "4,820", "1,234,567"]);
  });

  it("forgets a buffered jump after the buffer window", () => {
    const q = new InputQueue();
    q.pressJump();
    q.releaseJump();
    q.drain(true);
    for (let i = 0; i < 12; i += 1) q.drain(true);
    expect(q.drain(false)).toEqual([]);
  });
});

describe("calendarWeek", () => {
  it("matches ISO week numbers", async () => {
    const { weekOf } = await import("@lofi/sim");
    expect(calendarWeek(weekOf(Date.UTC(2026, 11, 11)))).toBe(50);
    expect(calendarWeek(weekOf(Date.UTC(2026, 0, 1)))).toBe(1);
    expect(calendarWeek(weekOf(Date.UTC(2027, 0, 1)))).toBe(53);
    expect(calendarWeek(weekOf(Date.UTC(2025, 11, 29)))).toBe(1);
  });
});

describe("weekly practice course", () => {
  it("keeps one modifier and objective for the whole week", async () => {
    const { weekFromSeed } = await import("@lofi/sim");
    for (const week of [0, 2_918, 2_919, 2_923]) {
      const want = practiceWeek(week);
      for (let i = 0; i < 5; i += 1) expect(weekFromSeed(weekPracticeSeed(week))).toEqual(want);
    }
  });

  it("cycles through every modifier over six weeks", () => {
    const mods = new Set([0, 1, 2, 3, 4, 5].map((w) => practiceWeek(100 + w).modifier));
    expect(mods.size).toBe(6);
  });

  it("starts practice on this week's modifier", async () => {
    const { weekOf } = await import("@lofi/sim");
    expect(startPractice(0).modifier).toBe(practiceWeek(weekOf(Date.now())).modifier);
  });
});
