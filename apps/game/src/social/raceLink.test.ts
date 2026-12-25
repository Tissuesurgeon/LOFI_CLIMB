import { describe, expect, it } from "vitest";
import { ACTION } from "@lofi/sim";
import { finishPractice, startPractice, tickPractice } from "../game/practice.js";
import { decodeRace, encodeRace, MAX_RACE_CHARS, raceCodeFromHash, raceUrl } from "./raceLink.js";

/** A run that jumps every 40 ticks until it crashes. */
function playedGhost() {
  const run = startPractice(0, 123_456_789n);
  while (run.sim.state.alive && run.sim.state.tick < 6000) {
    const t = run.sim.state.tick;
    tickPractice(run, t % 40 === 0 ? [ACTION.JUMP_DOWN] : t % 40 === 12 ? [ACTION.JUMP_UP] : []);
  }
  return finishPractice(run);
}

describe("race links", () => {
  it("round-trips a run and replays it to the same score", () => {
    const { ghost, result } = playedGhost();
    const code = encodeRace(ghost);
    expect(code).toMatch(/^[A-Za-z0-9_-]+$/);
    const rival = decodeRace(code);
    expect(rival).not.toBeNull();
    expect(rival!.points).toBe(result.points);
    expect(rival!.distanceM).toBe(result.distanceM);
    expect(rival!.ghost.seed).toBe(ghost.seed);
    expect(rival!.ghost.logHex).toBe(ghost.logHex);
    expect(rival!.ghost.modifier).toBe(ghost.modifier);
  });

  it("takes the score from the replay, never from the link", () => {
    const { ghost, result } = playedGhost();
    const rival = decodeRace(encodeRace({ ...ghost, points: 999_999 } as typeof ghost));
    expect(rival!.points).toBe(result.points);
  });

  it("rejects malformed codes", () => {
    expect(decodeRace("")).toBeNull();
    expect(decodeRace("not base64!")).toBeNull();
    expect(decodeRace("AQ")).toBeNull();
    expect(decodeRace("A".repeat(MAX_RACE_CHARS + 1))).toBeNull();
    const code = encodeRace(playedGhost().ghost);
    expect(code.startsWith("BA")).toBe(true);
    // Links from before the jump rules changed, before the golden ice star, and before the lower jump.
    expect(decodeRace("AQ" + code.slice(2))).toBeNull();
    expect(decodeRace("Ag" + code.slice(2))).toBeNull();
    expect(decodeRace("Aw" + code.slice(2))).toBeNull();
    expect(decodeRace(encodeRace({ seed: "0", logHex: "" }))).toBeNull();
  });

  it("puts the code in the hash, after an optional daily query", () => {
    const ghost = playedGhost().ghost;
    const url = raceUrl("https://lofi.example", ghost, { daily: true });
    expect(url.startsWith("https://lofi.example/?daily#race=")).toBe(true);
    const hash = url.slice(url.indexOf("#"));
    expect(raceCodeFromHash(hash)).toBe(encodeRace(ghost));
    expect(raceUrl("https://lofi.example", ghost)).toMatch(/^https:\/\/lofi\.example\/#race=/);
    expect(raceCodeFromHash("")).toBeNull();
  });
});
