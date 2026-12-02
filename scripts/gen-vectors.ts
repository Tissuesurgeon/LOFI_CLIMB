/**
 * Writes packages/sim/vectors/golden.json: 40 seeds x 6 weekly modifiers, each
 * played by the bot to a different length (short deaths up to 6,000 points).
 * A sim or parameter change makes the golden vitest fail until this is re-run,
 * then `pnpm exec tsx scripts/vectors-to-move.ts` regenerates the Move tests.
 *
 *   pnpm exec tsx scripts/gen-vectors.ts
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  applyModifier,
  countersToVector,
  DEFAULT_PARAMS,
  encodeLog,
  MODIFIERS,
  paramsToVector,
  simulate,
  toHex,
} from "../packages/sim/src/index.js";
import { playRun, type BotGoal } from "./lib/bot.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const out = resolve(root, "packages/sim/vectors/golden.json");

const SEED_COUNT = 40;
/** 0 means a short death after a few obstacles. */
const TARGETS = [0, 500, 1_500, 3_000, 6_000];
const GOLDEN = 0x9e3779b97f4a7c15n;

export function vectorSeed(i: number): bigint {
  return BigInt.asUintN(64, (BigInt(i) + 1n) * GOLDEN);
}

const vectors = [];
const started = Date.now();
for (let i = 0; i < SEED_COUNT; i += 1) {
  const seed = vectorSeed(i);
  for (const modifier of MODIFIERS) {
    const target = TARGETS[(i + modifier.id) % TARGETS.length]!;
    const nearMisses = i % 3 === 2 ? "seek" : "avoid";
    const goal: BotGoal =
      target === 0 ? { points: Number.MAX_SAFE_INTEGER, obstacles: i % 4, nearMisses } : { points: target, nearMisses };
    const params = applyModifier(DEFAULT_PARAMS, modifier.id);
    const log = encodeLog(playRun(seed, params, goal));
    const result = simulate(seed, modifier.id, log);
    vectors.push({
      seed: seed.toString(),
      modifier: modifier.id,
      target,
      style: nearMisses,
      logHex: toHex(log),
      ticks: result.ticks,
      points: result.points,
      distanceM: result.distanceM,
      alive: result.alive,
      counters: countersToVector(result.counters),
    });
  }
  process.stdout.write(`seed ${i + 1}/${SEED_COUNT}\r`);
}

mkdirSync(dirname(out), { recursive: true });
writeFileSync(
  out,
  `${JSON.stringify(
    {
      generatedBy: "scripts/gen-vectors.ts",
      counters: ["spikes", "boulders", "owls", "crevasses", "nearMisses", "bestNearStreak", "snowflakes", "golden"],
      defaultParams: paramsToVector(DEFAULT_PARAMS),
      vectors,
    },
    null,
    1,
  )}\n`,
);

const byTarget = TARGETS.map((t) => {
  const group = vectors.filter((v) => v.target === t);
  const points = group.map((v) => v.points);
  return `${t || "short"}: ${group.length} runs, ${Math.min(...points)}-${Math.max(...points)} points, max ${Math.max(...group.map((v) => v.ticks))} ticks`;
});
console.log(`\nwrote ${vectors.length} vectors to ${out} in ${((Date.now() - started) / 1000).toFixed(1)} s`);
for (const line of byTarget) console.log(`  ${line}`);
