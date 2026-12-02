export type ClimbOutcome = { kind: "rejected" } | { kind: "ok"; ledge: number; altitude: number; golden: boolean; avalanche: boolean };

/** Lofi moves only when a Climbed event arrived. A rejected approval stays put. */
export function ledgeAfter(current: number, outcome: ClimbOutcome): number {
  if (outcome.kind === "rejected") return current;
  return outcome.ledge;
}
