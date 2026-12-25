import { KIND, type CourseSource, type Obstacle } from "./course.js";
import { idiv } from "./int.js";
import type { Params } from "./params.js";
import { NO_CLEARANCE, type State } from "./state.js";

/**
 * Lofi's box is [x, x + lofiW) by [y, y + height), height lofiDuckH while
 * ducking on the trail. Touching an obstacle box ends the run, unless it is a
 * snowball and the ice star's power is on: then it is smashed. A crevasse ends
 * it when Lofi's centre is over the gap while he is on the trail.
 */
export function collide(s: State, course: CourseSource, p: Params): void {
  const entry = course.entry(s.entry);
  const o = entry.obstacle;
  const left = s.x;
  const right = s.x + p.lofiW;
  const bottom = s.y;
  const top = s.y + (s.ducking ? p.lofiDuckH : p.lofiH);

  if (o.kind === KIND.CREVASSE) {
    const centre = s.x + idiv(p.lofiW, 2);
    if (o.x <= centre && centre < o.x + o.w) {
      if (!s.airborne) {
        s.alive = false;
        return;
      }
      if (bottom < s.minClear) s.minClear = bottom;
    }
  } else if (o.x < right && left < o.x + o.w) {
    if (bottom < o.yTop && o.yBottom < top) {
      const snowball = o.kind === KIND.SPIKES || o.kind === KIND.BOULDER;
      // Once smashed it stays smashed, even if the power runs out on top of it.
      if (!s.smashed && !(snowball && s.tick < s.powerUntil)) {
        s.alive = false;
        return;
      }
      s.smashed = true;
    } else {
      const clearance = bottom >= o.yTop ? bottom - o.yTop : o.yBottom - top;
      if (clearance < s.minClear) s.minClear = clearance;
    }
  }

  if (o.x + o.w <= left) {
    resolve(s, o, p);
    s.flake = entry.flake;
    s.entry += 1;
  }
  collectFlake(s, p, left, right, bottom, top);
}

/**
 * Points for a cleared obstacle, plus the near-miss combo when the closest tick
 * was within `nearMissMax`. A smashed one gives its points and leaves the combo alone.
 */
function resolve(s: State, o: Obstacle, p: Params): void {
  const c = s.counters;
  if (o.kind === KIND.SPIKES) {
    s.bonus += p.pointsSpikes;
    c.spikes += 1;
  } else if (o.kind === KIND.BOULDER) {
    s.bonus += p.pointsBoulder;
    c.boulders += 1;
  } else if (o.kind === KIND.CREVASSE) {
    s.bonus += p.pointsCrevasse;
    c.crevasses += 1;
  } else {
    s.bonus += p.pointsOwl;
    c.owls += 1;
  }
  if (s.smashed) {
    s.smashed = false;
  } else if (s.minClear <= p.nearMissMax) {
    s.nearStreak += 1;
    s.bonus += p.pointsNearMiss * Math.min(s.nearStreak, p.comboMax);
    c.nearMisses += 1;
    if (s.nearStreak > c.bestNearStreak) c.bestNearStreak = s.nearStreak;
  } else {
    s.nearStreak = 0;
  }
  s.minClear = NO_CLEARANCE;
}

/** A snowflake is a `flakeSize` square around its centre; it is gone once Lofi has passed it. */
function collectFlake(s: State, p: Params, left: number, right: number, bottom: number, top: number): void {
  const f = s.flake;
  if (!f) return;
  const half = idiv(p.flakeSize, 2);
  if (f.x < right + half && left < f.x + half && f.y < top + half && bottom < f.y + half) {
    s.bonus += f.golden ? p.pointsGolden : p.pointsFlake;
    s.counters.snowflakes += 1;
    if (f.golden) {
      s.counters.golden += 1;
      // Power for the next `powerTicks` ticks. A second star starts the time again.
      s.powerUntil = s.tick + 1 + p.powerTicks;
    }
    s.flake = null;
  } else if (f.x + half <= left) {
    s.flake = null;
  }
}
