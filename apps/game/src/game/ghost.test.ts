import { describe, expect, it } from "vitest";
import { ACTION, type Action } from "@lofi/sim";
import { GhostRunner } from "./ghost.js";
import { finishPractice, startPractice, tickPractice } from "./practice.js";

function playRun(seed: bigint) {
  const run = startPractice(0, seed);
  // A simple rhythm: jump every 40 ticks, sometimes duck.
  while (run.sim.state.alive && run.sim.state.tick < 3000) {
    const t = run.sim.state.tick;
    const actions: Action[] = [];
    if (t % 40 === 0) actions.push(ACTION.JUMP_DOWN);
    if (t % 40 === 10) actions.push(ACTION.JUMP_UP);
    if (t % 120 === 25) actions.push(ACTION.DUCK_DOWN);
    if (t % 120 === 35) actions.push(ACTION.DUCK_UP);
    tickPractice(run, actions);
  }
  return { run, finished: finishPractice(run) };
}

describe("GhostRunner", () => {
  it("replays a recorded run to the same result", () => {
    const { run, finished } = playRun(424242n);
    const ghost = GhostRunner.from(finished.ghost);
    expect(ghost).not.toBeNull();
    ghost!.advanceTo(run.sim.state.tick);
    expect(ghost!.sim.state.x).toBe(run.sim.state.x);
    expect(ghost!.sim.state.alive).toBe(run.sim.state.alive);
    expect(ghost!.sim.state.counters).toEqual(run.sim.state.counters);
  });

  it("follows the player tick by tick", () => {
    const { run, finished } = playRun(99n);
    const ghost = GhostRunner.from(finished.ghost)!;
    ghost.advanceTo(50);
    expect(ghost.sim.state.tick).toBe(Math.min(50, run.sim.state.tick));
  });

  it("rejects bad ghosts", () => {
    expect(GhostRunner.from(null)).toBeNull();
    expect(GhostRunner.from({ seed: "abc", modifier: 0, logHex: "", points: 0, name: "x" })).toBeNull();
    expect(GhostRunner.from({ seed: "1", modifier: 99, logHex: "", points: 0, name: "x" })).toBeNull();
    const { finished } = playRun(7n);
    expect(GhostRunner.from({ ...finished.ghost, logHex: "zz" })).toBeNull();
    // Recorded before the golden ice star: it would replay differently.
    expect(GhostRunner.from({ ...finished.ghost, rules: undefined })).toBeNull();
  });
});
