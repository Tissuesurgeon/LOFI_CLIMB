import { describe, expect, it } from "vitest";
import { ACTION, cloneState, createState, type State } from "@lofi/sim";
import { practiceParams, startPractice, tickPractice } from "./practice.js";
import { diffEvents, popText, probeOf, type RunEvent } from "./runEvents.js";

const p = practiceParams(1);

function after(prev: State, change: (s: State) => void): RunEvent[] {
  const next = cloneState(prev);
  change(next);
  return diffEvents(probeOf(prev), next, p);
}

function base(): State {
  const s = createState();
  s.x = p.startX;
  return s;
}

describe("runEvents", () => {
  it("finds a jump and a landing", () => {
    expect(after(base(), (s) => (s.airborne = true))).toEqual([{ type: "jump" }]);
    const air = base();
    air.airborne = true;
    expect(after(air, (s) => (s.airborne = false))).toEqual([{ type: "land" }]);
  });

  it("does not call a fatal touchdown a landing", () => {
    const air = base();
    air.airborne = true;
    const types = after(air, (s) => {
      s.airborne = false;
      s.alive = false;
    }).map((e) => e.type);
    expect(types).toEqual(["crash"]);
  });

  it("scores clears by kind", () => {
    expect(after(base(), (s) => (s.counters.spikes += 1))).toEqual([{ type: "clear", kind: "small", points: p.pointsSpikes }]);
    expect(after(base(), (s) => (s.counters.boulders += 1))).toEqual([{ type: "clear", kind: "big", points: p.pointsBoulder }]);
    expect(after(base(), (s) => (s.counters.owls += 1))).toEqual([{ type: "clear", kind: "owl", points: p.pointsOwl }]);
  });

  it("caps the near-miss combo", () => {
    const events = after(base(), (s) => {
      s.counters.nearMisses += 1;
      s.nearStreak = 9;
    });
    expect(events).toEqual([{ type: "nearMiss", combo: p.comboMax, points: p.pointsNearMiss * p.comboMax }]);
  });

  it("reports a smash once, marks its clear, and says when the power ends", () => {
    const powered = base();
    powered.powerUntil = 900;
    expect(after(powered, (s) => (s.smashed = true))).toEqual([{ type: "smash" }]);
    const inside = cloneState(powered);
    inside.smashed = true;
    expect(after(inside, () => undefined)).toEqual([]);
    const clear = after(inside, (s) => {
      s.smashed = false;
      s.counters.boulders += 1;
    });
    expect(clear).toEqual([{ type: "clear", kind: "big", points: p.pointsBoulder, smashed: true }]);
    expect(popText(clear[0]!)).toBe(`+${p.pointsBoulder} smash!`);
    expect(after(powered, (s) => (s.tick = 899))).toEqual([]);
    expect(after(powered, (s) => (s.tick = 900))).toEqual([{ type: "powerEnd" }]);
    // A crash ends the run, not the power.
    expect(after(powered, (s) => Object.assign(s, { tick: 900, alive: false }))).toEqual([{ type: "crash" }]);
  });

  it("tells golden flakes apart", () => {
    expect(after(base(), (s) => (s.counters.snowflakes += 1))).toEqual([{ type: "flake", golden: false, points: p.pointsFlake }]);
    const golden = after(base(), (s) => {
      s.counters.snowflakes += 1;
      s.counters.golden += 1;
    });
    expect(golden).toEqual([{ type: "flake", golden: true, points: p.pointsGolden }]);
  });

  it("marks each 100 m once", () => {
    const s = base();
    s.x = 100 * p.unitsPerM - 1;
    expect(after(s, (n) => (n.x += 2)).filter((e) => e.type === "milestone")).toEqual([{ type: "milestone", m: 100 }]);
    s.x = 100 * p.unitsPerM + 1;
    expect(after(s, (n) => (n.x += 2)).filter((e) => e.type === "milestone")).toEqual([]);
  });

  it("emits a crash once", () => {
    expect(after(base(), (s) => (s.alive = false))).toEqual([{ type: "crash" }]);
    const dead = base();
    dead.alive = false;
    expect(after(dead, () => undefined)).toEqual([]);
  });

  it("emits a jump from a real tick", () => {
    const run = startPractice(0, 1n);
    const before = probeOf(run.sim.state);
    tickPractice(run, [ACTION.JUMP_DOWN]);
    expect(diffEvents(before, run.sim.state, run.params).map((e) => e.type)).toContain("jump");
  });

  it("writes short pop text", () => {
    expect(popText({ type: "nearMiss", combo: 3, points: 150 })).toBe("+150 near miss x3");
    expect(popText({ type: "flake", golden: true, points: 50 })).toBe("+50 ice star!");
    expect(popText({ type: "jump" })).toBeNull();
  });
});
