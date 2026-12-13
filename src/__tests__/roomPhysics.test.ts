import { describe, expect, it } from "vitest";
import {
  createInitialBall,
  createInitialLeaves,
  stepBallPhysics,
  stepLeafWind,
} from "../lib/roomPhysics";

describe("cozy living room physics", () => {
  it("moves the grabbed ball smoothly toward the cursor", () => {
    const bounds = { width: 980, height: 640, floorY: 560 };
    const ball = { ...createInitialBall(bounds), grabbed: true };
    const next = stepBallPhysics(ball, bounds, 0.016, { x: 600, y: 240 });
    expect(next.x).toBeGreaterThan(ball.x);
    expect(next.y).toBeLessThan(ball.y);
  });

  it("bounces the released ball off the floor with squash deformation", () => {
    const bounds = { width: 980, height: 640, floorY: 560 };
    const falling = {
      ...createInitialBall(bounds),
      y: bounds.floorY - 26,
      vy: 600,
      grabbed: false,
    };
    const next = stepBallPhysics(falling, bounds, 0.016, null);
    expect(next.vy).toBeLessThan(0);
    expect(next.scaleX).toBeGreaterThan(1);
    expect(next.scaleY).toBeLessThan(1);
  });

  it("bends potted plant leaves in the direction of horizontal cursor wind", () => {
    const bounds = { width: 1000, height: 640 };
    const leaves = createInitialLeaves();

    const blownRight = stepLeafWind(
      leaves,
      bounds,
      [{ x: 840, y: 380, vx: 900, vy: 0, radius: 260 }],
      0,
      0.016,
    );
    expect(blownRight[2].angularVelocity).toBeGreaterThan(0);

    const blownLeft = stepLeafWind(
      leaves,
      bounds,
      [{ x: 840, y: 380, vx: -900, vy: 0, radius: 260 }],
      0,
      0.016,
    );
    expect(blownLeft[2].angularVelocity).toBeLessThan(0);
  });
});
