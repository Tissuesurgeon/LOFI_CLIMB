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
  "gravityFall",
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
  "powerTicks",
  "maxTicks",
] as const;

export type ParamKey = (typeof PARAM_KEYS)[number];
export type Params = Readonly<Record<ParamKey, number>>;

/**
 * Design values, tuned in playtests. Lofi starts at a run (12 units per tick,
 * 7.2 m/s) and gains 1 unit per tick every 20 m up to 22. A tap peaks at
 * 225 units and a full hold at 325, about his own height. Starting slower or
 * jumping higher makes a jump a hop on the spot that lands on the snowball. Lofi falls faster (`gravityFall`) than he
 * rises, so a jump has weight. Practice and ranked runs both play this
 * table (plus the week's modifier), and the Move verifier replays it.
 * Spikes are drawn as small snowballs and boulders as big ones. Crevasses
 * stay in the table for the verifier but are switched off (weight 0).
 * Obstacle widths are still capped by `clearWidth`.
 */
export const DEFAULT_PARAMS: Params = Object.freeze({
  unitsPerM: 100,
  lofiW: 120,
  lofiH: 320,
  lofiDuckH: 180,
  v0: 12,
  vMax: 22,
  speedStep: 2000,
  jumpV: 29,
  gravity: 2,
  gravityHold: 1,
  holdMax: 8,
  gravityFast: 8,
  gravityFall: 3,
  minJumpGapTicks: 3,
  gapTicks: 72,
  startX: 1600,
  marginTicks: 5,
  spikeHMin: 80,
  spikeHMax: 80,
  spikeWMin: 80,
  spikeWMax: 80,
  boulderSMin: 100,
  boulderSMax: 145,
  boulderStep: 15,
  boulderFromM: 100,
  owlW: 90,
  owlLowBottom: 40,
  owlLowTop: 180,
  owlMidBottom: 200,
  owlMidTop: 330,
  owlHighBottom: 340,
  owlHighTop: 470,
  owlFromM: 140,
  owlHighFromM: 280,
  crevasseWMin: 80,
  crevasseWMax: 80,
  crevasseFromM: 100_000,
  weightSpikes: 5,
  weightBoulder: 4,
  weightOwlLow: 1,
  weightOwlMid: 3,
  weightOwlHigh: 2,
  weightCrevasse: 0,
  flakeChancePct: 50,
  flakeYMin: 60,
  flakeYMax: 260,
  flakeSize: 40,
  goldenOneIn: 12,
  pointsSpikes: 10,
  pointsBoulder: 20,
  pointsOwl: 15,
  pointsCrevasse: 20,
  pointsNearMiss: 50,
  comboMax: 4,
  pointsFlake: 5,
  pointsGolden: 50,
  nearMissMax: 12,
  // 15 s of smashing snowballs after a golden ice star. Owls still end the run.
  powerTicks: 900,
  // 6 min 40 s. A challenge must replay any credited run inside one transaction (about 173 computation units a tick, 5M cap).
  maxTicks: 24_000,
});

export interface Modifier {
  id: number;
  key: "blizzard" | "owls" | "lowGravity" | "snowballs" | "speed" | "night";
  name: string;
  overrides: Partial<Record<ParamKey, number>>;
}

export const MODIFIERS: readonly Modifier[] = Object.freeze([
  { id: 0, key: "blizzard", name: "Blizzard Week", overrides: { flakeChancePct: 100, goldenOneIn: 24 } },
  {
    id: 1,
    key: "owls",
    name: "Owl Migration",
    overrides: { weightOwlLow: 2, weightOwlMid: 5, weightOwlHigh: 3, owlFromM: 60, owlHighFromM: 150 },
  },
  // Every jump floats: lower gravity both ways, so holding adds nothing; a smaller kick keeps the peak near a full hold.
  { id: 2, key: "lowGravity", name: "Low Gravity", overrides: { jumpV: 24, gravity: 1, gravityHold: 1, gravityFast: 4, gravityFall: 2 } },
  { id: 3, key: "snowballs", name: "Snowball Week", overrides: { weightSpikes: 3, weightBoulder: 6, boulderFromM: 40 } },
  { id: 4, key: "speed", name: "Speed Week", overrides: { v0: 15, vMax: 26 } },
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
  { id: 1, key: "bigSnowballs", stat: "boulders", target: 10 },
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
