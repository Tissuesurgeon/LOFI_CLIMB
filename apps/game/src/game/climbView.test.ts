import { describe, expect, it } from "vitest";
import { ACTION, DEFAULT_PARAMS, KIND, applyAction, clearWidth, createState, jumpArc, speedAt, step, Course, type CourseSource, type Obstacle } from "@lofi/sim";
import { practiceParams } from "./practice.js";
import {
  ballClass,
  footY,
  layoutUnit,
  phoneView,
  rollDegrees,
  snowballCenterY,
  squashStretch,
  isInVisibleRegion,
  slopeLocalX,
  snowSurfaceOffset,
  ticksToFirstObstacle,
  worldScale,
  headScreenY,
  hudHeadroom,
  jumpDrift,
  jumpFollow,
  jumpPeak,
  SLOPE_DEG,
} from "./climbView.js";
import { CAMERA_FOLLOW } from "./feel.js";

describe("climb view", () => {
  it("plants feet on the trail baseline when simY is 0", () => {
    const groundY = 0;
    const scaleU = worldScale(320, 320);
    expect(scaleU).toBe(1);
    expect(footY(groundY, 0, scaleU, 0)).toBe(0);
    expect(footY(groundY, 0, scaleU, 5)).toBe(5);
  });

  it("lifts feet off the trail by the scaled jump height", () => {
    const scaleU = worldScale(160, 320);
    expect(footY(0, 100, scaleU, 0)).toBe(-50);
    expect(footY(0, 0, scaleU, 0)).toBe(0);
  });

  it("maps the snow surface to the first opaque row of the trail tile", () => {
    expect(snowSurfaceOffset(200, 6, 400)).toBeCloseTo(12);
  });

  it("places upcoming obstacles in the visible region along the slope", () => {
    const p = practiceParams(0);
    const scaleU = worldScale(0.34 * 720, 320);
    const viewW = 1280;
    const course = new Course(1n, p);
    // Mid-approach: camera is 800 units before the first obstacle.
    const first = course.entry(0).obstacle;
    const camX = first.x - 800;
    const localX = slopeLocalX(first.x, camX, scaleU);
    expect(isInVisibleRegion(localX, viewW)).toBe(true);
    expect(localX).toBeGreaterThan(80);
    expect(localX).toBeLessThan(viewW);
  });

  it("spawns the first practice obstacle with time to react at 60 ticks/s", () => {
    const p = practiceParams(0);
    const ticks = ticksToFirstObstacle(p.startX, p.v0);
    expect(ticks).toBeGreaterThanOrEqual(60);
    expect(ticks).toBeLessThanOrEqual(60 * 5);
    const arc = jumpArc(p);
    expect(clearWidth(arc, p.spikeHMax, p.v0, p)).toBeGreaterThanOrEqual(p.spikeWMin);
    expect(p.v0).toBeLessThan(p.vMax);
  });

  it("rests a snowball of every size on the snow contact line", () => {
    for (const units of [80, 115, 145]) {
      const d = units * worldScale(245, 320);
      const cy = snowballCenterY(0, d, 12);
      expect(cy + d / 2).toBeCloseTo(12); // lowest point = contact line
      expect(cy - d / 2).toBeLessThan(12);
    }
    expect(ballClass(80)).toBe("small");
    expect(ballClass(110)).toBe("medium");
    expect(ballClass(140)).toBe("large");
  });

  it("rolls without slipping: angular speed is speed / radius", () => {
    const radius = 65;
    const speed = 12;
    const perTick = Math.abs(rollDegrees(speed, radius)) * (Math.PI / 180);
    expect(perTick).toBeCloseTo(speed / radius, 6);
    expect(rollDegrees(speed, radius)).toBeLessThan(0); // rolls toward Lofi
    expect(rollDegrees(2 * speed, radius)).toBeCloseTo(2 * rollDegrees(speed, radius), 6);
  });

  it("squashes and stretches the sprite only for a few ticks, then rests at 1", () => {
    expect(squashStretch(-100, -100)).toEqual({ sx: 1, sy: 1 });
    const up = squashStretch(0, -100);
    expect(up.sy).toBeGreaterThan(1);
    expect(up.sx).toBeLessThan(1);
    const down = squashStretch(-100, 0);
    expect(down.sy).toBeLessThan(1);
    expect(down.sx).toBeGreaterThan(1);
    expect(squashStretch(30, 30)).toEqual({ sx: 1, sy: 1 });
    // The feet stay on the baseline however much the sprite is scaled.
    expect(footY(0, 0, 1, 14)).toBe(14);
  });


  /** Lofi's head and the trail through the highest jump, as RunScene places them. */
  function jumpOnScreen(W: number, H: number) {
    const p = practiceParams(0);
    const pv = phoneView(W, H);
    const disp = layoutUnit(W, H) * 0.34 * pv.worldZoom;
    const scaleU = worldScale(disp, 320);
    const left = W * pv.lofiLeftFrac;
    const localX = (p.lofiW / 2) * scaleU;
    const head = (y: number) => headScreenY(left, H * 0.72, localX, footY(0, y, scaleU, 14), disp * pv.spriteBoost, SLOPE_DEG);
    const limit = hudHeadroom(W, H);
    const follow = jumpFollow(head(0), limit, jumpPeak(p) * scaleU, CAMERA_FOLLOW);
    const frames = jumpArc(p).map((y) => {
      const h = y * scaleU;
      const back = Math.sin((-SLOPE_DEG * Math.PI) / 180) * h;
      return { y, head: head(y) + h * follow, trail: H * 0.72 + h * follow, x: left + localX - back + jumpDrift(h) };
    });
    return { frames, limit, bodyW: disp * pv.spriteBoost * 0.45, standX: left + localX, peakPx: jumpPeak(p) * scaleU };
  }

  it("knows the highest jump", () => {
    for (const m of [0, 1, 2, 3, 4, 5]) expect(jumpPeak(practiceParams(m))).toBe(Math.max(...jumpArc(practiceParams(m))));
  });

  it.each([
    [1280, 720],
    [1280, 800],
    [1920, 1080],
    [844, 390],
    [1024, 768],
    [390, 844],
    [360, 780],
  ])("shows the whole arc of a jump at %i x %i", (W, H) => {
    const { frames, limit, bodyW, standX, peakPx } = jumpOnScreen(W, H);
    for (let i = 1; i < frames.length; i += 1) {
      const a = frames[i - 1]!;
      const b = frames[i]!;
      // Whenever he rises or falls in the sim, he does on screen: he never hangs at a ceiling.
      expect(Math.sign(a.head - b.head)).toBe(Math.sign(b.y - a.y));
    }
    for (const f of frames) {
      expect(f.head).toBeGreaterThanOrEqual(limit - 0.001);
      expect(f.x - bodyW / 2).toBeGreaterThan(0);
      expect(standX - f.x).toBeLessThan(W * 0.04);
      // On phones the trail stays above the jump and duck buttons.
      if (W < H) expect(f.trail).toBeLessThan(H * 0.82);
    }
    const heads = frames.map((f) => f.head);
    // At least 40% of the jump is him moving, not the camera.
    expect(Math.max(...heads) - Math.min(...heads)).toBeGreaterThan(peakPx * 0.4);
  });

  it("sizes portrait phones from the width so nothing clips the right edge", () => {
    const unit = layoutUnit(390, 780);
    const scaleU = worldScale(0.34 * unit, 320);
    const lofiLeft = 390 * 0.25;
    const unitsAhead = (390 - lofiLeft) / scaleU;
    expect(unit).toBeLessThan(390);
    // Time to react once a hazard enters the right edge: 1.2 s at the start
    // speed and still about two-thirds of a second at top speed.
    expect(unitsAhead / practiceParams(0).v0).toBeGreaterThan(70);
    expect(unitsAhead / practiceParams(0).vMax).toBeGreaterThan(40);
    expect(layoutUnit(1280, 720)).toBe(720);
  });

  it("zooms portrait phones so Lofi reads bigger, keeping the look-ahead fair", () => {
    for (const [W, H] of [[360, 780], [390, 844], [430, 932]] as const) {
      const base = worldScale(0.34 * layoutUnit(W, H), 320);
      const pv = phoneView(W, H);
      const scaleU = base * pv.worldZoom;
      // about 1.4-1.6x bigger on screen than before
      const growth = pv.worldZoom * pv.spriteBoost;
      expect(growth).toBeGreaterThan(1.4);
      expect(growth).toBeLessThan(1.6);
      const before = (W - W * 0.25) / base;
      const after = (W - W * pv.lofiLeftFrac) / scaleU;
      expect(after / before).toBeGreaterThan(0.98);
      expect(after / practiceParams(0).v0).toBeGreaterThan(70);
      expect(after / practiceParams(0).vMax).toBeGreaterThan(40);
    }
    expect(phoneView(1280, 800)).toEqual({ worldZoom: 1, spriteBoost: 1, lofiLeftFrac: 0.28 });
    expect(phoneView(768, 1024).worldZoom).toBe(1);
  });

  describe("jump feel at the practice start speed", () => {
    function survives(size: number, holdTicks: number, leadTicks: number, x = 3_000): boolean {
      const p = practiceParams(0);
      const ball: Obstacle = { kind: KIND.BOULDER, x, w: size, yBottom: 0, yTop: size };
      const far: Obstacle = { kind: KIND.BOULDER, x: 1e9, w: 100, yBottom: 0, yTop: 100 };
      const course: CourseSource = { entry: (i) => ({ obstacle: i === 0 ? ball : far, gap: 0, flake: null }) };
      const s = createState();
      let pressedAt = -1;
      for (let n = 0; n < 600 && s.alive && s.entry === 0; n += 1) {
        const until = Math.ceil((ball.x - (s.x + p.lofiW)) / speedAt(s.x, p));
        if (pressedAt < 0 && until <= leadTicks) {
          applyAction(s, ACTION.JUMP_DOWN, p);
          pressedAt = s.tick;
        }
        if (pressedAt >= 0 && s.tick === pressedAt + holdTicks) applyAction(s, ACTION.JUMP_UP, p);
        step(s, course, p);
      }
      return s.alive;
    }

    it("clears the largest snowball with a forgiving timing window", () => {
      const p = practiceParams(0);
      const largest = Math.max(p.boulderSMax, p.spikeHMax);
      const x = p.boulderFromM * p.unitsPerM;
      let window = 0;
      for (let lead = 0; lead <= 60; lead += 1) if (survives(largest, 14, lead, x)) window += 1;
      // 10+ ticks (about 0.17 s) of acceptable take-off timing.
      expect(window).toBeGreaterThanOrEqual(10);
    });

    it("a tap clears the small snowball and a full hold hangs longer than a tap", () => {
      const p = practiceParams(0);
      let window = 0;
      for (let lead = 0; lead <= 60; lead += 1) if (survives(p.spikeHMax, 3, lead)) window += 1;
      expect(window).toBeGreaterThanOrEqual(8);
      const tap = jumpArc({ ...p, holdMax: 0 });
      const hold = jumpArc(p);
      expect(hold.length).toBeGreaterThan(tap.length + 5);
      expect(Math.max(...hold)).toBeGreaterThan(Math.max(...tap) + 90);
      // A full hold hangs for more than half a second.
      expect(hold.length).toBeGreaterThanOrEqual(32);
    });

    it("keeps the three owl heights fair: duck under mid, walk under high, jump over low", () => {
      const p = practiceParams(0);
      expect(p.owlMidBottom).toBeGreaterThanOrEqual(p.lofiDuckH + 20); // duck fits
      expect(p.owlMidBottom).toBeLessThan(p.lofiH); // standing hits mid
      expect(p.owlHighBottom).toBeGreaterThan(p.lofiH); // high passes over a runner
      const vOwl = speedAt(p.owlFromM * p.unitsPerM, p);
      expect(clearWidth(jumpArc(p), p.owlLowTop, vOwl, p)).toBeGreaterThanOrEqual(p.owlW);
    });
  });
});
