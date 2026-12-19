/**
 * Phaser scene for a practice climb. The sim stays in practice.ts;
 * this scene plants Lofi on the sloped trail and draws obstacles
 * that travel down the slope toward him.
 */
import Phaser from "phaser";
import { KIND, type Entry, type Flake, type Obstacle, type Params } from "@lofi/sim";
import type { PracticeRun, PracticeSnapshot } from "./practice.js";
import type { GhostRunner } from "./ghost.js";
import type { RunEvent } from "./runEvents.js";
import {
  SLOPE_DEG,
  SIM_LOFI_H,
  footY,
  headScreenY,
  hudHeadroom,
  keepHeadClear,
  layoutUnit,
  rollDegrees,
  snowballCenterY,
  snowSurfaceOffset,
  slopeLocalX,
  phoneView,
  squashStretch,
  worldScale,
} from "./climbView.js";
import { POSE_FILES, advanceWalkPhase, posePath, selectPose, walkBob, walkPhase, type PoseKey } from "./poses.js";
import { LOFI_ANIM, animDisplayH, atlasRef, isAnimKey, poseGroup, selectAnim, type AnimGroup } from "./blenderAnim.js";
import { atmosphereAt } from "./atmosphere.js";

const SKY = 0xb7dff9;
/** Share of the sky tint laid over the trail and Lofi, so hazards stay easy to read. */
const FRONT_TINT = 0.4;
/** The pose art has its soles on the bottom row; sink a little so they press into the snow. */
const POSE_FOOT_SINK = 5;
/**
 * Extra tilt for the single-pose fallback. Those poses are rendered from the
 * rig with its lean already in, like the atlas, so they take none.
 */
const POSE_TILT = 0;
/** Footstep and landing puffs alive at once (phones get fewer). */
const MAX_PUFFS = 18;
const MAX_PUFFS_PHONE = 10;
/**
 * A snowball's lowest point sits this far below the snow-surface line, so
 * its contact point lies on the painted snow instead of hovering over it.
 */
const BALL_SINK = 12;
/** Most world objects drawn per frame, and background snow dots (fewer on phones). */
const MAX_DRAWN_ENTRIES = 14;
const ART = {
  far: "art/runner/mountains-far-seam.webp",
  mid: "art/runner/mountains-mid-seam.webp",
  trail: "art/runner/trail.webp",
  owl: "art/runner/owl.webp",
  owlFlap: "art/runner/owl-flap.webp",
  owlFlapUp: "art/runner/owl-flap-up.png",
  snowball: "art/runner/snowball.png",
  flake: "art/runner/flake.webp",
  flakeGold: "art/runner/flake-gold.webp",
} as const;

interface Puff {
  /** World x of the puff, so it slides away with the snow. */
  x: number;
  born: number;
  life: number;
  size: number;
  dx: number;
  dy: number;
  color: number;
}

/** A touch held this long without a downward swipe counts as a jump. */
const SWIPE_WINDOW_MS = 70;
/** Downward travel (screen px) that turns a touch into a duck. */
const SWIPE_DY = 28;
const GOLD = 0xffd34d;

/** Where to draw Lofi between two sim ticks. */
export interface Lerp {
  prevX: number;
  prevY: number;
  alpha: number;
}

export interface RunSceneHost {
  onJumpDown(): void;
  onJumpUp(): void;
  onDuckDown(): void;
  onDuckUp(): void;
}

export class RunScene extends Phaser.Scene {
  private host: RunSceneHost | null = null;
  private far: Phaser.GameObjects.TileSprite | null = null;
  private mid: Phaser.GameObjects.TileSprite | null = null;
  private trail: Phaser.GameObjects.TileSprite | null = null;
  private slope: Phaser.GameObjects.Container | null = null;
  private world: Phaser.GameObjects.Container | null = null;
  private lofi: Phaser.GameObjects.Image | null = null;
  private shadow: Phaser.GameObjects.Graphics | null = null;
  private puffs: Phaser.GameObjects.Graphics | null = null;
  private snow: Phaser.GameObjects.Graphics | null = null;
  /** Time-of-day wash over the sky and mountains, and a lighter one over the trail and Lofi. */
  private skyTint: Phaser.GameObjects.Rectangle | null = null;
  private frontTint: Phaser.GameObjects.Rectangle | null = null;
  private reduceMotion = false;
  private lastShakeTick = -1;
  private wasAirborne = false;
  private footOffset = 0;
  private W = 1280;
  private H = 720;
  private scaleU = 1;
  private trailY = 0;
  private groundY = 0;
  private lofiLeft = 0;
  private pointerDownY = 0;
  /** idle, pending (touch decides jump or duck), jump, duck. */
  private gesture: "idle" | "pending" | "jump" | "duck" = "idle";
  private gestureTimer: Phaser.Time.TimerEvent | null = null;
  private layoutTimer: ReturnType<typeof setTimeout> | null = null;
  private opaqueRows = new Map<string, number>();
  /** World objects reused every frame instead of being rebuilt. */
  private ground: Phaser.GameObjects.Graphics | null = null;
  private ballPool: Phaser.GameObjects.Image[] = [];
  private owlPool: Phaser.GameObjects.Image[] = [];
  private flakePool: Phaser.GameObjects.Image[] = [];
  private ballsUsed = 0;
  private owlsUsed = 0;
  private flakesUsed = 0;
  private ghostImg: Phaser.GameObjects.Image | null = null;
  private ghostTag: Phaser.GameObjects.Text | null = null;
  private ghostLabel = "BEST";
  private punchTween: Phaser.Tweens.Tween | null = null;
  private readonly tagPoint = new Phaser.Math.Vector2();
  private lofiDisplayH = 260;
  /** Visual-only extra sprite scale on portrait phones (hitboxes stay in world units). */
  private spriteBoost = 1;
  private unit = 720;
  private lofiBaseW = 0;
  private lofiBaseH = 0;
  private takeoffTick = -100;
  private landTick = -100;
  private wasAlive = true;
  private puffList: Puff[] = [];
  private lastStepFrame = -1;
  private lastTick = -1;
  private lastX = 0;
  private speed = 12;
  /** Walk-cycle phases kept between frames (Lofi and the ghost), and the x they were last moved at. */
  private phase = 0;
  private phaseX = 0;
  private ghostPhase = 0;
  private ghostPhaseX = 0;
  private hitAtMs = 0;
  /** Blender atlas loaded; otherwise the painted poses are shown (fallback). */
  private useRig = false;
  /** The atlas group on screen and the sim tick it started, so air poses play through in order. */
  private animGroup: AnimGroup | null = null;
  private animGroupTick = 0;

