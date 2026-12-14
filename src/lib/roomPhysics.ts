/**
 * True 3D living-room floor-plane physics for the interactive ball.
 * Coordinate system (normalized room space):
 *  - x: horizontal position across the rug [-1.0 (left) .. +1.0 (right)]
 *  - y: height above the woven rug [0.0 (on rug) .. +1.2 (air)]
 *  - z: depth into the living room [0.0 (front rug edge) .. 1.0 (near curved sofa)]
 */
export interface Ball3DState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rotX: number;
  rotZ: number;
  squashX: number;
  squashY: number;
  grabbed: boolean;
}

export interface ProjectedBall {
  screenX: number;
  screenY: number;
  floorScreenY: number;
  radiusPx: number;
  depthScale: number;
  heightNorm: number;
}

export interface ViewportSize {
  width: number;
  height: number;
}

const GRAVITY_3D = 4.6; // room-units / s^2
const BOUNCE_RESTITUTION = 0.54;
const RUG_ROLL_FRICTION = 0.945;
const AIR_DRAG = 0.992;

// Perspective floor geometry matching cozy-living-room.jpg's woven jute rug plane
const RUG_FRONT_Y = 0.92; // bottom foreground rug edge
const RUG_BACK_Y = 0.755; // rear rug edge near the walnut coffee table & curved sofa
const RUG_HALF_WIDTH_FRONT = 0.44;
const RUG_HALF_WIDTH_BACK = 0.29;

export function createInitialBall3D(): Ball3DState {
  return {
    x: -0.34,
    y: 0,
    z: 0.24,
    vx: 0,
    vy: 0,
    vz: 0,
    rotX: 0,
    rotZ: 0,
    squashX: 1,
    squashY: 1,
    grabbed: false,
  };
}

/**
 * Project a 3D living-room coordinate `(x, y, z)` onto viewport pixels with
 * realistic camera foreshortening (ball gets smaller and higher as it rolls toward the sofa).
 */
export function projectBall3D(
  ball: Ball3DState,
  viewport: ViewportSize,
): ProjectedBall {
  const z = Math.max(0, Math.min(1, ball.z));
  // Non-linear perspective depth curve matching an eye-level ~35mm interior lens
  const depthScale = 1 / (1 + z * 0.72);
  const floorNormY = RUG_BACK_Y + (RUG_FRONT_Y - RUG_BACK_Y) * ((depthScale - 1 / 1.72) / (1 - 1 / 1.72));
  const halfWidth = RUG_HALF_WIDTH_BACK + (RUG_HALF_WIDTH_FRONT - RUG_HALF_WIDTH_BACK) * ((depthScale - 1 / 1.72) / (1 - 1 / 1.72));

  const baseRadius = Math.max(18, Math.min(34, viewport.width * 0.025));
  const radiusPx = baseRadius * depthScale;

  const floorScreenY = floorNormY * viewport.height;
  const screenX = (0.5 + ball.x * halfWidth) * viewport.width;
  const liftPx = ball.y * viewport.height * 0.36 * depthScale;
  const screenY = floorScreenY - radiusPx - liftPx;

  return {
    screenX,
    screenY,
    floorScreenY,
    radiusPx,
    depthScale,
    heightNorm: ball.y,
  };
}

/**
 * Unproject a screen cursor position onto the 3D living room rug plane `(x, z)`
 * plus subtle height lift when dragging upward above the sofa line.
 */
export function screenToRoom3D(
  screenX: number,
  screenY: number,
  viewport: ViewportSize,
): { x: number; y: number; z: number } {
  const normY = screenY / Math.max(1, viewport.height);
  const clampedFloorNormY = Math.max(RUG_BACK_Y, Math.min(RUG_FRONT_Y, normY));
  const t = (clampedFloorNormY - RUG_BACK_Y) / (RUG_FRONT_Y - RUG_BACK_Y); // 0 = back, 1 = front

  const minScale = 1 / 1.72;
  const depthScale = minScale + t * (1 - minScale);
  const z = Math.max(0, Math.min(1, (1 / depthScale - 1) / 0.72));

  const halfWidth = RUG_HALF_WIDTH_BACK + (RUG_HALF_WIDTH_FRONT - RUG_HALF_WIDTH_BACK) * t;
  const normX = screenX / Math.max(1, viewport.width) - 0.5;
  const x = Math.max(-1, Math.min(1, normX / Math.max(0.05, halfWidth)));

  // Lifting cursor above the back rug horizon lifts the ball naturally into the air
  const aboveRug = Math.max(0, RUG_BACK_Y - normY);
  const y = Math.min(0.95, 0.06 + aboveRug * 2.1);

  return { x, y, z };
}

export function stepBall3D(
  ball: Ball3DState,
  dtSec: number,
  target?: { x: number; y: number; z: number } | null,
): Ball3DState {
  const dt = Math.min(0.04, Math.max(0.001, dtSec));
  let { x, y, z, vx, vy, vz, rotX, rotZ, squashX, squashY, grabbed } = ball;

  squashX += (1 - squashX) * Math.min(1, dt * 15);
  squashY += (1 - squashY) * Math.min(1, dt * 15);

  if (grabbed && target) {
    vx = (target.x - x) * 14;
    vy = (target.y - y) * 14;
    vz = (target.z - z) * 14;
    x += vx * dt;
    y += vy * dt;
    z += vz * dt;
  } else {
    vy -= GRAVITY_3D * dt;
    vx *= AIR_DRAG;
    vz *= AIR_DRAG;
    x += vx * dt;
    y += vy * dt;
    z += vz * dt;
  }

  // Rolling rotation proportional to ground motion
  rotZ += vx * dt * 3.8;
  rotX += vz * dt * 3.8;

  // Soft 3D rug boundaries (front/back depth & left/right edges)
  if (x < -1) {
    x = -1;
    if (!grabbed) {
      vx = Math.abs(vx) * BOUNCE_RESTITUTION;
      squashX = 0.9;
      squashY = 1.1;
    }
  } else if (x > 1) {
    x = 1;
    if (!grabbed) {
      vx = -Math.abs(vx) * BOUNCE_RESTITUTION;
      squashX = 0.9;
      squashY = 1.1;
    }
  }

  // Soft collision against curved sofa / coffee table base (z = 1) & foreground edge (z = 0)
  if (z < 0) {
    z = 0;
    if (!grabbed) vz = Math.abs(vz) * BOUNCE_RESTITUTION;
  } else if (z > 1) {
    z = 1;
    if (!grabbed) vz = -Math.abs(vz) * BOUNCE_RESTITUTION;
  }

  // Woven rug floor contact & bounce
  if (y <= 0) {
    y = 0;
    if (!grabbed) {
      if (vy < -0.45) {
        const impact = Math.min(0.2, Math.abs(vy) * 0.065);
        squashX = 1 + impact;
        squashY = 1 - impact;
        vy = Math.abs(vy) * BOUNCE_RESTITUTION;
      } else {
        vy = 0;
        vx *= RUG_ROLL_FRICTION;
        vz *= RUG_ROLL_FRICTION;
        if (Math.abs(vx) < 0.015) vx = 0;
        if (Math.abs(vz) < 0.015) vz = 0;
      }
    }
  } else if (y > 1.25) {
    y = 1.25;
    if (!grabbed) vy = -Math.abs(vy) * 0.4;
  }

  return { x, y, z, vx, vy, vz, rotX, rotZ, squashX, squashY, grabbed };
}
