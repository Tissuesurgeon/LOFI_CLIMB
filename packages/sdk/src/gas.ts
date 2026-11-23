/** Budgeted cost of one climb, from the testnet dry run in contracts/GAS.md. */
export const GAS_PER_STEP_MIST = 2_988_163n;
const START_WITH_FIRST_CLIMB_MIST = 4_622_260n;
const CASH_OUT_MIST = 2_000_000n;

export function estimateRunCost(ledges: number): { mist: bigint; testnetSui: string } {
  if (!Number.isInteger(ledges) || ledges < 0 || ledges > 15) {
    throw new Error("ledges must be a whole number from 0 to 15");
  }
  const extraClimbs = ledges > 0 ? ledges - 1 : 0;
  const mist = START_WITH_FIRST_CLIMB_MIST + BigInt(extraClimbs) * GAS_PER_STEP_MIST + CASH_OUT_MIST;
  return { mist, testnetSui: formatTestnetSui(mist) };
}

export function formatTestnetSui(mist: bigint): string {
  const negative = mist < 0n;
  const abs = negative ? -mist : mist;
  const whole = abs / 1_000_000_000n;
  const frac = (abs % 1_000_000_000n).toString().padStart(9, "0").slice(0, 3);
  return `${negative ? "-" : ""}${whole.toString()}.${frac}`;
}