  constructor() {
    super("run");
  }

  preload() {
    Object.entries(ART).forEach(([key, path]) => this.load.image(key, path));
    (Object.keys(POSE_FILES) as PoseKey[]).forEach((key) => this.load.image(key, posePath(key)));
    LOFI_ANIM.sheets.forEach((s) =>
      this.load.spritesheet(s.key, s.path, { frameWidth: LOFI_ANIM.frameW, frameHeight: LOFI_ANIM.frameH }),
    );
  }

  create() {
    this.cameras.main.setBackgroundColor(SKY);
    // Rigged frames need every atlas; if one failed to load, the painted poses are used instead.
    this.useRig = LOFI_ANIM.sheets.every((s) => this.textures.exists(s.key) && this.textures.get(s.key).frameTotal > s.count);
    if (this.input.keyboard) this.input.keyboard.enabled = false;
    this.scale.on("resize", this.onResize, this);
    this.layout();
    this.paintPreview(0);
    this.input.on("pointerdown", this.onPointerDown, this);
    this.input.on("pointermove", this.onPointerMove, this);
    this.input.on("pointerup", this.onPointerUp, this);
    this.input.on("pointerupoutside", this.onPointerUp, this);
    this.events.once(Phaser.Scenes.Events.DESTROY, () => {
      if (this.layoutTimer !== null) clearTimeout(this.layoutTimer);
    });
  }

  /** Rebuilding the scene is costly, so wait until the window stops changing size. */
  private onResize = () => {
    if (this.layoutTimer !== null) clearTimeout(this.layoutTimer);
    this.layoutTimer = setTimeout(() => {
      this.layoutTimer = null;
      this.layout();
    }, 120);
  };

  bind(host: RunSceneHost) {
    this.host = host;
  }

  /** The word over the ghost: BEST for your own run, FRIEND for a race link. */
  setGhostLabel(label: string) {
    this.ghostLabel = label;
    this.ghostTag?.setText(label);
  }

  /** A quick zoom in and back on a near miss, stronger with the combo. Runs while the sim holds still. */
  punch(combo: number, holdMs: number) {
    if (this.reduceMotion) return;
    const cam = this.cameras.main;
    this.punchTween?.stop();
    cam.setZoom(1);
    this.punchTween = this.tweens.add({
      targets: cam,
      zoom: 1 + 0.012 + 0.008 * Math.min(4, combo),
      duration: Math.max(40, holdMs * 0.6),
      ease: "Quad.easeOut",
      yoyo: true,
      hold: holdMs * 0.4,
      onComplete: () => cam.setZoom(1),
      onStop: () => cam.setZoom(1),
    });
  }

  setReduceMotion(on: boolean) {
    this.reduceMotion = on;
  }

