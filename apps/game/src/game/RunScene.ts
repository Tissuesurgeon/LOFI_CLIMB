/**
 * Phaser scene for a practice climb. The sim stays in practice.ts;
 * this scene plants Lofi on the sloped trail and draws obstacles
 * that travel down the slope toward him.
 */
import Phaser from "phaser";
import { KIND, speedAt, type Entry, type Flake, type Obstacle, type Params } from "@lofi/sim";
import type { PracticeRun, PracticeSnapshot } from "./practice.js";
import type { GhostRunner } from "./ghost.js";
import type { RunEvent } from "./runEvents.js";
import {
  SLOPE_DEG,
  SIM_LOFI_H,
  footY,
  headScreenY,
  hudHeadroom,
  jumpDrift,
  jumpFollow,
  jumpPeak,
  layoutUnit,
  rollDegrees,
  snowballCenterY,
  snowSurfaceOffset,
  slopeLocalX,
  phoneView,
  squashStretch,
  worldScale,
} from "./climbView.js";
import { CAMERA_FOLLOW, CRASH, CRASH_MS, HARD_LANDING, LOOK_AHEAD, Spring, crashAt, landingWeight, ballChunks, snowArc, speedShare } from "./feel.js";
import { newStride, stepStride, type Stride } from "./gait.js";
import { POSE_FILES, isHighJump, landingTicks, posePath, selectPose, walkBob, walkPhase, type PoseKey } from "./poses.js";
import { LOFI_HEAD, LOFI_LIDS } from "./lofiHead.js";
import { DUCK_IN_TICKS, DUCK_OUT_TICKS, LOFI_ANIM, animDisplayH, atlasFrame, atlasRef, blinkAt, isAnimKey, poseGroup, selectAnim, type AnimGroup, type AnimInput } from "./blenderAnim.js";
import { atmosphereAt, BLEND_M, PHASE_M, PHASES, phaseShare, type PhaseName } from "./atmosphere.js";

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
  far: "art/runner/world/far.webp",
  mid: "art/runner/world/mid.webp",
  trail: "art/runner/world/trail.webp",
  stars: "art/runner/world/stars.webp",
  moon: "art/runner/world/moon.webp",
  ballA: "art/runner/world/ball-a.webp",
  ballB: "art/runner/world/ball-b.webp",
  ballC: "art/runner/world/ball-c.webp",
  ballLight: "art/runner/world/ball-light.webp",
  ballPlow: "art/runner/world/ball-plow.webp",
  flake: "art/runner/flake.webp",
  star: "art/runner/world/star.webp",
} as const;
const BALLS = ["ballA", "ballB", "ballC"] as const;
/** The owl's flap (art-src/world/build.py): the origin is the middle of its head and chest. */
const OWL = { key: "owlFly", path: "art/runner/world/owl-flap.webp", w: 557, h: 480, frames: 8, ticks: 3, originX: 0.4838, originY: 0.6163, bodyFrac: 0.3806 };
const CLOUDS = { key: "clouds", path: "art/runner/world/clouds.webp", w: 300, h: 110 };
/** x (share of the width), y (share of the height), size, drift speed. */
const CLOUD_SPOTS = [
  [0.08, 0.2, 0.9, 1],
  [0.36, 0.1, 0.62, 0.7],
  [0.62, 0.25, 1.1, 1.2],
  [0.88, 0.13, 0.75, 0.85],
] as const;
/** Painted height (px of the 720 px original) of the mountain cut-outs, and how much each scrolls. */
const RANGES = [
  { base: "far", h: 470, lift: 0.1, scroll: 0.08 },
  { base: "mid", h: 520, lift: -0.03, scroll: 0.22 },
] as const;
type RangeBase = (typeof RANGES)[number]["base"];
/** Snow thrown up, footprints and ball shards get a blue edge, or white on white would vanish. */
const SNOW_EDGE = 0x8fb4dd;
const MAX_PRINTS = 28;
const PRINT_TICKS = 260;

/** A dent in the snow, fixed to the trail. */
interface Print {
  x: number;
  y: number;
  w: number;
  born: number;
}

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
/** The glow behind Lofi while the ice star's power is on, and when it starts to blink (ticks left). */
const POWER_GLOW = "powerGlow";
const POWER_WARN_TICKS = 180;
/** Three blinks a second: quick enough to notice, slow enough to be safe to watch. */
const POWER_BLINK_TICKS = 20;
const SPARKS = 7;
/** How much harder a smashed ball flies apart than one that stopped him. */
const SMASH_POWER = 1.7;

/** Where to draw Lofi between two sim ticks. */
export interface Lerp {
  prevX: number;
  prevY: number;
  alpha: number;
}

export interface RunSceneHost {
  /** How much of the art has loaded, 0 to 1. */
  onArt(loaded: number): void;
  /** The art is in and painted: a run can start. */
  onReady(): void;
  onJumpDown(): void;
  onJumpUp(): void;
  onDuckDown(): void;
  onDuckUp(): void;
}

