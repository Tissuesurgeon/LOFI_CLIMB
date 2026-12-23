/**
 * Pure layout math for the climb scene. Kept out of Phaser so tests can
 * check that feet sit on the trail and obstacles spawn in view.
 */
export const SLOPE_DEG = -22;
export const SIM_LOFI_H = 320;

/** World units → pixels, so a 320-unit Lofi matches his on-screen height. */
export function worldScale(displayLofiH: number, lofiH = SIM_LOFI_H): number {
  return displayLofiH / Math.max(1, lofiH);
}

/** Slope-local X of a world point, with the camera (Lofi) at the origin. */
export function slopeLocalX(worldX: number, camX: number, scaleU: number): number {
  return (worldX - camX) * scaleU;
}

export function isInVisibleRegion(localX: number, viewW: number, margin = 80): boolean {
  return localX > -margin && localX < viewW + margin;
}

/**
 * Y of Lofi's feet in slope space. simY is height above the trail in world
 * units (0 on the ground). groundY is the painted snow surface.
 */
export function footY(groundY: number, simY: number, scaleU: number, sink = 0): number {
  return groundY - Math.max(0, simY) * scaleU + sink;
}

/** How far down the trail tile the first opaque snow row sits, in display pixels. */
export function snowSurfaceOffset(textureH: number, firstOpaqueRow: number, displayH: number): number {
  if (textureH <= 0) return 0;
  return (Math.max(0, firstOpaqueRow) / textureH) * displayH;
}

/** ticks until the first obstacle, at v0 (60 ticks per second). */
export function ticksToFirstObstacle(startX: number, v0: number): number {
  if (v0 <= 0) return 0;
  return Math.max(0, Math.ceil(startX / v0));
}

/** Y (slope space) of a ball's centre so its lowest point touches the snow contact line. */
export function snowballCenterY(groundY: number, diameter: number, sink = 0): number {
  return groundY + sink - diameter / 2;
}

/**
 * Rolling without slipping: angle in degrees for a ball of `radiusUnits`
 * after the ground has moved `distanceUnits` under it (the camera distance,
 * which is the sum of the per-tick speeds). So angular velocity is speed / radius
 * per tick. Negative = rolls toward Lofi, counter-clockwise on screen.
 */
export function rollDegrees(distanceUnits: number, radiusUnits: number): number {
  if (radiusUnits <= 0) return 0;
  return -(distanceUnits / radiusUnits) * (180 / Math.PI);
}

export type BallClass = "small" | "medium" | "large";

export function ballClass(sizeUnits: number): BallClass {
  return sizeUnits < 95 ? "small" : sizeUnits < 125 ? "medium" : "large";
}

/**
 * Visual-only squash and stretch. Scale the sprite with its origin at the
 * feet; the sim body is never touched. Takeoff stretches tall, landing
 * squashes wide, each for a few ticks. A heavier landing (weight 0..1)
 * squashes deeper and for longer.
 */
export function squashStretch(ticksSinceTakeoff: number, ticksSinceLand: number, weight = 0.4): { sx: number; sy: number } {
  const TAKEOFF = 8;
  const LAND = 7 + 5 * weight;
  if (ticksSinceLand >= 0 && ticksSinceLand < LAND) {
    const k = 1 - ticksSinceLand / LAND;
    const amount = (0.08 + 0.15 * weight) * k;
    return { sx: 1 + amount, sy: 1 - amount };
  }
  if (ticksSinceTakeoff >= 0 && ticksSinceTakeoff < TAKEOFF) {
    const k = 1 - ticksSinceTakeoff / TAKEOFF;
    return { sx: 1 - 0.1 * k, sy: 1 + 0.14 * k };
  }
  return { sx: 1, sy: 1 };
}

/**
 * Logical size unit of the scene. Landscape uses the 16:9 height. Portrait
 * phones size everything from the width so Lofi and the hazards never run
 * off the right edge.
 */
export function layoutUnit(width: number, height: number): number {
  if (width < height) return width * 0.8;
  return Math.min(height, (width * 9) / 16);
}

/**
 * Screen-space y of Lofi's sprite top, given the slope pivot and the
 * already-computed local foot y (Phaser y-down, slope rotated by slopeDeg).
 */
export function headScreenY(
  pivotX: number,
  pivotY: number,
  localX: number,
  footLocalY: number,
  displayH: number,
  slopeDeg: number,
): number {
  const rad = (slopeDeg * Math.PI) / 180;
  const ly = footLocalY - displayH;
  return pivotY + localX * Math.sin(rad) + ly * Math.cos(rad);
}

/** Reserved top band (px) so a full-hold jump stays under the weekly-challenge HUD. */
export function hudHeadroom(viewW: number, viewH: number): number {
  if (viewW >= viewH) return Math.max(176, viewH * 0.22);
  return viewH * 0.34;
}

/** Extra downward shift of the slope so the sprite head stays at or below the HUD band. */
export function keepHeadClear(headY: number, limit: number): number {
  return Math.max(0, limit - headY);
}

/**
 * Portrait phones (narrow, 360-500 px wide): Lofi read too small (about 70 px).
 * The whole world view is zoomed a little (obstacles and hitboxes scale together, so the
 * game stays fair), Lofi moves further left so the look-ahead stays close to
 * before (the existing reaction-time limits still hold), and the sprite gets a
 * visual-only boost on top (about 22%; hitboxes stay in world units). Desktop and
 * landscape are unchanged.
 */
export interface PhoneView {
  worldZoom: number;
  spriteBoost: number;
  lofiLeftFrac: number;
}

export function phoneView(width: number, height: number): PhoneView {
  if (width < height && width <= 500) return { worldZoom: 1.16, spriteBoost: 1.22, lofiLeftFrac: 0.12 };
  return { worldZoom: 1, spriteBoost: 1, lofiLeftFrac: width < height ? 0.25 : 0.28 };
}
