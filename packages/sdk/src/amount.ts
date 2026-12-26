const MIST_PER_SUI = 1_000_000_000n;

/** "1.5" for 1,500,000,000 MIST. Rounds down to `places` decimals and drops trailing zeros. */
export function formatTestnetSui(mist: bigint, places = 3): string {
  const abs = mist < 0n ? -mist : mist;
  const whole = (abs / MIST_PER_SUI).toString().replace(/\B(?=(\d{3})+$)/g, ",");
  const frac = (abs % MIST_PER_SUI).toString().padStart(9, "0").slice(0, places).replace(/0+$/, "");
  return `${mist < 0n ? "-" : ""}${whole}${frac ? `.${frac}` : ""}`;
}
