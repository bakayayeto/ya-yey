import { describe, expect, it } from "vitest";
import {
  createInitialBall3D,
  projectBall3D,
  screenToRoom3D,
  stepBall3D,
} from "../lib/roomPhysics";

describe("3D living room floor-plane physics", () => {
  const viewport = { width: 1200, height: 720 };

  it("shrinks and rises along the perspective floor as depth z increases toward the sofa", () => {
    const front = projectBall3D({ ...createInitialBall3D(), z: 0.05 }, viewport);
    const back = projectBall3D({ ...createInitialBall3D(), z: 0.95 }, viewport);
    expect(back.radiusPx).toBeLessThan(front.radiusPx);
    expect(back.floorScreenY).toBeLessThan(front.floorScreenY);
  });

  it("moves a grabbed ball smoothly toward the 3D rug target", () => {
    const start = { ...createInitialBall3D(), grabbed: true };
    const target = screenToRoom3D(860, 560, viewport);
    const next = stepBall3D(start, 0.016, target);
    expect(next.x).toBeGreaterThan(start.x);
    expect(next.z).toBeGreaterThan(start.z);
  });

  it("bounces a falling ball off the woven rug with realistic squash deformation", () => {
    const falling = {
      ...createInitialBall3D(),
      y: 0.01,
      vy: -2.2,
      grabbed: false,
    };
    const next = stepBall3D(falling, 0.016, null);
    expect(next.y).toBe(0);
    expect(next.vy).toBeGreaterThan(0);
    expect(next.squashX).toBeGreaterThan(1);
    expect(next.squashY).toBeLessThan(1);
  });
});
