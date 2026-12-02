/**
 * Integer division of non-negative integers, rounding down like Move's u64 `/`.
 * This is the only division in the sim; a test scans the sources for others.
 */
export function idiv(a: number, b: number): number {
  return Math.floor(a / b);
}