  private layout = () => {
    this.W = Math.max(2, this.scale.width);
    this.H = Math.max(2, this.scale.height);
    this.cameras.main.setSize(this.W, this.H);
    // Portrait phones size from the width so Lofi and hazards stay in frame.
    this.unit = layoutUnit(this.W, this.H);
    const pv = phoneView(this.W, this.H);
    this.lofiLeft = this.W * pv.lofiLeftFrac;
    this.trailY = this.H * 0.72;
    this.spriteBoost = pv.spriteBoost;
    // The world zoom feeds scaleU, so obstacles and hitboxes scale with Lofi.
    this.lofiDisplayH = this.unit * 0.34 * pv.worldZoom;
    this.scaleU = worldScale(this.lofiDisplayH, SIM_LOFI_H);
    this.far?.destroy();
    this.mid?.destroy();
    this.skyTint?.destroy();
    this.frontTint?.destroy();
    this.skyTint = null;
    this.frontTint = null;
    this.slope?.destroy(true);
    this.snow?.destroy();
    this.far = null;
    this.mid = null;
    this.trail = null;
    this.world = null;
    this.lofi = null;
    this.shadow = null;
    this.puffs = null;
    this.snow = null;
    this.slope = null;
    this.ground = null;
    this.ballPool = [];
    this.owlPool = [];
    this.flakePool = [];
    this.ghostImg = null;
    this.ghostTag?.destroy();
    this.ghostTag = null;

    this.far = this.add.tileSprite(this.W / 2, this.H / 2, this.W + 160, this.H + 160, "far");
    const farImg = this.textures.get("far").getSourceImage() as HTMLImageElement;
    this.far.setTileScale((this.H + 160) / farImg.height);

    // Mid art is a mirror-wrapped tile so the left/right edges meet. Origin at
    // the bottom, slightly past the screen edge, so mountain bases reach the snow.
    this.mid = this.add.tileSprite(this.W / 2, this.H + 40, this.W + 200, this.H + 80, "mid");
    this.mid.setOrigin(0.5, 1);
    const midImg = this.textures.get("mid").getSourceImage() as HTMLImageElement;
    this.mid.setTileScale((this.H + 80) / midImg.height);

    this.skyTint = this.add.rectangle(this.W / 2, this.H / 2, this.W, this.H, 0xffffff, 0);

    this.slope = this.add.container(this.lofiLeft, this.trailY);
    this.slope.setAngle(SLOPE_DEG);

    const trailImg = this.textures.get("trail").getSourceImage() as HTMLImageElement;
    const trailScale = (this.H * 0.85) / trailImg.height;
    const trailH = trailImg.height * trailScale;
    // Plant the snow SURFACE (first opaque row) at local y = 0.
    let snowRow = this.opaqueRows.get("trail");
    if (snowRow === undefined) {
      snowRow = this.firstOpaqueRow(trailImg);
      this.opaqueRows.set("trail", snowRow);
    }
    const snowOff = snowSurfaceOffset(trailImg.height, snowRow, trailH);
    this.groundY = 0;
    this.trail = this.add.tileSprite(0, -snowOff, this.W * 4, trailH, "trail");
    this.trail.setOrigin(0.5, 0);
    this.trail.setTileScale(trailScale);

    this.shadow = this.add.graphics();
    this.puffs = this.add.graphics();
    this.world = this.add.container(0, 0);
    this.ground = this.add.graphics();
    this.world.add(this.ground);

    this.ghostImg = this.add.image(0, this.groundY + POSE_FOOT_SINK, "pIdle");
    this.ghostImg.setOrigin(0.5, 1);
    this.ghostImg.setAlpha(0.38);
    this.ghostImg.setTint(0x9fd4ff);
    this.ghostImg.setVisible(false);

    this.lofi = this.add.image(0, this.groundY + POSE_FOOT_SINK, "pIdle");
    this.lofi.setOrigin(0.5, 1);
    this.sizeLofi("pIdle");
    this.slope.add([this.trail, this.shadow, this.puffs, this.world, this.ghostImg, this.lofi]);

    this.ghostTag = this.add.text(0, 0, this.ghostLabel, {
      fontFamily: "Nunito, sans-serif",
      fontSize: `${Math.max(11, Math.round(this.unit * 0.022))}px`,
      color: "#ffffff",
      stroke: "#2a6994",
      strokeThickness: 4,
    });
    this.ghostTag.setOrigin(0.5, 1);
    this.ghostTag.setVisible(false);

    this.frontTint = this.add.rectangle(this.W / 2, this.H / 2, this.W, this.H, 0xffffff, 0);
    this.snow = this.add.graphics();
  };

  private firstOpaqueRow(img: HTMLImageElement): number {
    const w = img.width;
    const h = img.height;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = Math.min(h, 24);
    const ctx = canvas.getContext("2d");
    if (!ctx) return 2;
    ctx.drawImage(img, 0, 0);
    const data = ctx.getImageData(0, 0, w, canvas.height).data;
    for (let y = 0; y < canvas.height; y += 1) {
      let n = 0;
      for (let x = 0; x < w; x += 8) {
        const a = data[(y * w + x) * 4 + 3] ?? 0;
        if (a > 20) n += 1;
      }
      if (n > w / 32) return y;
    }
    return 2;
  }

  private sizeLofi(key: string) {
    if (!this.lofi) return;
    if (isAnimKey(key)) {
      // Atlas frames: size so the standing figure matches the painted one.
      const h = animDisplayH(this.lofiDisplayH) * this.spriteBoost;
      this.lofiBaseW = (LOFI_ANIM.frameW / LOFI_ANIM.frameH) * h;
      this.lofiBaseH = h;
      this.lofi.setDisplaySize(this.lofiBaseW, h);
      return;
    }
    const tex = this.textures.get(key).getSourceImage() as HTMLImageElement;
    // Every pose shares one canvas, so one height keeps Lofi the same size in all of them.
    const h = this.lofiDisplayH * this.spriteBoost;
    const w = (tex.width / tex.height) * h;
    this.lofiBaseW = w;
    this.lofiBaseH = h;
    this.lofi.setDisplaySize(w, h);
  }

