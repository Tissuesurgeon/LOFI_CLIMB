/**
 * The one parameter table. GameConfig on chain stores the same integers in
 * PARAM_KEYS order, and `scripts/params-to-move.ts` generates the Move copy.
 * Changing a value means regenerating the golden vectors and the Move tables.
 *
 * Units: 100 units = 1 m. Speeds are units per tick, 60 ticks per second.
 */
export const PARAM_KEYS = [
  "unitsPerM",
  "lofiW",
  "lofiH",
  "lofiDuckH",
  "v0",
  "vMax",
  "speedStep",
  "jumpV",
  "gravity",
  "gravityHold",
  "holdMax",
  "gravityFast",
  "minJumpGapTicks",
  "gapTicks",
  "startX",
  "marginTicks",
  "spikeHMin",
  "spikeHMax",
  "spikeWMin",
  "spikeWMax",
  "boulderSMin",
  "boulderSMax",
  "boulderStep",
  "boulderFromM",
  "owlW",
  "owlLowBottom",
  "owlLowTop",
  "owlMidBottom",
  "owlMidTop",
  "owlHighBottom",
  "owlHighTop",
  "owlFromM",
  "owlHighFromM",
  "crevasseWMin",
  "crevasseWMax",
  "crevasseFromM",
  "weightSpikes",
  "weightBoulder",
  "weightOwlLow",
  "weightOwlMid",
  "weightOwlHigh",
  "weightCrevasse",
  "flakeChancePct",
  "flakeYMin",
  "flakeYMax",
  "flakeSize",
  "goldenOneIn",
  "pointsSpikes",
  "pointsBoulder",
  "pointsOwl",
  "pointsCrevasse",
  "pointsNearMiss",
  "comboMax",
  "pointsFlake",
  "pointsGolden",
  "nearMissMax",
  "maxTicks",
] as const;

export type ParamKey = (typeof PARAM_KEYS)[number];
export type Params = Readonly<Record<ParamKey, number>>;

/**
 * Design values. The jump and the hitbox heights follow the rules file
 * (tap peak 144, full hold peak 254). Speed starts at 22 instead of 10 and
 * obstacle widths are capped by `clearWidth`, because at 10 units per tick the
 * 24-tick jump cannot clear the widths the rules list (see docs/rules-and-points.md).
 */
export const DEFAULT_PARAMS: Params = Object.freeze({
  unitsPerM: 100,
  lofiW: 120,
  lofiH: 320,
  lofiDuckH: 180,
  v0: 22,
  vMax: 28,
  speedStep: 20_000,
  jumpV: 32,
  gravity: 4,
  gravityHold: 2,
  holdMax: 10,
  gravityFast: 8,
  minJumpGapTicks: 3,
  gapTicks: 40,
  startX: 2_000,
  marginTicks: 5,
  spikeHMin: 80,
  spikeHMax: 120,
  spikeWMin: 80,
  spikeWMax: 240,
  boulderSMin: 110,
  boulderSMax: 170,
  boulderStep: 10,
  boulderFromM: 200,
  owlW: 56,
  owlLowBottom: 40,
  owlLowTop: 180,
  owlMidBottom: 200,
  owlMidTop: 330,
  owlHighBottom: 340,
  owlHighTop: 470,
  owlFromM: 400,
  owlHighFromM: 600,
  crevasseWMin: 120,
  crevasseWMax: 240,
  crevasseFromM: 300,
  weightSpikes: 6,
  weightBoulder: 2,
  weightOwlLow: 1,
  weightOwlMid: 2,
  weightOwlHigh: 1,
  weightCrevasse: 2,
  flakeChancePct: 50,
  flakeYMin: 60,
  flakeYMax: 260,
  flakeSize: 40,
  goldenOneIn: 25,
  pointsSpikes: 10,
  pointsBoulder: 10,
  pointsOwl: 15,
  pointsCrevasse: 20,
  pointsNearMiss: 50,
  comboMax: 4,
  pointsFlake: 5,
  pointsGolden: 50,
  nearMissMax: 12,
  maxTicks: 108_000,
});

