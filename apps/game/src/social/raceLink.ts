/**
 * Race links: a friend's whole run in the URL hash, so racing their ghost
 * needs no server. The link carries only the seed and the input log. The
 * score is never taken from the link: the receiver replays the run to get it,
 * so a link cannot claim more points than the run earned.
 */
import { DEFAULT_PARAMS, fromHex, simulate, toHex, weekFromSeed } from "@lofi/sim";
import { practiceParams, RULES, type PracticeGhost } from "../game/practice.js";

export const RACE_HASH_KEY = "race";
/** Runs under older rules would replay to a different score, so their links are refused. */
const VERSION = RULES;
/** Far above any real run's log, and short enough for every browser and chat app. */
export const MAX_RACE_CHARS = 12_000;

export interface Rival {
  ghost: PracticeGhost;
  /** Replayed here, not read from the link. */
  points: number;
  distanceM: number;
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(text)) return null;
  try {
    const bin = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

/** The code for one run: version, 8-byte seed, then the input log. */
export function encodeRace(ghost: Pick<PracticeGhost, "seed" | "logHex">): string {
  const seed = BigInt.asUintN(64, BigInt(ghost.seed));
  const log = fromHex(ghost.logHex);
  const bytes = new Uint8Array(9 + log.length);
  bytes[0] = VERSION;
  for (let i = 0; i < 8; i += 1) bytes[1 + i] = Number((seed >> BigInt(56 - i * 8)) & 0xffn);
  bytes.set(log, 9);
  return toBase64Url(bytes);
}

/** Replay the run in a race code. Null for anything malformed, empty or scoreless. */
export function decodeRace(code: string): Rival | null {
  if (code.length === 0 || code.length > MAX_RACE_CHARS) return null;
  const bytes = fromBase64Url(code);
  if (!bytes || bytes.length < 9 || bytes[0] !== VERSION) return null;
  let seed = 0n;
  for (let i = 0; i < 8; i += 1) seed = (seed << 8n) | BigInt(bytes[1 + i]!);
  if (seed === 0n) return null;
  const log = bytes.slice(9);
  const { modifier } = weekFromSeed(seed);
  try {
    const result = simulate(seed, modifier, log, { params: practiceParams(modifier), maxTicks: DEFAULT_PARAMS.maxTicks });
    if (result.points <= 0) return null;
    return {
      ghost: { seed: seed.toString(), modifier, logHex: toHex(log), points: result.points, name: "Friend", rules: RULES },
      points: result.points,
      distanceM: result.distanceM,
    };
  } catch {
    return null;
  }
}

/** The race code in a location hash such as `#race=AQ...`, if there is one. */
export function raceCodeFromHash(hash: string): string | null {
  const params = new URLSearchParams(hash.startsWith("#") ? hash.slice(1) : hash);
  const code = params.get(RACE_HASH_KEY);
  return code && code.length > 0 ? code : null;
}

/** A link that opens the game on this run's course with its ghost to race. */
export function raceUrl(origin: string, ghost: Pick<PracticeGhost, "seed" | "logHex">, opts: { daily?: boolean } = {}): string {
  return `${origin}/${opts.daily ? "?daily" : ""}#${RACE_HASH_KEY}=${encodeRace(ghost)}`;
}
