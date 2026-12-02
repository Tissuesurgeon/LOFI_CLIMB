const MASK = (1n << 64n) - 1n;

/** Replaces a zero seed, which would keep xorshift at zero forever. */
export const ZERO_SEED_REPLACEMENT = 0x9e3779b97f4a7c15n;

/**
 * xorshift64 with shifts (13, 7, 17). Only xor and shifts, masked to 64 bits,
 * so `sim.move` computes the same sequence with u64 (where `<<` drops high bits).
 */
export class Rng {
  state: bigint;

  constructor(seed: bigint) {
    const s = BigInt.asUintN(64, seed);
    this.state = s === 0n ? ZERO_SEED_REPLACEMENT : s;
  }

  nextU64(): bigint {
    let x = this.state;
    x ^= (x << 13n) & MASK;
    x ^= x >> 7n;
    x ^= (x << 17n) & MASK;
    this.state = x;
    return x;
  }

  /**
   * An integer in [lo, hi), by modulo. The bias is below span / 2^64, which is
   * negligible for the spans used here, and Move uses the same formula.
   */
  nextRange(lo: number, hi: number): number {
    if (!(hi > lo)) throw new RangeError(`empty range [${lo}, ${hi})`);
    return lo + Number(this.nextU64() % BigInt(hi - lo));
  }

  clone(): Rng {
    const copy = new Rng(1n);
    copy.state = this.state;
    return copy;
  }
}
