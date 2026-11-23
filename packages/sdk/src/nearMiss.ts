/** True when the run ended exactly one ledge under a recorded best. */
export function isNearMiss(ledge: number, bestLedge: number): boolean {
  return bestLedge > 0 && ledge + 1 === bestLedge;
}

export const nearMissCopy = {
  title: "So close",
  body: "That run ended one ledge under your best.",
} as const;
