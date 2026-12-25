/**
 * Replays a saved practice run next to the live one. The ghost is its own
 * sim, fed the recorded inputs, stepped to the same tick as the player.
 */
import { createSim, decodeLog, fromHex, MODIFIERS, stepSim, weekFromSeed, type Action, type InputEvent, type Sim } from "@lofi/sim";
import { practiceParams, RULES, type PracticeGhost } from "./practice.js";

export class GhostRunner {
  readonly seed: bigint;
  readonly points: number;
  readonly sim: Sim;
  private readonly events: InputEvent[];
  private next = 0;
  private readonly actions: Action[] = [];

  private constructor(seed: bigint, modifier: number, events: InputEvent[], points: number) {
    this.seed = seed;
    this.points = points;
    this.events = events;
    this.sim = createSim(seed, practiceParams(modifier));
  }

  /** Null when the saved ghost is malformed or from another version. */
  static from(ghost: PracticeGhost | null): GhostRunner | null {
    if (!ghost || typeof ghost.seed !== "string" || !/^[0-9]{1,20}$/.test(ghost.seed)) return null;
    if (ghost.rules !== RULES) return null;
    if (typeof ghost.logHex !== "string" || !MODIFIERS[ghost.modifier]) return null;
    const seed = BigInt(ghost.seed);
    if (seed === 0n || weekFromSeed(seed).modifier !== ghost.modifier) return null;
    try {
      const events = decodeLog(fromHex(ghost.logHex));
      return new GhostRunner(seed, ghost.modifier, events, Number(ghost.points) || 0);
    } catch {
      return null;
    }
  }

  /** Step until the ghost has played `tick` ticks, or has crashed. */
  advanceTo(tick: number): void {
    const s = this.sim.state;
    while (s.alive && s.tick < tick) {
      this.actions.length = 0;
      while (this.next < this.events.length && this.events[this.next]!.tick <= s.tick) {
        this.actions.push(this.events[this.next]!.action);
        this.next += 1;
      }
      stepSim(this.sim, this.actions);
    }
  }
}