  /** Visual-only squash/stretch; the sprite scales around its feet, the sim body does not. */
  private applySquash(tick: number, on: boolean) {
    if (!this.lofi || this.lofiBaseH <= 0) return;
    const { sx, sy } = on && !this.reduceMotion
      ? squashStretch(tick - this.takeoffTick, tick - this.landTick)
      : { sx: 1, sy: 1 };
    this.lofi.setDisplaySize(this.lofiBaseW * sx, this.lofiBaseH * sy);
  }

  /** Sprite-only pose offsets: walking bob and lean. Hitboxes stay in the sim. */
  private applyPoseMotion(key: string, phase: number) {
    if (!this.lofi) return;
    const walking = key.startsWith("pWalk");
    const bob = walking && !this.reduceMotion ? walkBob(phase) * this.lofiDisplayH * 0.012 : 0;
    const sway = walking && !this.reduceMotion ? Math.sin((phase / 8) * Math.PI * 2) * 1.2 : 0;
    // Tumble back a little after a hit, over real time (the sim stops on the hit tick).
    const hitSpin = key === "pHit" && !this.reduceMotion ? Math.min(16, Math.max(0, this.time.now - this.hitAtMs) / 14) : 0;
    if (this.useRig) {
      // Rig frames carry their own lean, hip bob and sway with the soles on the
      // slope line, so the sprite only takes the hit kick.
      this.lofi.setAngle(-hitSpin);
      return;
    }
    this.lofi.setAngle(POSE_TILT + sway - hitSpin);
    this.lofi.y += bob;
  }

  private showLofi(key: string, ticksSinceTakeoff = 999, ticksSinceLand = 999, phase = 0, tick = 0) {
    if (!this.lofi) return;
    if (this.useRig) {
      const group = poseGroup(key as PoseKey);
      if (group !== this.animGroup || tick < this.animGroupTick) {
        this.animGroup = group;
        this.animGroupTick = tick;
      }
      const a = selectAnim({
        ticksInGroup: tick - this.animGroupTick,
        key: key as PoseKey,
        walkPhase: phase,
        ticksSinceTakeoff,
        ticksSinceLand,
        nowMs: this.time.now,
        msSinceHit: this.time.now - this.hitAtMs,
        reduceMotion: this.reduceMotion,
      });
      const ref = atlasRef(a.group, a.frame);
      const sized = isAnimKey(this.lofi.texture.key);
      if (this.lofi.texture.key !== ref.key) this.lofi.setTexture(ref.key, ref.frame);
      else this.lofi.setFrame(ref.frame, false, false);
      if (!sized) this.sizeLofi(ref.key);
      this.lofi.setOrigin(LOFI_ANIM.originX, LOFI_ANIM.originY);
      if (import.meta.env.DEV) (window as unknown as { __lofiAnim?: string }).__lofiAnim = `${a.group}:${a.frame}`;
      return;
    }
    if (this.lofi.texture.key !== key) {
      this.lofi.setTexture(key);
      this.sizeLofi(key);
    }
    this.lofi.setOrigin(0.5, 1);
  }

  /**
   * Mouse presses jump at once. A touch waits a few frames to see whether it
   * is a swipe down (duck) so a swipe never starts with a jump.
   */
  private onPointerDown = (p: Phaser.Input.Pointer) => {
    if (!this.host) return;
    this.pointerDownY = p.y;
    const touch = (p.event as PointerEvent | undefined)?.pointerType === "touch" || p.wasTouch;
    if (!touch) {
      this.gesture = "jump";
      this.host.onJumpDown();
      return;
    }
    this.gesture = "pending";
    this.gestureTimer?.remove();
    this.gestureTimer = this.time.delayedCall(SWIPE_WINDOW_MS, () => {
      this.gestureTimer = null;
      if (this.gesture !== "pending") return;
      this.gesture = "jump";
      this.host?.onJumpDown();
    });
  };

  private onPointerMove = (p: Phaser.Input.Pointer) => {
    if (!this.host || !p.isDown) return;
    const dy = p.y - this.pointerDownY;
    if (dy <= SWIPE_DY) return;
    if (this.gesture === "pending") {
      this.gestureTimer?.remove();
      this.gestureTimer = null;
      this.gesture = "duck";
      this.host.onDuckDown();
    } else if (this.gesture === "jump") {
      // Swiped down after the jump started: let go of the jump and duck.
      this.host.onJumpUp();
      this.gesture = "duck";
      this.host.onDuckDown();
    }
  };

  private onPointerUp = () => {
    if (!this.host) return;
    this.gestureTimer?.remove();
    this.gestureTimer = null;
    if (this.gesture === "pending") {
      // A quick tap: a short hop.
      this.host.onJumpDown();
      this.host.onJumpUp();
    } else if (this.gesture === "jump") {
      this.host.onJumpUp();
    } else if (this.gesture === "duck") {
      this.host.onDuckUp();
    }
    this.gesture = "idle";
  };

