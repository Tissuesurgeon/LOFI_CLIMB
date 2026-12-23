import { collide } from "./collide.js";
import { speedAt, type CourseSource } from "./course.js";
import { ACTION, type Action } from "./log.js";
import type { Params } from "./params.js";
import { jumpPressAllowed } from "./plausibility.js";
import type { State } from "./state.js";

/** Inputs that change nothing (a second press, a release of a key not held) are ignored. */
export function applyAction(s: State, action: Action, p: Params): void {
  if (action === ACTION.JUMP_DOWN) {
    if (s.jumpHeld || !jumpPressAllowed(s, p)) return;
    s.jumpHeld = true;
    s.jumpPressed = true;
    s.lastPressTick = s.tick;
    s.hasPressed = true;
  } else if (action === ACTION.JUMP_UP) {
    s.jumpHeld = false;
  } else if (action === ACTION.DUCK_DOWN) {
    s.duckHeld = true;
  } else {
    s.duckHeld = false;
  }
}

function land(s: State): void {
  s.y = 0;
  s.airborne = false;
  s.rising = false;
  s.vmag = 0;
  s.holdTicks = 0;
}

/**
 * One fixed tick (1/60 s). Order: start a jump, move, apply gravity, then
 * collisions and points. Holding jump lowers gravity for up to `holdMax`
 * rising ticks; falling uses `gravityFall`, and holding duck in the air is a fast fall.
 */
export function step(s: State, course: CourseSource, p: Params): void {
  if (!s.alive) return;
  const v = speedAt(s.x, p);
  if (!s.airborne && s.jumpPressed) {
    s.airborne = true;
    s.rising = true;
    s.vmag = p.jumpV;
    s.holdTicks = 0;
  }
  s.jumpPressed = false;

  s.x += v;
  if (s.airborne) {
    if (s.rising) s.y += s.vmag;
    else if (s.vmag >= s.y) land(s);
    else s.y -= s.vmag;
  }
  if (s.airborne) {
    let g = s.rising ? p.gravity : p.gravityFall;
    if (s.duckHeld) g = p.gravityFast;
    else if (s.rising && s.jumpHeld && s.holdTicks < p.holdMax) {
      g = p.gravityHold;
      s.holdTicks += 1;
    }
    if (!s.rising) s.vmag += g;
    else if (s.vmag > g) s.vmag -= g;
    else {
      s.rising = false;
      s.vmag = g - s.vmag;
    }
  }
  s.ducking = !s.airborne && s.duckHeld;

  collide(s, course, p);
  s.tick += 1;
}
