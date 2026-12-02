import { describe, expect, it } from "vitest";
import { Rng, ZERO_SEED_REPLACEMENT } from "./rng.js";

const U64_MAX = (1n << 64n) - 1n;

describe("Rng", () => {
  it("matches xorshift64 (13, 7, 17) by hand for seed 1", () => {
    expect(new Rng(1n).nextU64()).toBe(1_082_269_761n);
  });

  it("maps seed 0 to the documented replacement", () => {
    expect(new Rng(0n).state).toBe(ZERO_SEED_REPLACEMENT);
    expect(new Rng(0n).nextU64()).toBe(new Rng(ZERO_SEED_REPLACEMENT).nextU64());
  });

  it("is deterministic and stays inside 64 bits", () => {
    const a = new Rng(0xdead_beef_cafe_f00dn);
    const b = new Rng(0xdead_beef_cafe_f00dn);
    for (let i = 0; i < 10_000; i += 1) {
      const value = a.nextU64();
      expect(value).toBe(b.nextU64());
      expect(value > 0n && value <= U64_MAX).toBe(true);
    }
  });

  it("treats seeds modulo 2^64", () => {
    expect(new Rng((1n << 64n) + 5n).nextU64()).toBe(new Rng(5n).nextU64());
  });

  it("draws ranges half-open with the modulo formula", () => {
    const rng = new Rng(42n);
    const copy = rng.clone();
    for (let i = 0; i < 2_000; i += 1) {
      const value = rng.nextRange(10, 17);
      expect(value).toBeGreaterThanOrEqual(10);
      expect(value).toBeLessThan(17);
      expect(value).toBe(10 + Number(copy.nextU64() % 7n));
    }
  });

  it("rejects empty ranges", () => {
    expect(() => new Rng(1n).nextRange(5, 5)).toThrow(RangeError);
  });

  it("clones continue the same sequence", () => {
    const rng = new Rng(7n);
    rng.nextU64();
    const copy = rng.clone();
    expect(copy.nextU64()).toBe(rng.nextU64());
  });
});
