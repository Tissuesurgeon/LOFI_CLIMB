import { ACTION, type Action } from "@lofi/sim";

/** Ticks (60 per second) a jump pressed in the air waits for the landing. */
export const JUMP_BUFFER_TICKS = 10;

/** Collects keyboard and touch inputs for the next sim tick. */
export class InputQueue {
  private jumpDown = false;
  private jumpUp = false;
  private duckDown = false;
  private duckUp = false;
  private jumpHeld = false;
  private duckHeld = false;
  /** Jump presses that arrived in the air, retried for a few ticks after landing. */
  private jumpBuffer = 0;

  pressJump(): void {
    if (this.jumpHeld) return;
    this.jumpHeld = true;
    this.jumpDown = true;
  }

  releaseJump(): void {
    if (!this.jumpHeld) return;
    this.jumpHeld = false;
    this.jumpUp = true;
  }

  pressDuck(): void {
    if (this.duckHeld) return;
    this.duckHeld = true;
    this.duckDown = true;
  }

  releaseDuck(): void {
    if (!this.duckHeld) return;
    this.duckHeld = false;
    this.duckUp = true;
  }

  /**
   * Actions for the start of this tick.
   * A jump pressed in the air is remembered for `JUMP_BUFFER_TICKS` and
   * applied on landing, even when it was only a tap and the key is already
   * up again. A buffered tap sends press and release together, so it stays a
   * short hop instead of turning into a full hold.
   */
  drain(airborne = false): Action[] {
    const out: Action[] = [];
    const pressedJump = this.jumpDown;
    this.jumpDown = false;
    let bufferedTap = false;
    if (pressedJump && airborne) {
      this.jumpBuffer = JUMP_BUFFER_TICKS;
    } else if (pressedJump) {
      out.push(ACTION.JUMP_DOWN);
      this.jumpBuffer = 0;
    } else if (this.jumpBuffer > 0) {
      if (!airborne) {
        out.push(ACTION.JUMP_DOWN);
        bufferedTap = !this.jumpHeld;
        this.jumpBuffer = 0;
      } else this.jumpBuffer -= 1;
    }
    if (bufferedTap) {
      out.push(ACTION.JUMP_UP);
      this.jumpUp = false;
    } else if (this.jumpUp) out.push(ACTION.JUMP_UP);
    if (this.duckDown) out.push(ACTION.DUCK_DOWN);
    if (this.duckUp) out.push(ACTION.DUCK_UP);
    this.jumpUp = false;
    this.duckDown = false;
    this.duckUp = false;
    return out;
  }

  reset(): void {
    this.jumpDown = false;
    this.jumpUp = false;
    this.duckDown = false;
    this.duckUp = false;
    this.jumpHeld = false;
    this.duckHeld = false;
    this.jumpBuffer = 0;
  }
}