export class RunScene extends Phaser.Scene {
  private host: RunSceneHost | null = null;
  /** Two of each sky layer: the phase on screen, and the one fading in over it. */
  private skies: Phaser.GameObjects.Image[] = [];
  private ranges: { base: RangeBase; scroll: number; tileW: number; layers: Phaser.GameObjects.Image[][] }[] = [];
  private stars: Phaser.GameObjects.Image | null = null;
  private moon: Phaser.GameObjects.Image | null = null;
  private clouds: Phaser.GameObjects.Image[] = [];
  private prints: Phaser.GameObjects.Graphics | null = null;
  private printList: Print[] = [];
  private trail: Phaser.GameObjects.TileSprite | null = null;
  private slope: Phaser.GameObjects.Container | null = null;
  private world: Phaser.GameObjects.Container | null = null;
  private lofi: Phaser.GameObjects.Image | null = null;
  /** Lids drawn over Lofi's eyes for a random blink (rig frames only). */
  private lids: Phaser.GameObjects.Image | null = null;
  /** Atlas frame on screen, for the lids (-1 when the painted poses are used). */
  private animIndex = -1;
  private shadow: Phaser.GameObjects.Graphics | null = null;
  private puffs: Phaser.GameObjects.Graphics | null = null;
  private snow: Phaser.GameObjects.Graphics | null = null;
  /** Light time-of-day wash over the trail and Lofi. */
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
  private lightPool: Phaser.GameObjects.Image[] = [];
  private plowPool: Phaser.GameObjects.Image[] = [];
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
  /** Visual-only duck timing: when the knuckle-run began and ended. */
  private duckTick = -100;
  private unduckTick = -100;
  private wasDucking = false;
  private wasAlive = true;
  private puffList: Puff[] = [];
  private lastStepFrame = -1;
  private lastTick = -1;
  private lastX = 0;
  private speed = 12;
  /** Walk-cycle phases kept between frames (Lofi and the ghost), and the x they were last moved at. */
  private stride: Stride = newStride();
  private phaseX = 0;
  private strideTick = 0;
  private ghostStride: Stride = newStride();
  private ghostPhaseX = 0;
  /** Lofi's fall speed on the last airborne tick, and the weight (0..1) of the landing it made. */
  private fallSpeed = 0;
  private landWeight = 0;
  /** Camera springs in px: height followed on jumps, and Lofi's place across the screen. */
  private readonly camY = new Spring(11);
  private readonly camX = new Spring(3.2);
  private lastPaintMs = 0;
  /** How far the crash has got: 0 none, 1 thrown, 2 hit the snow, 3 came down again. */
  private crashStep = 0;
  /** x of the obstacle that ended the run, or -1. */
  private hitX = -1;
  private hitAtMs = 0;
  /** x of each snowball smashed this run, and when. */
  private smashed = new Map<number, number>();
  /** x of each snowflake or star picked up this run, so it is gone from the trail behind him. */
  private takenFlakes = new Set<number>();
  private flakesSeen = 0;
  private glow: Phaser.GameObjects.Image | null = null;
  private sparks: Phaser.GameObjects.Graphics | null = null;
  /** Blender atlas loaded; otherwise the painted poses are shown (fallback). */
  private useRig = false;
  /** The atlas group on screen and the sim tick it started, so air poses play through in order. */
  private animGroup: AnimGroup | null = null;
  private animGroupTick = 0;
  /** The app may ask for a picture before the art has loaded; nothing is laid out until it has. */
  private ready = false;

  constructor() {
    super("run");
  }

  preload() {
    this.load.on("progress", (loaded: number) => this.host?.onArt(loaded));
    Object.entries(ART).forEach(([key, path]) => this.load.image(key, path));
    (Object.keys(POSE_FILES) as PoseKey[]).forEach((key) => this.load.image(key, posePath(key)));
    LOFI_ANIM.sheets.forEach((s) =>
      this.load.spritesheet(s.key, s.path, { frameWidth: LOFI_ANIM.frameW, frameHeight: LOFI_ANIM.frameH }),
    );
    this.load.image(LOFI_LIDS.key, LOFI_LIDS.path);
    PHASES.forEach((p) => this.load.image(`sky-${p.name}`, `art/runner/world/sky-${p.name}.webp`));
    this.load.spritesheet(OWL.key, OWL.path, { frameWidth: OWL.w, frameHeight: OWL.h });
    this.load.spritesheet(CLOUDS.key, CLOUDS.path, { frameWidth: CLOUDS.w, frameHeight: CLOUDS.h });
  }

