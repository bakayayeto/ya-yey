export interface BallState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  rotation: number;
  scaleX: number;
  scaleY: number;
  grabbed: boolean;
}

export interface RoomBounds {
  width: number;
  height: number;
  floorY: number;
}

export interface LeafState {
  id: number;
  angle: number;
  angularVelocity: number;
  stiffness: number;
  damping: number;
  phase: number;
  /** Anchor position relative to the room (normalized 0..1) */
  normX: number;
  normY: number;
}

const GRAVITY = 1550; // px/s^2
const RESTITUTION = 0.64;
const FLOOR_FRICTION = 0.965;
const AIR_DRAG = 0.996;

export function createInitialBall(bounds: RoomBounds): BallState {
  const radius = Math.max(22, Math.min(32, bounds.width * 0.028));
  return {
    x: bounds.width * 0.24,
    y: bounds.floorY - radius,
    vx: 0,
    vy: 0,
    radius,
    rotation: 0,
    scaleX: 1,
    scaleY: 1,
    grabbed: false,
  };
}

export function stepBallPhysics(
  ball: BallState,
  bounds: RoomBounds,
  dtSec: number,
  cursor?: { x: number; y: number } | null,
): BallState {
  const dt = Math.min(0.04, Math.max(0.001, dtSec));
  let { x, y, vx, vy, radius, rotation, scaleX, scaleY, grabbed } = ball;

  // Gently relax squash-and-stretch back toward 1.0
  scaleX += (1 - scaleX) * Math.min(1, dt * 14);
  scaleY += (1 - scaleY) * Math.min(1, dt * 14);

  if (grabbed && cursor) {
    // Tactile spring follow toward cursor while held
    const dx = cursor.x - x;
    const dy = cursor.y - y;
    vx = dx * 18;
    vy = dy * 18;
    x += vx * dt;
    y += vy * dt;
    rotation += (vx * dt) / Math.max(12, radius);
  } else {
    vy += GRAVITY * dt;
    vx *= AIR_DRAG;
    vy *= AIR_DRAG;
    x += vx * dt;
    y += vy * dt;
    rotation += (vx * dt) / Math.max(12, radius);
  }

  // Soft wall collisions
  const minX = radius + 16;
  const maxX = Math.max(minX, bounds.width - radius - 16);
  const minY = radius + 16;
  const maxY = Math.max(minY, bounds.floorY - radius);

  if (x < minX) {
    x = minX;
    if (!grabbed) {
      vx = Math.abs(vx) * RESTITUTION;
      scaleX = 0.88;
      scaleY = 1.12;
    }
  } else if (x > maxX) {
    x = maxX;
    if (!grabbed) {
      vx = -Math.abs(vx) * RESTITUTION;
      scaleX = 0.88;
      scaleY = 1.12;
    }
  }

  if (y < minY) {
    y = minY;
    if (!grabbed) {
      vy = Math.abs(vy) * RESTITUTION;
    }
  } else if (y > maxY) {
    y = maxY;
    if (!grabbed) {
      if (Math.abs(vy) > 95) {
        const impact = Math.min(0.24, Math.abs(vy) / 2400);
        scaleX = 1 + impact;
        scaleY = 1 - impact;
        vy = -Math.abs(vy) * RESTITUTION;
      } else {
        vy = 0;
        vx *= FLOOR_FRICTION;
        if (Math.abs(vx) < 4) vx = 0;
      }
    }
  }

  return { x, y, vx, vy, radius, rotation, scaleX, scaleY, grabbed };
}

export function createInitialLeaves(): LeafState[] {
  return [
    // Right foreground stoneware olive planter branches
    { id: 0, angle: 0, angularVelocity: 0, stiffness: 26, damping: 3.9, phase: 0.0, normX: 0.86, normY: 0.78 },
    { id: 1, angle: 0, angularVelocity: 0, stiffness: 22, damping: 3.5, phase: 0.8, normX: 0.89, normY: 0.70 },
    { id: 2, angle: 0, angularVelocity: 0, stiffness: 29, damping: 4.2, phase: 1.6, normX: 0.92, normY: 0.65 },
    { id: 3, angle: 0, angularVelocity: 0, stiffness: 20, damping: 3.3, phase: 2.4, normX: 0.94, normY: 0.73 },
    { id: 4, angle: 0, angularVelocity: 0, stiffness: 25, damping: 3.8, phase: 3.2, normX: 0.96, normY: 0.80 },
    // Left foreground trailing olive sprigs near curtain daylight
    { id: 5, angle: 0, angularVelocity: 0, stiffness: 23, damping: 3.6, phase: 1.2, normX: 0.07, normY: 0.78 },
    { id: 6, angle: 0, angularVelocity: 0, stiffness: 19, damping: 3.2, phase: 2.7, normX: 0.11, normY: 0.72 },
    { id: 7, angle: 0, angularVelocity: 0, stiffness: 27, damping: 4.0, phase: 4.1, normX: 0.05, normY: 0.66 },
  ];
}

export interface WindSource {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
}

/**
 * Step damped harmonic spring physics for each botanical leaf under cursor-driven wind.
 * Sweeping the cursor left bends leaves left; sweeping right rustles them right.
 */
export function stepLeafWind(
  leaves: LeafState[],
  bounds: { width: number; height: number },
  windSources: WindSource[],
  timeSec: number,
  dtSec: number,
): LeafState[] {
  const dt = Math.min(0.04, Math.max(0.001, dtSec));

  return leaves.map((leaf) => {
    const lx = leaf.normX * bounds.width;
    const ly = leaf.normY * bounds.height;

    let windTorque = Math.sin(timeSec * 1.15 + leaf.phase) * 0.9;

    for (const src of windSources) {
      const dx = lx - src.x;
      const dy = ly - src.y;
      const dist = Math.hypot(dx, dy);
      if (dist < src.radius) {
        const proximity = 1 - dist / src.radius;
        const falloff = proximity * proximity;
        // Horizontal cursor sweep acts directly like a gust of wind pushing the leaf
        const gust = (src.vx * 0.085 + src.vy * 0.012) * falloff;
        windTorque += Math.max(-180, Math.min(180, gust));
      }
    }

    const springAccel = -leaf.stiffness * leaf.angle - leaf.damping * leaf.angularVelocity + windTorque;
    const nextVel = Math.max(-240, Math.min(240, leaf.angularVelocity + springAccel * dt));
    const nextAngle = Math.max(-34, Math.min(34, leaf.angle + nextVel * dt));

    return {
      ...leaf,
      angle: nextAngle,
      angularVelocity: nextVel,
    };
  });
}