  paintPreview(nowMs: number) {
    if (!this.world || !this.lofi || !this.trail) {
      this.layout();
      if (!this.world || !this.lofi || !this.trail) return;
    }
    const t = nowMs / 16.66;
    const x = t * 12;
    const phase = walkPhase(x, 12);
    const key = this.reduceMotion ? "pIdle" : selectPose({
      alive: true,
      ducking: false,
      airborne: false,
      rising: false,
      vmag: 0,
      holdTicks: 0,
      holdMax: 14,
      ticksSinceTakeoff: 999,
      ticksSinceLand: 999,
      ticksSinceStart: 999,
      walkPhase: phase,
      reduceMotion: false,
    });
    this.showLofi(key, 999, 999, phase);
    this.lofi.setDisplaySize(this.lofiBaseW, this.lofiBaseH);
    const y = footY(this.groundY, 0, this.scaleU, POSE_FOOT_SINK);
    this.lofi.setPosition(0, y);
    this.applyPoseMotion(key, phase);
    if (this.slope) this.slope.y = this.trailY;
    this.scroll(x);
    this.beginWorld();
    if (this.ghostImg) this.ghostImg.setVisible(false);
    this.ghostTag?.setVisible(false);
    const dummy: Params = { lofiW: 120, owlW: 90, flakeSize: 40 } as Params;
    // Keep the preview props in the open sky, clear of the score and the leaderboard button.
    this.drawSnowball(this.sx(x + 360, x), 80 * this.scaleU, x, 80, 0);
    this.drawOwl(this.sx(x + 560, x), -this.scaleU * 240, t, 120, 80);
    this.drawSnowball(this.sx(x + 700, x), 110 * this.scaleU, x, 110, 70);
    this.drawFlake({ x: x + 460, y: 280, golden: false }, x, dummy);
    this.endWorld();
    this.drawShadow(0, 0);
    this.footOffset = 0;
    this.stepPuffs(x, key, phase, Math.floor(t));
    this.drawPuffs(x, Math.floor(t));
    this.drawSnow(t);
  }

  /**
   * Draw one frame. `lerp` places Lofi and the camera between the previous
   * tick and this one, so motion stays smooth on screens faster than 60 Hz.
   */
  paint(run: PracticeRun, snap: PracticeSnapshot, lerp: Lerp | null = null, ghost: GhostRunner | null = null) {
    if (!this.world || !this.lofi || !this.trail) return;
    const p = run.params;
    const st = run.sim.state;
    const a = lerp && snap.alive ? Math.max(0, Math.min(1, lerp.alpha)) : 1;
    const viewX = lerp && snap.alive ? lerp.prevX + (snap.x - lerp.prevX) * a : snap.x;
    const viewY = lerp && snap.alive ? lerp.prevY + (snap.y - lerp.prevY) * a : snap.y;
    this.footOffset = p.lofiW * 0.3;
    if (snap.tick < this.lastTick) {
      // New run: reset the visual-only timers.
      this.puffList = [];
      this.takeoffTick = -100;
      this.landTick = -100;
      this.wasAirborne = false;
      this.wasAlive = true;
      this.phase = 0;
      this.phaseX = viewX;
      this.ghostPhase = 0;
      this.ghostPhaseX = 0;
    }
    if (snap.tick > this.lastTick && this.lastTick >= 0) {
      const v = (snap.x - this.lastX) / (snap.tick - this.lastTick);
      if (v > 0 && v < 200) this.speed += (v - this.speed) * 0.2;
    }
    this.lastTick = snap.tick;
    this.lastX = snap.x;
    const landed = this.wasAirborne && !snap.airborne && snap.alive;
    if (landed) {
      this.landTick = snap.tick;
      this.burst(snap.x, snap.tick, 7, 1.4);
    }
    if (!this.wasAirborne && snap.airborne) {
      this.takeoffTick = snap.tick;
      this.burst(snap.x, snap.tick, 3, 0.8);
    }
    this.wasAirborne = snap.airborne;
    if (this.wasAlive && !snap.alive) {
      this.hitAtMs = this.time.now;
      if (!this.reduceMotion) {
        this.cameras.main.shake(180, 0.008);
        this.cameras.main.flash(110, 255, 236, 236);
      }
      this.lofi.setTintFill(0xffffff);
      this.time.delayedCall(70, () => this.lofi?.clearTint());
      this.burst(snap.x, snap.tick, 6, 1.2);
    }
    this.wasAlive = snap.alive;

    this.phase = advanceWalkPhase(this.phase, viewX - this.phaseX, this.speed);
    this.phaseX = viewX;
    const phase = this.phase;
    const key = this.poseFor(st, p, phase, snap.tick - this.takeoffTick, snap.tick - this.landTick);
    this.showLofi(key, snap.tick - this.takeoffTick, snap.tick - this.landTick, phase, snap.tick);
    // Dev-only: lets headless captures confirm which pose is on screen.
    if (import.meta.env.DEV) (window as unknown as { __lofiPose?: string }).__lofiPose = key;
    this.applySquash(snap.tick, snap.alive && !snap.ducking);
    const feet = footY(this.groundY, viewY, this.scaleU, POSE_FOOT_SINK);
    const localX = (p.lofiW / 2) * this.scaleU;
    this.lofi.setPosition(localX, feet);
    this.applyPoseMotion(key, phase);
    if (this.slope) {
      const headY = headScreenY(this.lofiLeft, this.trailY, localX, feet, this.lofiDisplayH * this.spriteBoost, SLOPE_DEG);
      this.slope.y = this.trailY + keepHeadClear(headY, hudHeadroom(this.W, this.H));
    }
    this.scroll(viewX);
    this.beginWorld();
    const camX = viewX;
    const start = Math.max(0, run.sim.state.entry - 2);
    let drawn = 0;
    for (let i = start; i < start + 40 && drawn < MAX_DRAWN_ENTRIES; i += 1) {
      const entry = run.sim.course.entry(i);
      const ox = this.sx(entry.obstacle.x, camX);
      if (ox > this.W + 420) break;
      if (ox > -420) {
        this.drawEntry(entry, camX, p, snap.tick);
        drawn += 1;
      }
    }
    if (run.sim.state.flake) this.drawFlake(run.sim.state.flake, camX, p);
    this.endWorld();
    this.drawGhost(ghost, camX, p);
    this.drawShadow((p.lofiW / 2) * this.scaleU, snap.airborne ? viewY : 0);
    if (snap.alive && !snap.airborne && !snap.ducking) this.stepPuffs(snap.x, key, phase, snap.tick);
    this.drawPuffs(camX, snap.tick);
    this.drawSnow(snap.tick);
  }

