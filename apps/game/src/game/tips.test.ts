import { describe, expect, it } from "vitest";
import { KIND } from "@lofi/sim";
import { startPractice } from "./practice.js";
import { dueTip, tipKeyFor } from "./tips.js";

function runNearFirst(kind: number) {
  const run = startPractice(0, 31337n);
  for (let i = 0; i < 400; i += 1) {
    const o = run.sim.course.entry(i).obstacle;
    if (o.kind !== kind) continue;
    run.sim.state.entry = i;
    return { run, o };
  }
  throw new Error("no obstacle of that kind in 400 entries");
}

describe("tips", () => {
  it("maps obstacle kinds to tips", () => {
    expect(tipKeyFor(KIND.SPIKES)).toBeNull();
    expect(tipKeyFor(KIND.BOULDER)).toBe("big");
    expect(tipKeyFor(KIND.OWL_MID)).toBe("owlMid");
    expect(tipKeyFor(KIND.OWL_HIGH)).toBe("owlHigh");
  });

  it("fires just before a new kind of obstacle, once", () => {
    const { run, o } = runNearFirst(KIND.BOULDER);
    run.sim.state.x = o.x - run.params.lofiW - 400;
    expect(dueTip(run, new Set())).toBe("big");
    expect(dueTip(run, new Set(["big"]))).toBeNull();
  });

  it("waits while the obstacle is far away or already passed", () => {
    const { run, o } = runNearFirst(KIND.OWL_MID);
    run.sim.state.x = o.x - 100_000;
    expect(dueTip(run, new Set())).toBeNull();
    run.sim.state.x = o.x + 10;
    expect(dueTip(run, new Set())).toBeNull();
  });

  it("keeps the big snowball tip for later while the ice star's power is on", () => {
    const { run, o } = runNearFirst(KIND.BOULDER);
    run.sim.state.x = o.x - run.params.lofiW - 400;
    run.sim.state.powerUntil = run.sim.state.tick + 100;
    expect(dueTip(run, new Set())).toBeNull();
  });
});