export interface Modifier {
  id: number;
  key: "blizzard" | "owls" | "lowGravity" | "crevasses" | "speed" | "night";
  name: string;
  overrides: Partial<Record<ParamKey, number>>;
}

export const MODIFIERS: readonly Modifier[] = Object.freeze([
  { id: 0, key: "blizzard", name: "Blizzard Week", overrides: { flakeChancePct: 100, goldenOneIn: 15 } },
  {
    id: 1,
    key: "owls",
    name: "Owl Migration",
    overrides: { weightOwlLow: 3, weightOwlMid: 6, weightOwlHigh: 3, owlFromM: 200, owlHighFromM: 300 },
  },
  { id: 2, key: "lowGravity", name: "Low Gravity", overrides: { gravity: 3, gravityHold: 1, gravityFast: 6 } },
  { id: 3, key: "crevasses", name: "Crevasse Country", overrides: { weightCrevasse: 6, crevasseFromM: 100 } },
  { id: 4, key: "speed", name: "Speed Week", overrides: { v0: 26, vMax: 32 } },
  { id: 5, key: "night", name: "Night Shift", overrides: { nearMissMax: 16 } },
] satisfies Modifier[]);

/** Run statistics an objective can target, in the order Move uses (STAT_*). */
export const STATS = [
  "spikes",
  "boulders",
  "owls",
  "crevasses",
  "nearMisses",
  "bestNearStreak",
  "snowflakes",
  "golden",
  "points",
  "distanceM",
] as const;
export type Stat = (typeof STATS)[number];

export interface Objective {
  id: number;
  key: string;
  stat: Stat;
  target: number;
}

export const OBJECTIVES: readonly Objective[] = Object.freeze([
  { id: 0, key: "owls", stat: "owls", target: 5 },
  { id: 1, key: "crevasses", stat: "crevasses", target: 10 },
  { id: 2, key: "snowflakes", stat: "snowflakes", target: 40 },
  { id: 3, key: "points", stat: "points", target: 3000 },
  { id: 4, key: "nearStreak", stat: "bestNearStreak", target: 3 },
  { id: 5, key: "distance", stat: "distanceM", target: 1500 },
] satisfies Objective[]);

export function modifierById(id: number): Modifier {
  const modifier = MODIFIERS[id];
  if (!modifier) throw new RangeError(`unknown modifier ${id}`);
  return modifier;
}

export function objectiveById(id: number): Objective {
  const objective = OBJECTIVES[id];
  if (!objective) throw new RangeError(`unknown objective ${id}`);
  return objective;
}

export function applyModifier(params: Params, id: number): Params {
  return Object.freeze({ ...params, ...modifierById(id).overrides });
}

export function paramsToVector(params: Params): number[] {
  return PARAM_KEYS.map((key) => params[key]);
}

export function paramsFromVector(values: readonly (number | bigint | string)[]): Params {
  if (values.length !== PARAM_KEYS.length) {
    throw new RangeError(`expected ${PARAM_KEYS.length} params, got ${values.length}`);
  }
  const out = {} as Record<ParamKey, number>;
  PARAM_KEYS.forEach((key, index) => {
    const value = Number(values[index]);
    if (!Number.isSafeInteger(value) || value < 0) throw new RangeError(`param ${key} must be a non-negative integer`);
    out[key] = value;
  });
  return Object.freeze(out);
}

/** Flattened `(param index, value)` pairs sorted by index, the shape GameConfig stores per modifier. */
export function modifierPairs(id: number): number[] {
  return Object.entries(modifierById(id).overrides)
    .map(([key, value]) => [PARAM_KEYS.indexOf(key as ParamKey), value as number] as const)
    .sort((a, b) => a[0] - b[0])
    .flatMap(([index, value]) => [index, value]);
}
