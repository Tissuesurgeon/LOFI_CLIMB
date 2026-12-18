/**
 * Hit-stop: the run holds still for a moment on a near miss, so the close call
 * lands. It only delays wall-clock time. The sim's ticks, and so the input log
 * and the score, are the same with or without it.
 */
export const HITSTOP_BASE_MS = 45;
export const HITSTOP_PER_COMBO_MS = 15;
/** Longer than this reads as lag rather than impact. */
export const HITSTOP_MAX_MS = 110;

/** How long to hold for a near miss at this combo (1 = first in a row). */
export function hitstopMs(combo: number): number {
  const c = Math.max(1, Math.floor(combo));
  return Math.min(HITSTOP_MAX_MS, HITSTOP_BASE_MS + HITSTOP_PER_COMBO_MS * c);
}