  /** Visual reactions to run events. Sound and HUD pops are handled in React. */
  react(events: readonly RunEvent[], tick: number, worldX: number) {
    for (const e of events) {
      if (e.type === "nearMiss") {
        if (!this.reduceMotion && tick !== this.lastShakeTick) {
          this.lastShakeTick = tick;
          this.cameras.main.shake(90, 0.003 + 0.0012 * e.combo);
        }
        this.burst(worldX, tick, 3 + Math.min(4, e.combo), 1 + 0.15 * e.combo, 0xfff3b0);
      } else if (e.type === "flake" && e.golden) {
        this.burst(worldX, tick, 10, 1.6, GOLD);
        if (!this.reduceMotion) this.cameras.main.flash(140, 255, 236, 170);
      } else if (e.type === "flake") {
        this.burst(worldX, tick, 4, 0.9, 0xe8f6ff);
      } else if (e.type === "milestone") {
        if (!this.reduceMotion) this.cameras.main.flash(120, 255, 255, 255);
      }
    }
  }

  /** Lofi's head position as a fraction of the stage, for HUD pops. */
  lofiAnchor(): { x: number; y: number } {
    if (!this.lofi) return { x: 0.3, y: 0.4 };
    const b = this.lofi.getBounds();
    return { x: b.centerX / this.W, y: Math.max(0.08, b.top / this.H) };
  }

  /** The pose key for a sim state, shared by Lofi and the ghost. */
  private poseFor(s: PracticeRun["sim"]["state"], p: Params, phase: number, ticksSinceTakeoff: number, ticksSinceLand: number) {
    return selectPose({
      alive: s.alive,
      ducking: s.ducking,
      airborne: s.airborne,
      rising: s.rising,
      vmag: s.vmag,
      holdTicks: s.holdTicks,
      holdMax: p.holdMax,
      ticksSinceTakeoff,
      ticksSinceLand,
      ticksSinceStart: s.tick,
      walkPhase: phase,
      reduceMotion: this.reduceMotion,
    });
  }

  private drawGhost(ghost: GhostRunner | null, camX: number, p: Params) {
    const img = this.ghostImg;
    const tag = this.ghostTag;
    if (!img || !tag) return;
    if (!ghost) {
      img.setVisible(false);
      tag.setVisible(false);
      return;
    }
    const gs = ghost.sim.state;
    const gx = this.sx(gs.x + p.lofiW / 2, camX);
    if (gx < -200 || gx > this.W + 200) {
      img.setVisible(false);
      tag.setVisible(false);
      return;
    }
    this.ghostPhase = advanceWalkPhase(this.ghostPhase, gs.x - this.ghostPhaseX, this.speed);
    this.ghostPhaseX = gs.x;
    const phase = this.ghostPhase;
    const key = this.poseFor(gs, p, phase, 999, 999);
    if (this.useRig) {
      const anim = selectAnim({
        ticksInGroup: 999,
        key: key as PoseKey,
        walkPhase: phase,
        ticksSinceTakeoff: 999,
        ticksSinceLand: 999,
        nowMs: this.time.now,
        msSinceHit: 999_999,
        reduceMotion: this.reduceMotion,
      });
      const ref = atlasRef(anim.group, anim.frame);
      img.setTexture(ref.key, ref.frame);
      img.setOrigin(LOFI_ANIM.originX, LOFI_ANIM.originY);
      img.setAngle(0);
    } else {
      if (img.texture.key !== key) img.setTexture(key);
      img.setOrigin(0.5, 1);
      img.setAngle(POSE_TILT);
    }
    const h = this.useRig ? animDisplayH(this.lofiDisplayH) * this.spriteBoost : this.lofiDisplayH * this.spriteBoost;
    const frame = img.frame;
    img.setDisplaySize((frame.width / Math.max(1, frame.height)) * h, h);
    const feet = footY(this.groundY, gs.y, this.scaleU, POSE_FOOT_SINK);
    img.setPosition(gx, feet);
    img.setVisible(true);
    // The tag lives outside the tilted container, so place it in screen space.
    const local = this.tagPoint.set(gx, feet - h * 1.02);
    const m = this.slope?.getWorldTransformMatrix();
    if (m) {
      m.transformPoint(local.x, local.y, local);
      tag.setPosition(local.x, local.y);
      tag.setVisible(true);
      tag.setText(gs.alive ? this.ghostLabel : `${this.ghostLabel} ✕`);
    }
  }

