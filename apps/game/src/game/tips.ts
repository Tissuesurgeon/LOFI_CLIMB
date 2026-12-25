/** First-time tips: name the next obstacle kind the player has not met yet. */
import { KIND, speedAt } from "@lofi/sim";
import type { PracticeRun } from "./practice.js";
import { powerLeft } from "./runEvents.js";
import type { TipKey } from "./settings.js";

/** Show a tip this many ticks before the obstacle reaches Lofi. */
export const TIP_LEAD_TICKS = 80;

export function tipKeyFor(kind: number): TipKey | null {
  if (kind === KIND.BOULDER) return "big";
  if (kind === KIND.OWL_LOW) return "owlLow";
  if (kind === KIND.OWL_MID) return "owlMid";
  if (kind === KIND.OWL_HIGH) return "owlHigh";
  return null;
}

/** The tip to show now, or null. */
export function dueTip(run: PracticeRun, seen: ReadonlySet<TipKey>): TipKey | null {
  const st = run.sim.state;
  const entry = run.sim.course.entry(st.entry);
  const key = tipKeyFor(entry.obstacle.kind);
  if (!key || seen.has(key)) return null;
  // With the ice star he can run straight through it: save this tip for later.
  if (key === "big" && powerLeft(st) > 0) return null;
  const ahead = entry.obstacle.x - (st.x + run.params.lofiW);
  if (ahead <= 0 || ahead > speedAt(st.x, run.params) * TIP_LEAD_TICKS) return null;
  return key;
}
