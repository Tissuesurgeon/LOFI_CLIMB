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
  /** Overlay colour laid (lightly) over the trail and everything on it. */
  color: number;
  alpha: number;
  /** The mountains are multiplied by `light`, then hazed with `haze` from their feet up. */
  light: string;
  haze: string;
  hazeAlpha: number;
}

export const PHASES: readonly Phase[] = [
  { name: "day", color: 0xb7dff9, alpha: 0, light: "#ffffff", haze: "#dcf0fe", hazeAlpha: 0.35 },
  { name: "dusk", color: 0xf29a7a, alpha: 0.28, light: "#e3a8b8", haze: "#ffc79a", hazeAlpha: 0.5 },
  { name: "night", color: 0x14254a, alpha: 0.5, light: "#4d6bae", haze: "#1d3568", hazeAlpha: 0.45 },
  { name: "blizzard", color: 0xe8f1f8, alpha: 0.42, light: "#ccd8e4", haze: "#e2ebf3", hazeAlpha: 0.85 },
];

export interface Atmosphere {
  name: PhaseName;
  color: number;
  alpha: number;
  /** The phase on screen, the one it is turning into, and how far (0..1). */
  from: PhaseName;
  to: PhaseName;
  blend: number;
}

/** How much of `name` is showing, 0..1. */
export function phaseShare(a: Atmosphere, name: PhaseName): number {
  return (a.from === name ? 1 - a.blend : 0) + (a.to === name ? a.blend : 0);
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
  if (t === 0) return { name: cur.name, color: cur.color, alpha: cur.alpha, from: cur.name, to: next.name, blend: 0 };
  // Fade the colour only where the overlay is visible, so day → dusk does not flash blue.
  const colorT = cur.alpha === 0 ? 1 : next.alpha === 0 ? 0 : t;
  return {
    name: t < 0.5 ? cur.name : next.name,
    color: mix(cur.color, next.color, colorT),
    alpha: cur.alpha + (next.alpha - cur.alpha) * t,
    from: cur.name,
    to: next.name,
    blend: t,
  };
}