  /** Start a frame of world drawing: every pooled object is free again. */
  private beginWorld() {
    this.ballsUsed = 0;
    this.owlsUsed = 0;
    this.flakesUsed = 0;
    this.ground?.clear();
  }

  /** Hide the pooled objects this frame did not use. */
  private endWorld() {
    for (let i = this.ballsUsed; i < this.ballPool.length; i += 1) this.ballPool[i]!.setVisible(false);
    for (let i = this.owlsUsed; i < this.owlPool.length; i += 1) this.owlPool[i]!.setVisible(false);
    for (let i = this.flakesUsed; i < this.flakePool.length; i += 1) this.flakePool[i]!.setVisible(false);
  }

  private pooled(pool: Phaser.GameObjects.Image[], used: number, key: string): Phaser.GameObjects.Image {
    let img = pool[used];
    if (!img) {
      img = this.add.image(0, 0, key);
      pool.push(img);
      this.world?.add(img);
    } else if (img.texture.key !== key) {
      img.setTexture(key);
    }
    img.setVisible(true);
    return img;
  }

  private scroll(worldX: number) {
    if (this.far) {
      this.far.tilePositionX = worldX * 0.08;
      // No vertical drift: it wrapped the tile and cut the mountains into bands at altitude.
      this.far.tilePositionY = 0;
    }
    if (this.mid) {
      this.mid.tilePositionX = worldX * 0.22;
      this.mid.tilePositionY = 0;
    }
    const sky = atmosphereAt(worldX / 100);
    this.skyTint?.setFillStyle(sky.color, sky.alpha);
    this.frontTint?.setFillStyle(sky.color, sky.alpha * FRONT_TINT);
    // 1:1 with obstacle motion so Lofi does not slide over the snow.
    if (this.trail) this.trail.tilePositionX = worldX * this.scaleU;
  }

  private drawShadow(x: number, simHeight: number) {
    if (!this.shadow) return;
    this.shadow.clear();
    const lift = Math.max(0, simHeight);
    const scale = Math.max(0.25, 1 - lift / 400);
    const alpha = 0.28 * scale;
    this.shadow.fillStyle(0x1a3a5c, alpha);
    this.shadow.fillEllipse(x, this.groundY + 3, 54 * scale, 14 * scale);
  }

  /** Kick up a little snow when a foot plants (walk frames 1 and 5). */
  private stepPuffs(worldX: number, key: string, phase: number, tick: number) {
    if (this.reduceMotion || !key.startsWith("pWalk")) return;
    const frame = Math.floor(phase);
    if (frame === this.lastStepFrame) return;
    this.lastStepFrame = frame;
    if (frame === 0 || frame === 4) this.burst(worldX, tick, 2, 0.6);
  }

  private burst(worldX: number, tick: number, n: number, power: number, color = 0xffffff) {
    if (this.reduceMotion) return;
    const cap = this.W < 600 ? MAX_PUFFS_PHONE : MAX_PUFFS;
    for (let i = 0; i < n; i += 1) {
      // Deterministic spread (no Math.random) so frames and tests stay stable.
      const k = (tick * 7 + i * 13) % 17;
      this.puffList.push({
        x: worldX + this.footOffset + (k - 8) * 2,
        born: tick,
        life: 14 + (k % 6),
        size: (2.2 + (k % 4) * 0.8) * power,
        dx: ((k % 9) - 4) * 0.35 * power,
        dy: (0.9 + (k % 5) * 0.25) * power,
        color,
      });
    }
    if (this.puffList.length > cap) this.puffList.splice(0, this.puffList.length - cap);
  }

  private drawPuffs(camX: number, tick: number) {
    if (!this.puffs) return;
    this.puffs.clear();
    if (this.reduceMotion) return;
    const scale = Math.max(0.6, this.lofiDisplayH / 240);
    const footX = 0;
    this.puffList = this.puffList.filter((f) => tick - f.born < f.life && tick >= f.born);
    for (const f of this.puffList) {
      const age = tick - f.born;
      const k = age / f.life;
      const x = this.sx(f.x, camX) + footX + f.dx * age * scale;
      const y = this.groundY - (f.dy * age - 0.06 * age * age) * scale - 2;
      this.puffs.fillStyle(f.color, 0.85 * (1 - k));
      this.puffs.fillCircle(x, Math.min(this.groundY, y), f.size * scale * (0.7 + k * 0.8));
    }
  }