  create() {
    this.ready = true;
    // Phaser recycles canvases, including the screen of a destroyed game (React
    // mounts twice in development). That one is opaque, so any art drawn on it
    // would get a black background: drop the leftovers instead.
    const pool = (Phaser.Display.Canvas.CanvasPool as unknown as { pool: { parent: unknown }[] }).pool;
    for (let i = pool.length - 1; i >= 0; i -= 1) if (!pool[i]!.parent) pool.splice(i, 1);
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
    this.host?.onReady();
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
    if (this.ready) host.onReady();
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
    if (!this.ready) return;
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
    for (const o of [...this.skies, ...this.clouds, ...this.ranges.flatMap((g) => g.layers.flat())]) o.destroy();
    this.stars?.destroy();
    this.moon?.destroy();
    this.frontTint?.destroy();
    this.frontTint = null;
    this.slope?.destroy(true);
    this.snow?.destroy();
    this.trail = null;
    this.world = null;
    this.lofi = null;
    this.lids = null;
    this.glow = null;
    this.sparks = null;
    this.shadow = null;
    this.puffs = null;
    this.snow = null;
    this.slope = null;
    this.ground = null;
    this.ballPool = [];
    this.owlPool = [];
    this.lightPool = [];
    this.plowPool = [];
    this.flakePool = [];
    this.ghostImg = null;
    this.ghostTag?.destroy();
    this.ghostTag = null;

    this.skies = [0, 1].map(() => this.add.image(this.W / 2, this.H / 2, "sky-day").setDisplaySize(this.W + 4, this.H + 4));
    this.stars = this.add.image(this.W / 2, 0, "stars").setOrigin(0.5, 0);
    this.stars.setDisplaySize(Math.max(this.W, this.H * 1.2), this.H * 0.62);
    const moonSize = this.unit * 0.42;
    this.moon = this.add.image(this.W * 0.72, this.H * 0.24, "moon").setDisplaySize(moonSize, moonSize);
    this.clouds = CLOUD_SPOTS.map((spot, i) => {
      const w = this.unit * 0.42 * spot[2];
      return this.add.image(0, this.H * spot[1], CLOUDS.key, i % 3).setDisplaySize(w, (w * CLOUDS.h) / CLOUDS.w);
    });
    // Mirror-wrapped cut-outs, so the left and right edges meet. They sit at the
    // bottom, a little past the screen edge, so the feet reach the snow.
    // Copies laid side by side, so a change of phase only swaps an image (a TileSprite repaints its whole canvas as it scrolls).
    this.ranges = RANGES.map((g) => {
      const key = this.rangeTexture(g.base, "day");
      const scale = (this.H + 80) / 720;
      const src = this.textures.get(key).getSourceImage() as HTMLCanvasElement;
      const tileW = Math.round(src.width * scale);
      const copies = Math.ceil(this.W / tileW) + 1;
      const y = this.H + 40 - g.lift * this.H;
      const layers = [0, 1].map(() =>
        Array.from({ length: copies }, () => this.add.image(0, y, key).setOrigin(0, 1).setDisplaySize(tileW + 1, g.h * scale)),
      );
      return { base: g.base, scroll: g.scroll, tileW, layers };
    });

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

    this.prints = this.add.graphics();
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

    this.glow = this.add.image(0, 0, this.glowTexture()).setVisible(false);
    this.sparks = this.add.graphics();
    this.lofi = this.add.image(0, this.groundY + POSE_FOOT_SINK, "pIdle");
    this.lofi.setOrigin(0.5, 1);
    this.sizeLofi("pIdle");
    this.lids = this.add.image(0, 0, this.textures.exists(LOFI_LIDS.key) ? LOFI_LIDS.key : "pIdle");
    this.lids.setOrigin(LOFI_LIDS.originX, LOFI_LIDS.originY);
    this.lids.setVisible(false);
    this.slope.add([this.trail, this.glow, this.prints, this.shadow, this.puffs, this.world, this.ghostImg, this.lofi, this.lids, this.sparks]);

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

  /**
   * A mountain range in the light of one time of day: the cut-out multiplied
   * by the phase's light, with its haze rising from the foot. Made once when
   * first needed and dropped when the phase is over (the canvas renderer has
   * no tint, and a colour wash would cover the sky and stars too).
   */
  private rangeTexture(base: RangeBase, name: PhaseName): string {
    const key = `${base}-${name}`;
    if (this.textures.exists(key)) return key;
    const src = this.textures.get(base).getSourceImage() as HTMLImageElement;
    const tex = this.textures.createCanvas(key, src.width, src.height);
    if (!tex) return base;
    const phase = PHASES.find((p) => p.name === name)!;
    const ctx = tex.getContext();
    ctx.drawImage(src, 0, 0);
    ctx.globalCompositeOperation = "multiply";
    ctx.fillStyle = phase.light;
    ctx.fillRect(0, 0, src.width, src.height);
    ctx.globalCompositeOperation = "destination-in";
    ctx.drawImage(src, 0, 0);
    ctx.globalCompositeOperation = "source-atop";
    const haze = ctx.createLinearGradient(0, 0, 0, src.height);
    haze.addColorStop(base === "far" ? 0 : 0.25, `${phase.haze}00`);
    haze.addColorStop(1, phase.haze);
    ctx.globalAlpha = phase.hazeAlpha * (base === "far" ? 1 : 0.7);
    ctx.fillStyle = haze;
    ctx.fillRect(0, 0, src.width, src.height);
    tex.refresh();
    return key;
  }

  /** Sky, stars, clouds and mountains for this distance, each at its own scroll speed. */
  private paintSky(worldX: number) {
    const m = worldX / 100;
    const sky = atmosphereAt(m);
    const names = [sky.from, sky.to] as const;
    const fades = [1, sky.blend] as const;
    this.skies.forEach((img, i) => {
      img.setVisible(fades[i]! > 0);
      if (img.texture.key !== `sky-${names[i]}`) img.setTexture(`sky-${names[i]}`).setDisplaySize(this.W + 4, this.H + 4);
      img.setAlpha(fades[i]!);
    });
    const night = phaseShare(sky, "night");
    this.stars?.setVisible(night > 0).setAlpha(night);
    this.moon?.setVisible(night > 0).setAlpha(night);
    // The moon crosses slowly over the whole night.
    if (this.moon && night > 0) this.moon.x = this.W * (0.8 - 0.25 * ((m % PHASE_M) / PHASE_M));
    const cloud = 0.95 - 0.7 * night - 0.35 * phaseShare(sky, "blizzard");
    const drift = this.reduceMotion ? 0 : this.time.now * 0.004;
    this.clouds.forEach((img, i) => {
      const [x, , size, speed] = CLOUD_SPOTS[i]!;
      const span = this.W + this.unit * 0.6;
      const at = x * span - (worldX * this.scaleU * 0.03 + drift) * speed * size;
      img.x = (((at % span) + span) % span) - this.unit * 0.3;
      img.setAlpha(cloud);
    });
    // Paint the next phase's mountains well before they fade in, a range at a time.
    const left = PHASE_M - BLEND_M - (m % PHASE_M);
    if (left < 60) this.rangeTexture("far", sky.to);
    if (left < 40) this.rangeTexture("mid", sky.to);
    for (const g of this.ranges) {
      const offset = (((worldX * g.scroll) % g.tileW) + g.tileW) % g.tileW;
      g.layers.forEach((copies, i) => {
        const key = fades[i]! > 0 ? this.rangeTexture(g.base, names[i]!) : null;
        copies.forEach((img, n) => {
          const x = n * g.tileW - offset;
          img.setVisible(key !== null && x < this.W);
          if (!key) return;
          if (img.texture.key !== key) img.setTexture(key);
          img.setAlpha(fades[i]!);
          img.x = x;
        });
      });
      for (const p of PHASES) {
        const key = `${g.base}-${p.name}`;
        const used = names.includes(p.name) || g.layers.some((copies) => copies.some((img) => img.texture.key === key));
        if (!used && this.textures.exists(key)) this.textures.remove(key);
      }
    }
    this.frontTint?.setFillStyle(sky.color, sky.alpha * FRONT_TINT);
  }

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
      ? squashStretch(tick - this.takeoffTick, tick - this.landTick, this.landWeight)
      : { sx: 1, sy: 1 };
    this.lofi.setDisplaySize(this.lofiBaseW * sx, this.lofiBaseH * sy);
  }

