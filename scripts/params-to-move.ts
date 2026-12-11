/**
 * Regenerates the parameter block in contracts/sources/sim.move from
 * packages/sim/src/params.ts: the Params struct, its constructor, the default
 * table, the modifier overrides and the objectives. `--check` exits 1 if the
 * block is stale (CI runs it).
 *
 *   pnpm exec tsx scripts/params-to-move.ts [--check]
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  DEFAULT_PARAMS,
  MODIFIERS,
  modifierPairs,
  OBJECTIVES,
  PARAM_KEYS,
  paramsToVector,
  STATS,
} from "../packages/sim/src/index.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const file = resolve(root, "contracts/sources/sim.move");
const BEGIN = "// BEGIN GENERATED PARAMS";
const END = "// END GENERATED PARAMS";

const snake = (key: string) => key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

function rows(values: number[], indent: string, perRow = 10): string[] {
  const out: string[] = [];
  for (let i = 0; i < values.length; i += perRow) out.push(`${indent}${values.slice(i, i + perRow).join(", ")},`);
  return out;
}

/**
 * Sui rejects a struct with more than 32 fields at publish time (unit tests do
 * not check it), so Params is three nested groups, split at these keys.
 */
const MAX_FIELDS = 32;
const GROUPS: readonly { name: string; first: (typeof PARAM_KEYS)[number] }[] = [
  { name: "phys", first: PARAM_KEYS[0]! },
  { name: "course", first: "spikeHMin" },
  { name: "score", first: "pointsSpikes" },
];
const groups = GROUPS.map((g, i) => {
  const from = PARAM_KEYS.indexOf(g.first);
  const to = i + 1 < GROUPS.length ? PARAM_KEYS.indexOf(GROUPS[i + 1]!.first) : PARAM_KEYS.length;
  if (from < 0 || to <= from) throw new Error(`bad Params group ${g.name}`);
  if (to - from > MAX_FIELDS) throw new Error(`Params group ${g.name} has ${to - from} fields; Sui allows ${MAX_FIELDS}`);
  return { name: g.name, type: `Params${g.name[0]!.toUpperCase()}${g.name.slice(1)}`, from, to };
});

const block = [
  `${BEGIN}: written by scripts/params-to-move.ts from packages/sim/src/params.ts. Do not edit by hand.`,
  `const PARAM_COUNT: u64 = ${PARAM_KEYS.length};`,
  "",
  "/// The sim parameter table: every key of `PARAM_KEYS`, in that order, across three groups.",
  "public struct Params has copy, drop, store {",
  ...groups.map((g) => `    ${g.name}: ${g.type},`),
  "}",
  ...groups.flatMap((g) => [
    "",
    `public struct ${g.type} has copy, drop, store {`,
    ...PARAM_KEYS.slice(g.from, g.to).map((key) => `    ${snake(key)}: u64,`),
    "}",
  ]),
  "",
  "public(package) fun params_from_vector(v: &vector<u64>): Params {",
  "    assert!(v.length() == PARAM_COUNT, EBadParams);",
  "    Params {",
  ...groups.flatMap((g) => [
    `        ${g.name}: ${g.type} {`,
    ...PARAM_KEYS.slice(g.from, g.to).map((key) => `            ${snake(key)}: v[${PARAM_KEYS.indexOf(key)}],`),
    "        },",
  ]),
  "    }",
  "}",
  "",
  "public(package) fun default_params(): vector<u64> {",
  "    vector[",
  ...rows(paramsToVector(DEFAULT_PARAMS), "        "),
  "    ]",
  "}",
  "",
  "/// Flattened (param index, value) overrides for each weekly modifier, by id.",
  "public(package) fun modifier_pairs(): vector<vector<u64>> {",
  "    vector[",
  ...MODIFIERS.map((m) => `        vector[${modifierPairs(m.id).join(", ")}], // ${m.id}: ${m.name}`),
  "    ]",
  "}",
  "",
  "/// The stat each objective reads (0 to 7 are the counters, 8 points, 9 distance), by objective id.",
  "public(package) fun objective_stats(): vector<u64> {",
  `    vector[${OBJECTIVES.map((o) => STATS.indexOf(o.stat)).join(", ")}]`,
  "}",
  "",
  "public(package) fun objective_targets(): vector<u64> {",
  `    vector[${OBJECTIVES.map((o) => o.target).join(", ")}]`,
  "}",
  END,
].join("\n");

const source = readFileSync(file, "utf8");
const start = source.indexOf(BEGIN);
const end = source.indexOf(END);
if (start < 0 || end < start) throw new Error(`${file} has no ${BEGIN} ... ${END} block`);
const next = source.slice(0, start) + block + source.slice(end + END.length);

if (process.argv.includes("--check")) {
  if (next !== source) {
    console.error("contracts/sources/sim.move is stale: run `pnpm exec tsx scripts/params-to-move.ts`");
    process.exit(1);
  }
  console.log("sim.move parameters match params.ts");
} else {
  writeFileSync(file, next);
  console.log(`wrote the parameter block of ${file}`);
}