  /** Light falling snow, drifting downhill with a gentle sway. Capped for phones. */
  private drawSnow(t: number) {
    if (!this.snow) return;
    this.snow.clear();
    const dots = this.W < 600 ? 26 : 50;
    const motion = this.reduceMotion ? 0 : 1;
    for (let i = 0; i < dots; i += 1) {
      const fall = 0.9 + (i % 4) * 0.35;
      const sway = Math.sin(t * 0.03 + i * 1.7) * 10 * motion;
      const x = ((i * 97 - t * 0.9 * motion * fall + 100000) % (this.W + 40)) - 20 + sway;
      const ySnow = ((i * 53 + t * fall * motion) % (this.H + 40)) - 20;
      this.snow.fillStyle(0xffffff, i % 3 === 0 ? 0.95 : 0.7);
      this.snow.fillCircle(x, ySnow, i % 5 === 0 ? 3 : i % 2 === 0 ? 2 : 1.5);
    }
  }

  private drawEntry(entry: Entry, camX: number, p: Params, tick: number) {
    this.drawObstacle(entry.obstacle, camX, p, tick);
    if (entry.flake) this.drawFlake(entry.flake, camX, p);
  }

  private drawObstacle(o: Obstacle, camX: number, p: Params, tick: number) {
    if (!this.world) return;
    const x = this.sx(o.x + o.w / 2, camX);
    if (x < -420 || x > this.W + 420) return;
    if (o.kind === KIND.SPIKES || o.kind === KIND.BOULDER || o.kind === KIND.CREVASSE) {
      // 1:1 with the sim hitbox: the ball is as wide as its box, resting on the snow.
      const sizeUnits = Math.max(o.w, o.yTop);
      this.drawSnowball(x, sizeUnits * this.scaleU, camX, sizeUnits, o.x);
      return;
    }
    // Owls sit in their sim box. A little padding keeps the wings readable
    // without turning the picture into a much bigger collision.
    const top = this.groundY - o.yTop * this.scaleU;
    const bottom = this.groundY - o.yBottom * this.scaleU;
    const cy = (top + bottom) / 2;
    this.drawOwl(x, cy, tick, o.w * this.scaleU * 1.2, Math.max(24, (o.yTop - o.yBottom) * this.scaleU * 1.15));
  }

  private drawSnowball(cx: number, diameter: number, distance: number, sizeUnits: number, seed: number) {
    if (!this.world || !this.textures.exists("snowball")) return;
    const s = Math.max(8, diameter);
    // Origin at the contact point: the lowest point of the ball is on the snow line.
    const contactY = this.groundY + BALL_SINK;
    const cy = snowballCenterY(this.groundY, s, BALL_SINK);
    const gfx = this.ground;
    if (!gfx) return;
    // Shadow sits on the snow, nudged downslope (left, away from the light).
    gfx.fillStyle(0x1a3a5c, 0.3);
    gfx.fillEllipse(cx - s * 0.1, contactY + 1, s * 0.85, Math.max(8, s * 0.16));
    // Short snow trail behind the ball (upslope, to the right).
    gfx.fillStyle(0xffffff, 0.75);
    for (let i = 0; i < 4; i += 1) {
      gfx.fillCircle(cx + s * 0.42 + i * 9, contactY - 3 - (i % 2) * 4, Math.max(1.5, 3.2 - i * 0.4));
    }
    const img = this.pooled(this.ballPool, this.ballsUsed++, "snowball");
    img.setPosition(cx, cy);
    img.setOrigin(0.5, 0.5);
    img.setDisplaySize(s, s);
    // Rolling without slipping: angular speed = ground speed / radius.
    img.setAngle(this.reduceMotion ? 0 : rollDegrees(distance, sizeUnits / 2) + (seed % 360));
  }

  private drawOwl(cx: number, cy: number, t: number, width: number, height: number) {
    if (!this.world) return;
    const frames = ["owl", "owlFlap", "owlFlapUp"] as const;
    const frame = this.reduceMotion ? 0 : Math.floor(t / 5) % frames.length;
    let key: string = frames[frame] ?? "owl";
    if (!this.textures.exists(key)) key = "owl";
    const img = this.pooled(this.owlPool, this.owlsUsed++, key);
    img.setPosition(cx, cy);
    img.setOrigin(0.5, 0.5);
    img.setDisplaySize(Math.max(24, width), Math.max(24, height));
  }

  private drawFlake(f: Flake, camX: number, p: Params) {
    if (!this.world) return;
    const key = f.golden ? "flakeGold" : "flake";
    const img = this.pooled(this.flakePool, this.flakesUsed++, key);
    img.setPosition(this.sx(f.x, camX), this.groundY - f.y * this.scaleU);
    const size = Math.max(22, p.flakeSize * this.scaleU * 1.3);
    img.setDisplaySize(size, size);
  }

  private sx(worldX: number, camX: number): number {
    return slopeLocalX(worldX, camX, this.scaleU);
  }
}
