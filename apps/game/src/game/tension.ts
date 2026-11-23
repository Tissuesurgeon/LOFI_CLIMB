import type { HapticKind } from "../platform/types.js";

export function tensionLevel(ledge: number): 0 | 1 | 2 {
  if (ledge >= 11) return 2;
  if (ledge >= 8) return 1;
  return 0;
}

export function hapticFor(event: { ledge: number; golden: boolean; avalanche: boolean; nearMiss: boolean }): HapticKind[] {
  if (event.avalanche) return ["avalanche"];
  if (event.nearMiss) return ["nearMiss"];
  if (event.golden) return ["golden"];
  if (event.ledge >= 11) return ["ledgeHeavy", "crack"];
  if (event.ledge >= 8) return ["ledgeMedium"];
  return ["ledgeLight"];
}