  /**
   * The random blink: lids on the current atlas frame's eyes, following the
   * head through the sprite's origin, size and angle. Visual only.
   */
  private placeLids(alive: boolean) {
    const lids = this.lids;
    const lofi = this.lofi;
    if (!lids || !lofi) return;
    const head = this.animIndex >= 0 ? LOFI_HEAD[this.animIndex] : undefined;
    if (!head || !alive || !head[5] || this.reduceMotion || !this.textures.exists(LOFI_LIDS.key) || !blinkAt(this.time.now)) {
      lids.setVisible(false);
      return;
    }
    const [hx, hy, ang, hsx, hsy] = head;
    const kx = lofi.displayWidth / LOFI_ANIM.frameW;
    const ky = lofi.displayHeight / LOFI_ANIM.frameH;
    const dx = (hx - lofi.originX * LOFI_ANIM.frameW) * kx;
    const dy = (LOFI_ANIM.frameH - hy - lofi.originY * LOFI_ANIM.frameH) * ky;
    const c = Math.cos(lofi.rotation);
    const s = Math.sin(lofi.rotation);
    lids.setPosition(lofi.x + dx * c - dy * s, lofi.y + dx * s + dy * c);
    // Rig angles are CCW with y up; Phaser's are clockwise with y down.
    lids.setRotation(lofi.rotation - (ang * Math.PI) / 180);
    lids.setDisplaySize(LOFI_LIDS.w * kx * hsx, LOFI_LIDS.h * ky * hsy);
    lids.setVisible(true);
    if (import.meta.env.DEV) (window as unknown as { __lofiBlink?: number }).__lofiBlink = this.time.now;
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
      // slope line, and the crash tumble is drawn too.
      this.lofi.setAngle(0);
      return;
    }
    this.lofi.setAngle(POSE_TILT + sway - hitSpin);
    this.lofi.y += bob;
  }

  private showLofi(key: string, phase: number, tick: number, extra: Partial<AnimInput> = {}) {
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
        ticksSinceTakeoff: 999,
        ticksSinceLand: 999,
        msSinceHit: this.time.now - this.hitAtMs,
        reduceMotion: this.reduceMotion,
        ...extra,
      });
      const ref = atlasRef(a.group, a.frame);
      this.animIndex = atlasFrame(a.group, a.frame);
      const sized = isAnimKey(this.lofi.texture.key);
      if (this.lofi.texture.key !== ref.key) this.lofi.setTexture(ref.key, ref.frame);
      else this.lofi.setFrame(ref.frame, false, false);
      if (!sized) this.sizeLofi(ref.key);
      this.lofi.setOrigin(LOFI_ANIM.originX, LOFI_ANIM.originY);
      if (import.meta.env.DEV) (window as unknown as { __lofiAnim?: string }).__lofiAnim = `${a.group}:${a.frame}`;
      return;
    }
    this.animIndex = -1;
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
    this.showLofi(key, phase, Math.floor(t));
    this.lofi.setDisplaySize(this.lofiBaseW, this.lofiBaseH);
    const y = footY(this.groundY, 0, this.scaleU, POSE_FOOT_SINK);
    this.lofi.setPosition(0, y);
    this.applyPoseMotion(key, phase);
    if (this.slope) this.slope.setPosition(this.lofiLeft, this.trailY);
    this.scroll(x);
    this.beginWorld();
    if (this.ghostImg) this.ghostImg.setVisible(false);
    this.ghostTag?.setVisible(false);
    const dummy: Params = { flakeSize: 40 } as Params;
    // Keep the preview props in the open sky, clear of the score and the leaderboard button.
    this.drawSnowball(this.sx(x + 360, x), 80 * this.scaleU, x, 80, 0);
    this.drawOwl(this.sx(x + 560, x), -this.scaleU * 240, t, 110 * this.scaleU);
    this.drawSnowball(this.sx(x + 700, x), 110 * this.scaleU, x, 110, 70);
    this.drawFlake({ x: x + 460, y: 280, golden: false }, x, dummy);
    this.endWorld();
    this.drawShadow(0, 0);
    this.footOffset = 0;
    this.stepPuffs(x, key, phase, Math.floor(t));
    this.drawPrints(x, Math.floor(t));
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
      this.duckTick = -100;
      this.unduckTick = -100;
      this.wasDucking = false;
      this.wasAirborne = false;
      this.wasAlive = true;
      this.stride = newStride();
      this.phaseX = viewX;
      this.strideTick = 0;
      this.ghostStride = newStride();
      this.ghostPhaseX = 0;
      this.fallSpeed = 0;
      this.landWeight = 0;
      this.crashStep = 0;
      this.hitX = -1;
      this.smashed.clear();
      this.takenFlakes.clear();
      this.flakesSeen = 0;
      this.printList = [];
      this.camX.reset();
      this.camY.reset();
    }
    this.speed = speedAt(snap.x, p);
    this.lastTick = snap.tick;
    this.lastX = viewX;
    const now = this.time.now;
    const dtMs = Math.max(0, Math.min(100, now - this.lastPaintMs));
    this.lastPaintMs = now;
    if (snap.airborne && !st.rising) this.fallSpeed = st.vmag;
    const landed = this.wasAirborne && !snap.airborne && snap.alive;
    if (landed) {
      this.landTick = snap.tick;
      this.landWeight = landingWeight(this.fallSpeed);
      this.fallSpeed = 0;
      this.dent(snap.x + p.lofiW / 2, 9, 70 + 70 * this.landWeight, snap.tick);
      this.burst(snap.x, snap.tick, 4 + Math.round(9 * this.landWeight), 1 + 0.9 * this.landWeight);
      // The camera drops with him and comes back up.
      if (!this.reduceMotion) this.camY.kick(-this.unit * (0.1 + 0.42 * this.landWeight));
    }
    if (!this.wasAirborne && snap.airborne) {
      this.takeoffTick = snap.tick;
      this.burst(snap.x, snap.tick, 3, 0.8);
    }
    this.wasAirborne = snap.airborne;
    if (this.wasAlive && !snap.alive) {
      this.hitAtMs = now;
      this.hitX = run.sim.course.entry(st.entry).obstacle.x;
      if (!this.reduceMotion) {
        this.cameras.main.shake(180, 0.008);
        this.cameras.main.flash(110, 255, 236, 236);
      }
      this.lofi.setTintFill(0xffffff);
      this.time.delayedCall(70, () => this.lofi?.clearTint());
      this.burst(snap.x, snap.tick, 6, 1.2);
    }
    this.wasAlive = snap.alive;
    if (snap.counters.snowflakes > this.flakesSeen) {
      this.flakesSeen = snap.counters.snowflakes;
      // The live snowflake always lies just before the obstacle he is heading for.
      const taken = st.entry > 0 ? run.sim.course.entry(st.entry - 1).flake : null;
      if (taken) this.takenFlakes.add(taken.x);
    }
    if (st.smashed) {
      const at = run.sim.course.entry(st.entry).obstacle.x;
      if (!this.smashed.has(at)) this.smashed.set(at, now);
    }
    if (snap.ducking && !this.wasDucking) this.duckTick = snap.tick;
    else if (!snap.ducking && this.wasDucking) this.unduckTick = snap.tick;
    this.wasDucking = snap.ducking;

    const hard = this.landWeight >= HARD_LANDING;
    const landing = landingTicks(hard, this.speed);
    const sinceLand = snap.tick - this.landTick;
    if (snap.tick !== this.strideTick || viewX !== this.phaseX) {
      this.stride = stepStride(this.stride, {
        dx: viewX - this.phaseX,
        speed: this.speed,
        tick: snap.tick,
        airborne: snap.airborne,
        ducking: snap.ducking,
        // The landing, the drop into the knuckle-run and the push back up are
        // drawn to meet the first frame of the stride, so it waits there.
        hold:
          this.useRig &&
          !snap.airborne &&
          (snap.ducking
            ? snap.tick - this.duckTick < DUCK_IN_TICKS
            : snap.tick - this.unduckTick < DUCK_OUT_TICKS || (sinceLand >= 0 && sinceLand < landing.recover)),
      });
      this.phaseX = viewX;
      this.strideTick = snap.tick;
    }
    const phase = this.stride.phase;
    const key = this.poseFor(st, p, phase, snap.tick - this.takeoffTick, sinceLand, landing);
    this.showLofi(key, phase, snap.tick, {
      ticksSinceTakeoff: snap.tick - this.takeoffTick,
      ticksSinceLand: sinceLand,
      ticksSinceDuck: snap.tick - this.duckTick,
      ticksSinceUnduck: snap.tick - this.unduckTick,
      vy: st.rising ? st.vmag : -st.vmag,
      highJump: isHighJump(st.holdTicks, p.holdMax),
      gait: this.stride.gait,
      starting: this.stride.starting,
      cheering: this.stride.cheering,
      hardLanding: hard,
      landTicks: landing.land,
      recoverTicks: landing.recover,
    });
    // Dev-only: lets headless captures confirm which pose is on screen.
    if (import.meta.env.DEV) Object.assign(window, { __lofiPose: key, __lofiCheer: (t: number) => this.cheer(t) });
    this.applySquash(snap.tick, snap.alive && !snap.ducking);
    // After a hit the sim is over: he is thrown back down the slope and slides to rest.
    const crashMs = snap.alive || this.reduceMotion ? -1 : now - this.hitAtMs;
    const crash = crashAt(crashMs);
    const drop = crashMs < 0 ? 1 : 1 - Math.min(1, Math.max(0, crashMs - CRASH.hold) / CRASH.air) ** 2;
    const feet = footY(this.groundY, viewY * drop + crash.up * 110, this.scaleU, POSE_FOOT_SINK);
    const standX = (p.lofiW / 2) * this.scaleU;
    // A narrow phone screen gets a shorter throw, so he stays on it.
    const localX = standX - crash.back * Math.min(210 * this.scaleU, this.W * 0.24);
    // Effects keep their own clock, so snow still falls after the last tick.
    const fxTick = snap.tick + (crashMs > 0 ? crashMs / (1000 / 60) : 0);
    this.crashSnow(crashMs, snap.x + (localX - standX) / this.scaleU, fxTick);
    this.lofi.setPosition(localX, feet);
    this.applyPoseMotion(key, phase);
    this.placeLids(snap.alive);
    this.drawPower(snap.powerLeft, localX, feet, snap.tick);
    if (this.slope) {
      const standing = headScreenY(this.lofiLeft, this.trailY, standX, footY(this.groundY, 0, this.scaleU, POSE_FOOT_SINK), this.lofiDisplayH * this.spriteBoost, SLOPE_DEG);
      const follow = jumpFollow(standing, hudHeadroom(this.W, this.H), jumpPeak(p) * this.scaleU, CAMERA_FOLLOW);
      const still = this.reduceMotion;
      const heightPx = this.groundY + POSE_FOOT_SINK - feet;
      const rise = this.camY.step(still ? 0 : viewY * this.scaleU * CAMERA_FOLLOW, dtMs);
      // He drops back as he speeds up (more trail ahead); a crash pans to keep him in view.
      const crashRoom = Math.max(0, this.W * 0.42 - this.lofiLeft);
      const across = still ? 0 : crashMs >= 0 ? crashRoom : -this.W * LOOK_AHEAD * speedShare(this.speed);
      this.slope.x = this.lofiLeft + jumpDrift(heightPx) + this.camX.step(across, crashMs >= 0 ? dtMs * 4 : dtMs);
      this.slope.y = this.trailY + heightPx * (follow - CAMERA_FOLLOW) + rise;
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
        this.drawEntry(entry, camX, p, fxTick);
        drawn += 1;
      }
    }
    this.endWorld();
    this.drawGhost(ghost, camX, p, snap.tick);
    this.drawShadow(localX, viewY * drop + crash.up * 110);
    if (snap.alive && !snap.airborne && !snap.ducking) this.stepPuffs(snap.x, key, phase, snap.tick);
    this.drawPrints(camX, snap.tick);
    this.drawPuffs(camX, fxTick);
    this.drawSnow(fxTick, snap.alive ? speedShare(this.speed) : 0);
  }

  /** A round golden glow, made once. The canvas renderer has no tint, so it is painted in its colour. */
  private glowTexture(): string {
    if (this.textures.exists(POWER_GLOW)) return POWER_GLOW;
    const n = 256;
    const tex = this.textures.createCanvas(POWER_GLOW, n, n);
    if (!tex) return "star";
    const ctx = tex.getContext();
    const g = ctx.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
    g.addColorStop(0, "rgba(255, 236, 150, 1)");
    g.addColorStop(0.45, "rgba(255, 208, 70, 0.85)");
    g.addColorStop(0.75, "rgba(255, 190, 40, 0.32)");
    g.addColorStop(1, "rgba(255, 180, 30, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, n, n);
    tex.refresh();
    return POWER_GLOW;
  }

  /** The ice star's power: a glow behind Lofi and sparkles around him, blinking when it is nearly over. */
  private drawPower(left: number, x: number, feet: number, tick: number) {
    const { glow, sparks } = this;
    if (!glow || !sparks) return;
    sparks.clear();
    glow.setVisible(left > 0);
    if (left <= 0) return;
    const still = this.reduceMotion;
    const h = this.lofiDisplayH * this.spriteBoost;
    // The middle of his body: he leans forward of his feet.
    const cx = x + h * 0.2;
    const cy = feet - h * 0.46;
    const dim = !still && left <= POWER_WARN_TICKS && left % POWER_BLINK_TICKS < POWER_BLINK_TICKS / 2;
    const pulse = still ? 1 : 1 + 0.05 * Math.sin(tick * 0.16);
    glow.setPosition(cx, cy).setDisplaySize(h * 1.45 * pulse, h * 1.5 * pulse).setAlpha(dim ? 0.2 : 0.9);
    if (still || dim) return;
    // Four-point sparkles circling him, each fading in and out on its own beat.
    for (let i = 0; i < SPARKS; i += 1) {
      const beat = (tick * 0.022 + i / SPARKS) % 1;
      const a = i * 2.4 + tick * 0.02;
      const px = cx + Math.cos(a) * h * 0.52;
      const py = cy + Math.sin(a) * h * 0.5;
      const r = h * 0.05 * Math.sin(beat * Math.PI);
      const s = r * 0.28;
      const points = [
        { x: px, y: py - r }, { x: px + s, y: py - s }, { x: px + r, y: py }, { x: px + s, y: py + s },
        { x: px, y: py + r }, { x: px - s, y: py + s }, { x: px - r, y: py }, { x: px - s, y: py - s },
      ];
      sparks.fillStyle(i % 2 === 0 ? 0xffffff : GOLD, 0.95);
      sparks.fillPoints(points, true);
    }
  }

  /** Snow thrown up when he leaves the ground, hits it, and comes down from the bounce. */
  private crashSnow(ms: number, worldX: number, tick: number) {
    const at = [CRASH.hold, CRASH.hold + CRASH.air, CRASH.hold + CRASH.air + CRASH.bounce];
    if (this.crashStep >= at.length || ms < at[this.crashStep]!) return;
    this.crashStep += 1;
    this.burst(worldX, tick, this.crashStep === 2 ? 12 : 6, this.crashStep === 2 ? 1.9 : 1.2);
    if (this.crashStep === 2) this.camY.kick(-this.unit * 0.35);
  }

  /** How long the crash plays before the run-over card, in ms. */
  crashMs(): number {
    return this.reduceMotion ? 0 : CRASH_MS;
  }

  /** Lofi throws a fist up on his next stride. Dropped if he is busy jumping or ducking. */
  cheer(tick: number) {
    if (!this.reduceMotion) this.stride = { ...this.stride, cheerAsked: tick };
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
        this.cheer(tick);
        if (!this.reduceMotion) this.cameras.main.flash(140, 255, 236, 170);
      } else if (e.type === "smash") {
        this.burst(worldX + 60, tick, 14, 1.9);
        if (!this.reduceMotion) this.cameras.main.shake(110, 0.005);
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
  private poseFor(s: PracticeRun["sim"]["state"], p: Params, phase: number, ticksSinceTakeoff: number, ticksSinceLand: number, landing = landingTicks(false, 0)) {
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
      landTicks: landing.land,
      recoverTicks: landing.recover,
      walkPhase: phase,
      reduceMotion: this.reduceMotion,
    });
  }

  private drawGhost(ghost: GhostRunner | null, camX: number, p: Params, tick: number) {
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
    if (gs.x !== this.ghostPhaseX) {
      this.ghostStride = stepStride(this.ghostStride, {
        dx: gs.x - this.ghostPhaseX,
        speed: this.speed,
        tick,
        airborne: gs.airborne,
        ducking: gs.ducking,
        hold: false,
      });
      this.ghostPhaseX = gs.x;
    }
    const phase = this.ghostStride.phase;
    const key = this.poseFor(gs, p, phase, 999, 999);
    if (this.useRig) {
      const anim = selectAnim({
        ticksInGroup: 999,
        key: key as PoseKey,
        walkPhase: phase,
        ticksSinceTakeoff: 999,
        ticksSinceLand: 999,
        vy: gs.rising ? gs.vmag : -gs.vmag,
        highJump: isHighJump(gs.holdTicks, p.holdMax),
        gait: this.ghostStride.gait,
        starting: this.ghostStride.starting,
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
    for (const pool of [this.lightPool, this.plowPool]) {
      for (let i = this.ballsUsed; i < pool.length; i += 1) pool[i]!.setVisible(false);
    }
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
    this.paintSky(worldX);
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
    if (frame !== 0 && frame !== 4) return;
    this.burst(worldX, tick, 2, 0.6 + 0.5 * speedShare(this.speed));
    // The near foot (frame 0) prints a little lower on the snow than the far one.
    this.dent(worldX + this.footOffset + 62, frame === 0 ? 11 : 6, 46, tick);
  }

  private dent(x: number, y: number, w: number, tick: number) {
    this.printList.push({ x, y, w, born: tick });
    if (this.printList.length > MAX_PRINTS) this.printList.shift();
  }

  /** Footprints and landing dents, fixed to the snow and slowly filling in. */
  private drawPrints(camX: number, tick: number) {
    const g = this.prints;
    if (!g) return;
    g.clear();
    const u = this.scaleU;
    this.printList = this.printList.filter((f) => tick >= f.born && tick - f.born < PRINT_TICKS);
    for (const f of this.printList) {
      const x = this.sx(f.x, camX);
      if (x < -this.W) continue;
      const k = 1 - (tick - f.born) / PRINT_TICKS;
      const y = this.groundY + f.y * u + 4;
      g.fillStyle(SNOW_EDGE, 0.75 * k);
      g.fillEllipse(x, y, f.w * u, 11 * u);
      g.fillStyle(0xffffff, 0.9 * k);
      g.fillEllipse(x + 2 * u, y + 3.4 * u, f.w * u * 0.9, 6 * u);
    }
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
        life: 18 + (k % 8),
        size: (2.2 + (k % 4) * 0.8) * power,
        dx: ((k % 9) - 4.6) * 0.42 * power,
        dy: (1.1 + (k % 5) * 0.32) * power,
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
    this.puffList = this.puffList.filter((f) => tick - f.born < f.life && tick >= f.born);
    for (const f of this.puffList) {
      const age = tick - f.born;
      const k = age / f.life;
      const arc = snowArc(age, f.dx, f.dy);
      const x = this.sx(f.x, camX) + arc.x * scale;
      const y = this.groundY - arc.y * scale - 2;
      const size = f.size * scale * (0.8 + k * 0.9);
      const cy = Math.min(this.groundY + 4, y);
      this.puffs.fillStyle(f.color === 0xffffff ? SNOW_EDGE : f.color, 0.6 * (1 - k));
      this.puffs.fillCircle(x, cy, size + 1.3);
      this.puffs.fillStyle(f.color, 0.95 * (1 - k * k));
      this.puffs.fillCircle(x, cy, size);
    }
  }

  /** Falling snow, drifting downhill with a gentle sway and streaking back at speed (rush 0..1). */
  private drawSnow(t: number, rush = 0) {
    if (!this.snow) return;
    this.snow.clear();
    const motion = this.reduceMotion ? 0 : 1;
    // A blizzard brings more snow, driven flat across the screen.
    const storm = phaseShare(atmosphereAt(this.lastX / 100), "blizzard");
    const dots = Math.round((this.W < 600 ? 26 : 50) * (1 + 0.8 * storm));
    rush = Math.max(rush, 0.9 * storm);
    // A few big soft flakes close to the camera, passing faster than the trail.
    this.snow.fillStyle(0xffffff, 0.34);
    for (let i = 0; i < (this.W < 600 ? 3 : 6) * motion; i += 1) {
      const span = this.W * 1.3;
      const run = i * 251 - (t * 2.4 + this.lastX * this.scaleU * 1.25) * (1 + (i % 3) * 0.14);
      const x = (((run % span) + span) % span) - this.W * 0.15;
      const y = ((i * 173 + t * 1.6) % (this.H + 60)) - 30;
      this.snow.fillEllipse(x, y, (9 + (i % 3) * 4) * (1 + 1.2 * rush), 9 + (i % 3) * 3);
    }
    for (let i = 0; i < dots; i += 1) {
      const fall = 0.9 + (i % 4) * 0.35;
      const sway = Math.sin(t * 0.03 + i * 1.7) * 10 * motion;
      const back = (t * 0.9 * fall + this.lastX * this.scaleU * 0.3) * motion;
      const x = ((((i * 97 - back) % (this.W + 40)) + this.W + 40) % (this.W + 40)) - 20 + sway;
      const ySnow = ((i * 53 + t * fall * motion) % (this.H + 40)) - 20;
      const size = i % 5 === 0 ? 3 : i % 2 === 0 ? 2 : 1.5;
      const alpha = i % 3 === 0 ? 0.95 : 0.7;
      const streak = rush * motion * (6 + size * 5);
      if (streak > 3) {
        this.snow.lineStyle(size * 1.3, 0xffffff, alpha * 0.8);
        this.snow.lineBetween(x, ySnow, x + streak, ySnow - streak * 0.55);
      } else {
        this.snow.fillStyle(0xffffff, alpha);
        this.snow.fillCircle(x, ySnow, size);
      }
    }
  }

  private drawEntry(entry: Entry, camX: number, p: Params, tick: number) {
    this.drawObstacle(entry.obstacle, camX, p, tick);
    if (entry.flake && !this.takenFlakes.has(entry.flake.x)) this.drawFlake(entry.flake, camX, p);
  }

  private drawObstacle(o: Obstacle, camX: number, p: Params, tick: number) {
    if (!this.world) return;
    const x = this.sx(o.x + o.w / 2, camX);
    if (x < -420 || x > this.W + 420) return;
    // Milliseconds since Lofi ran into this one, or -1.
    const hitMs = this.hitX === o.x && !this.reduceMotion ? this.time.now - this.hitAtMs - CRASH.hold : -1;
    if (o.kind === KIND.SPIKES || o.kind === KIND.BOULDER || o.kind === KIND.CREVASSE) {
      // 1:1 with the sim hitbox: the ball is as wide as its box, resting on the snow.
      const sizeUnits = Math.max(o.w, o.yTop);
      const smashedAt = this.smashed.get(o.x);
      // With reduced motion the pieces are simply there, already at rest.
      if (smashedAt !== undefined) this.drawBrokenBall(x, sizeUnits * this.scaleU, this.reduceMotion ? 60_000 : this.time.now - smashedAt + 1, SMASH_POWER);
      else if (hitMs > 0) this.drawBrokenBall(x, sizeUnits * this.scaleU, hitMs);
      else this.drawSnowball(x, sizeUnits * this.scaleU, camX, sizeUnits, o.x);
      return;
    }
    // The head and chest fill the sim box; the wings reach past it, so a
    // brush with a feather never ends a run. After a hit it flaps off, up and away.
    const flee = hitMs > 0 ? hitMs / 1000 : 0;
    const cy = this.groundY - ((o.yTop + o.yBottom) / 2) * this.scaleU - flee * (120 + 260 * flee) * this.scaleU;
    this.drawOwl(x + flee * 130 * this.scaleU, cy, tick * (1 + Math.min(1, flee * 3)) + (o.x % 24), (o.yTop - o.yBottom) * 0.92 * this.scaleU);
  }

  private drawSnowball(cx: number, diameter: number, distance: number, sizeUnits: number, seed: number) {
    const gfx = this.ground;
    if (!this.world || !gfx) return;
    const s = Math.max(8, diameter);
    // Origin at the contact point: the lowest point of the ball is on the snow line.
    const contactY = this.groundY + BALL_SINK;
    const cy = snowballCenterY(this.groundY, s, BALL_SINK);
    // Shadow sits on the snow, nudged downslope (left, away from the light).
    gfx.fillStyle(0x1a3a5c, 0.26);
    gfx.fillEllipse(cx - s * 0.12, contactY + 1, s * 0.95, Math.max(8, s * 0.17));
    // The groove it has pressed into the snow behind it (upslope, to the right).
    for (let i = 0; i < 5; i += 1) {
      gfx.fillStyle(SNOW_EDGE, 0.34 - i * 0.06);
      gfx.fillEllipse(cx + s * (0.55 + i * 0.34), contactY + 1, s * 0.42, Math.max(3, s * 0.075));
    }
    const n = this.ballsUsed++;
    const look = BALLS[Math.abs(Math.floor(seed / 7)) % BALLS.length]!;
    const img = this.pooled(this.ballPool, n, look);
    img.setPosition(cx, cy).setDisplaySize(s, s);
    // Rolling without slipping: angular speed = ground speed / radius. The light stays put.
    img.setAngle(this.reduceMotion ? 0 : rollDegrees(distance, sizeUnits / 2) + (seed % 360));
    this.pooled(this.lightPool, n, "ballLight").setPosition(cx, cy).setDisplaySize(s, s).setAngle(-SLOPE_DEG);
    const jolt = this.reduceMotion ? 0 : Math.sin(distance / 21 + seed) * 0.03;
    this.pooled(this.plowPool, n, "ballPlow")
      .setOrigin(0.5, 1)
      .setPosition(cx - s * 0.36, contactY + s * 0.05)
      .setDisplaySize(s * 0.78, s * (0.25 + jolt));
  }

  /** The ball Lofi ran into, burst into chunks that fly, drop and settle in the snow. */
  private drawBrokenBall(cx: number, s: number, ms: number, power = 1) {
    const gfx = this.ground;
    if (!gfx) return;
    const age = ms / (1000 / 60);
    if (power > 1 && age < 12) {
      // A puff of powder where the ball was.
      const k = age / 12;
      gfx.fillStyle(0xffffff, 0.75 * (1 - k));
      gfx.fillCircle(cx, this.groundY - s / 2, s * (0.6 + 0.75 * k));
    }
    const floor = this.groundY + BALL_SINK - 2;
    gfx.fillStyle(0x1a3a5c, 0.16);
    gfx.fillEllipse(cx + s * 0.1, floor + 2, s * 1.3, s * 0.14);
    for (const c of ballChunks(s)) {
      const top = floor - s / 2 + c.y;
      const rest = floor - c.r * 0.45;
      // A chunk stops where it lands.
      const t = Math.min(age, c.landsAt * power);
      const arc = snowArc(t, c.vx * power, c.vy * power);
      const x = cx + c.x + arc.x;
      const y = Math.min(rest, top - arc.y);
      const turn = c.turn + t * c.spin;
      const lump = (r: number, dx: number, dy: number) =>
        c.shape.map((k, i) => {
          const a = turn + (i / c.shape.length) * Math.PI * 2;
          return { x: x + dx + Math.cos(a) * r * k, y: y + dy + Math.sin(a) * r * k };
        });
      gfx.fillStyle(0x0d2142, 1);
      gfx.fillPoints(lump(c.r + Math.max(1.2, s * 0.02), 0, 0), true);
      gfx.fillStyle(0xb9d2ee, 1);
      gfx.fillPoints(lump(c.r, 0, 0), true);
      gfx.fillStyle(0xffffff, 1);
      gfx.fillPoints(lump(c.r * 0.72, c.r * 0.16, -c.r * 0.18), true);
    }
  }

  /** An owl whose head and chest are `bodyH` tall, centred on (cx, cy). */
  private drawOwl(cx: number, cy: number, t: number, bodyH: number) {
    if (!this.world) return;
    const frame = this.reduceMotion ? 0 : Math.floor(Math.max(0, t) / OWL.ticks) % OWL.frames;
    const img = this.pooled(this.owlPool, this.owlsUsed++, OWL.key);
    img.setFrame(frame, false, false);
    img.setOrigin(OWL.originX, OWL.originY);
    const h = Math.max(24, bodyH) / OWL.bodyFrac;
    img.setPosition(cx, cy).setDisplaySize((h * OWL.w) / OWL.h, h);
    // Level out most of the slope's tilt: it glides down the hill, nose a little low.
    img.setAngle(-SLOPE_DEG * 0.6);
  }

  private drawFlake(f: Flake, camX: number, p: Params) {
    if (!this.world) return;
    const key = f.golden ? "star" : "flake";
    const img = this.pooled(this.flakePool, this.flakesUsed++, key);
    img.setPosition(this.sx(f.x, camX), this.groundY - f.y * this.scaleU);
    // The star's picture includes its glow, so the star itself is about 1.7 pickup boxes wide.
    const pulse = f.golden && !this.reduceMotion ? 1 + 0.06 * Math.sin(this.time.now / 170) : 1;
    const size = f.golden ? Math.max(52, p.flakeSize * this.scaleU * 2.7) * pulse : Math.max(22, p.flakeSize * this.scaleU * 1.3);
    img.setDisplaySize(size, size);
  }

  private sx(worldX: number, camX: number): number {
    return slopeLocalX(worldX, camX, this.scaleU);
  }
}
