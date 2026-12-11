/**
 * Visual-only time of day. Every 700 m the sky moves to the next phase:
 * day, dusk, night, blizzard, then day again. It never touches the sim.
 */
export const PHASE_M = 700;
/** The last metres of a phase blend into the next one. */
export const BLEND_M = 80;

export type PhaseName = "day" | "dusk" | "night" | "blizzard";

interface Phase {
  name: PhaseName;
  /** Overlay colour laid over the sky and mountains. */
  color: number;
  alpha: number;
}

export const PHASES: readonly Phase[] = [
  { name: "day", color: 0xb7dff9, alpha: 0 },
  { name: "dusk", color: 0xf29a7a, alpha: 0.28 },
  { name: "night", color: 0x14254a, alpha: 0.5 },
  { name: "blizzard", color: 0xe8f1f8, alpha: 0.42 },
];

export interface Atmosphere {
  name: PhaseName;
  color: number;
  alpha: number;
}

function mix(a: number, b: number, t: number): number {
  const ch = (c: number, s: number) => (c >> s) & 0xff;
  const lerp = (s: number) => Math.round(ch(a, s) + (ch(b, s) - ch(a, s)) * t);
  return (lerp(16) << 16) | (lerp(8) << 8) | lerp(0);
}

export function atmosphereAt(distanceM: number): Atmosphere {
  const d = Math.max(0, distanceM);
  const index = Math.floor(d / PHASE_M) % PHASES.length;
  const cur = PHASES[index]!;
  const next = PHASES[(index + 1) % PHASES.length]!;
  const into = d % PHASE_M;
  const t = into <= PHASE_M - BLEND_M ? 0 : (into - (PHASE_M - BLEND_M)) / BLEND_M;
  if (t === 0) return { name: cur.name, color: cur.color, alpha: cur.alpha };
  // Fade the colour only where the overlay is visible, so day → dusk does not flash blue.
  const colorT = cur.alpha === 0 ? 1 : next.alpha === 0 ? 0 : t;
  return {
    name: t < 0.5 ? cur.name : next.name,
    color: mix(cur.color, next.color, colorT),
    alpha: cur.alpha + (next.alpha - cur.alpha) * t,
  };
}
