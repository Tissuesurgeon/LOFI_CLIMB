import { RISK_BPS, type ClimbedEvent } from "@lofi/sdk";

/** Local rolls for UI work. The chain is the only result that counts in a real climb. */
export function mockClimb(ledge: number, roll: number, goldRoll: number): ClimbedEvent {
  const risk = RISK_BPS[ledge] ?? 10000;
  const avalanche = roll < risk;
  const golden = !avalanche && goldRoll === 0;
  const next = avalanche ? ledge : Math.min(15, ledge + 1);
  return {
    run: "mock",
    ledge: next,
    altitude: next * 10,
    avalanche,
    saved: false,
    golden,
  };
}
