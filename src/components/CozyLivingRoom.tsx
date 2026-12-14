import { useEffect, useRef, useState } from "react";
import livingRoomUrl from "../assets/cozy-living-room.jpg";
import {
  createInitialBall3D,
  projectBall3D,
  screenToRoom3D,
  stepBall3D,
  type Ball3DState,
} from "../lib/roomPhysics";

interface CozyLivingRoomProps {
  onFirstInteract?: () => void;
}

const DUST_MOTES = [
  { left: "14%", top: "24%", size: 3, delay: "0s", dur: "11s" },
  { left: "22%", top: "42%", size: 2.5, delay: "2.2s", dur: "14s" },
  { left: "31%", top: "30%", size: 3.5, delay: "4.1s", dur: "12s" },
  { left: "18%", top: "58%", size: 2, delay: "1.4s", dur: "15s" },
  { left: "68%", top: "26%", size: 2.5, delay: "3.0s", dur: "13s" },
  { left: "78%", top: "44%", size: 3, delay: "0.7s", dur: "12s" },
];

export function CozyLivingRoom({ onFirstInteract }: CozyLivingRoomProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [lampOn, setLampOn] = useState(true);
  const [cameraTilt, setCameraTilt] = useState({ rx: 0, ry: 0, tx: 0, ty: 0 });
  const [viewport, setViewport] = useState({ width: 980, height: 640 });
  const [ball, setBall] = useState<Ball3DState>(createInitialBall3D);

  const viewportRef = useRef({ width: 980, height: 640 });
  const ballRef = useRef<Ball3DState>(ball);
  const target3DRef = useRef<{ x: number; y: number; z: number } | null>(null);
  const dragHistoryRef = useRef<Array<{ x: number; z: number; t: number }>>([]);
  const grabStartRef = useRef<{ sx: number; sy: number; t: number } | null>(null);
  const interactedRef = useRef(false);

  const markInteracted = () => {
    if (!interactedRef.current) {
      interactedRef.current = true;
      onFirstInteract?.();
    }
  };

  useEffect(() => {
    const updateSize = () => {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const next = {
        width: Math.max(320, rect.width),
        height: Math.max(300, rect.height),
      };
      viewportRef.current = next;
      setViewport(next);
    };

    updateSize();
    window.addEventListener("resize", updateSize);
    return () => window.removeEventListener("resize", updateSize);
  }, []);

  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();

    const loop = (now: number) => {
      const dt = Math.min(0.04, (now - lastTime) / 1000);
      lastTime = now;

      const nextBall = stepBall3D(ballRef.current, dt, target3DRef.current);
      ballRef.current = nextBall;
      setBall(nextBall);

      rafId = window.requestAnimationFrame(loop);
    };

    rafId = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    const nx = (sx / Math.max(1, rect.width) - 0.5) * 2;
    const ny = (sy / Math.max(1, rect.height) - 0.5) * 2;
    setCameraTilt({
      rx: -ny * 1.4,
      ry: nx * 1.8,
      tx: -nx * 14,
      ty: -ny * 9,
    });

    if (ballRef.current.grabbed) {
      const pt = screenToRoom3D(sx, sy, viewportRef.current);
      target3DRef.current = pt;
      const now = performance.now();
      const hist = dragHistoryRef.current;
      hist.push({ x: pt.x, z: pt.z, t: now });
      if (hist.length > 6) hist.shift();
    }
  };

  const handleBallPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    markInteracted();
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = screenToRoom3D(sx, sy, viewportRef.current);
    target3DRef.current = { x: pt.x, y: Math.max(0.08, pt.y), z: pt.z };
    dragHistoryRef.current = [{ x: pt.x, z: pt.z, t: performance.now() }];
    grabStartRef.current = { sx, sy, t: performance.now() };
    ballRef.current = {
      ...ballRef.current,
      grabbed: true,
      squashX: 1.06,
      squashY: 0.94,
    };
  };

  const handleBallPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (!ballRef.current.grabbed) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Safe no-op
    }

    const rect = containerRef.current?.getBoundingClientRect();
    const sx = rect ? e.clientX - rect.left : 0;
    const sy = rect ? e.clientY - rect.top : 0;
    const start = grabStartRef.current;
    const elapsed = start ? performance.now() - start.t : 999;
    const movedPx = start ? Math.hypot(sx - start.sx, sy - start.sy) : 999;

    if (elapsed < 220 && movedPx < 14) {
      // Gentle playful hop straight up in 3D space
      ballRef.current = {
        ...ballRef.current,
        grabbed: false,
        vx: (Math.random() - 0.5) * 0.9,
        vy: 1.9,
        vz: (Math.random() - 0.5) * 0.5,
        squashX: 0.9,
        squashY: 1.14,
      };
    } else {
      // Compute natural 3D toss velocity across the rug (left/right & depth)
      const hist = dragHistoryRef.current;
      let vx = 0;
      let vz = 0;
      if (hist.length >= 2) {
        const first = hist[0];
        const last = hist[hist.length - 1];
        const dt = Math.max(0.016, (last.t - first.t) / 1000);
        vx = Math.max(-3.2, Math.min(3.2, ((last.x - first.x) / dt) * 0.55));
        vz = Math.max(-2.6, Math.min(2.6, ((last.z - first.z) / dt) * 0.55));
      }
      ballRef.current = {
        ...ballRef.current,
        grabbed: false,
        vx,
        vy: Math.max(0.3, ballRef.current.y * 0.8),
        vz,
      };
    }

    target3DRef.current = null;
    grabStartRef.current = null;
    dragHistoryRef.current = [];
  };

  const proj = projectBall3D(ball, viewport);
  const aoOpacity = Math.max(0.06, (0.48 - proj.heightNorm * 0.38) * (lampOn ? 1 : 0.72));
  const castShadowScale = Math.max(0.45, 1 - proj.heightNorm * 0.55);
  // Directional cast shadow stretches subtly away from the right-hand standing floor lamp
  const castOffsetX = -(proj.radiusPx * 0.42 + proj.heightNorm * 28);
  // Subtle lighting shift: warmer & brighter near the right-side lamp, softer deeper in room
  const ballBrightness = (lampOn ? 1.0 : 0.74) * (0.9 + (ball.x + 1) * 0.06) * (1 - ball.z * 0.08);
  const highlightX = Math.round(68 - ball.x * 10);
  // Depth-matched parallax so the ball stays physically planted ON the 3D rug
  const depthParallaxMul = 1.0 + (1 - ball.z) * 0.22;
  const ballParallaxX = cameraTilt.tx * depthParallaxMul;
  const ballParallaxY = cameraTilt.ty * depthParallaxMul;

  return (
    <div
      ref={containerRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={() => {
        setCameraTilt({ rx: 0, ry: 0, tx: 0, ty: 0 });
        if (ballRef.current.grabbed) {
          ballRef.current = { ...ballRef.current, grabbed: false };
          target3DRef.current = null;
        }
      }}
      className="relative w-full h-full overflow-hidden select-none bg-[#231E19]"
      style={{ perspective: "1400px" }}
    >
      {/* PHOTOREALISTIC 3D LIVING ROOM SPACE */}
      <div
        className="absolute inset-0 transition-transform duration-300 ease-out will-change-transform"
        style={{
          transform: `scale(1.055) rotateX(${cameraTilt.rx.toFixed(2)}deg) rotateY(${cameraTilt.ry.toFixed(2)}deg) translate3d(${cameraTilt.tx.toFixed(1)}px, ${cameraTilt.ty.toFixed(1)}px, 0)`,
        }}
      >
        <img
          src={livingRoomUrl}
          alt="Cozy minimalist living room with framed wall painting"
          draggable={false}
          className="w-full h-full object-cover object-center transition-all duration-700"
          style={{
            filter: lampOn
              ? "brightness(1.0) saturate(1.02) contrast(1.01)"
              : "brightness(0.76) saturate(0.88) contrast(1.05)",
          }}
        />

        {/* Interactive invisible hotspot directly over the standing floor lamp on the right */}
        <button
          type="button"
          onClick={() => {
            setLampOn((prev) => !prev);
            markInteracted();
          }}
          title={lampOn ? "Dim cozy floor lamp" : "Turn on cozy floor lamp"}
          className="absolute cursor-pointer rounded-xl focus:outline-none transition-opacity"
          style={{
            left: "78.5%",
            top: "31%",
            width: "13%",
            height: "21%",
            background: lampOn
              ? "radial-gradient(circle, rgba(255, 224, 166, 0.16) 0%, rgba(255, 224, 166, 0) 70%)"
              : "transparent",
          }}
        />
      </div>

      {/* Warm golden lamp bloom overlay when lamp is lit */}
      <div
        className="pointer-events-none absolute inset-0 transition-opacity duration-700"
        style={{
          opacity: lampOn ? 0.55 : 0,
          background:
            "radial-gradient(circle at 84% 42%, rgba(255, 214, 148, 0.22) 0%, rgba(255, 214, 148, 0.05) 32%, transparent 60%)",
        }}
      />

      {/* Subtle floating sunlit dust motes */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {DUST_MOTES.map((m, idx) => (
          <span
            key={idx}
            className="absolute rounded-full bg-[#FFF7E6]/50 animate-pulse"
            style={{
              left: m.left,
              top: m.top,
              width: `${m.size}px`,
              height: `${m.size}px`,
              animationDelay: m.delay,
              animationDuration: m.dur,
              filter: "blur(0.6px)",
            }}
          />
        ))}
      </div>

      {/* 3D FLOOR-PLANE BALL — Soft Directional Cast Shadow on the Woven Rug */}
      <div
        className="pointer-events-none absolute z-20 rounded-full"
        style={{
          left: `${proj.screenX + ballParallaxX + castOffsetX}px`,
          top: `${proj.floorScreenY + ballParallaxY + 1}px`,
          width: `${proj.radiusPx * 2.55 * castShadowScale}px`,
          height: `${Math.max(7, proj.radiusPx * 0.42 * castShadowScale)}px`,
          transform: "translate(-50%, -50%)",
          background:
            "radial-gradient(ellipse at center, rgba(36, 26, 18, 0.42) 0%, rgba(36, 26, 18, 0.16) 52%, rgba(36, 26, 18, 0) 100%)",
          opacity: lampOn ? 0.9 : 0.55,
          filter: `blur(${(3 + proj.heightNorm * 9).toFixed(1)}px)`,
        }}
      />

      {/* 3D FLOOR-PLANE BALL — Tight Ambient Occlusion Contact Shadow on Rug Fibers */}
      <div
        className="pointer-events-none absolute z-20 rounded-full"
        style={{
          left: `${proj.screenX + ballParallaxX}px`,
          top: `${proj.floorScreenY + ballParallaxY}px`,
          width: `${proj.radiusPx * 1.45 * castShadowScale}px`,
          height: `${Math.max(4, proj.radiusPx * 0.24 * castShadowScale)}px`,
          transform: "translate(-50%, -50%)",
          backgroundColor: `rgba(26, 18, 12, ${aoOpacity.toFixed(3)})`,
          filter: `blur(${(1.8 + proj.heightNorm * 6).toFixed(1)}px)`,
        }}
      />

      {/* 3D FLOOR-PLANE BALL — Matte Woven Bouclé / Warm Leather Sphere Inside the 3D Room */}
      <div
        onPointerDown={handleBallPointerDown}
        onPointerUp={handleBallPointerUp}
        title="Click to bounce, drag deeper or closer on the rug!"
        className={`absolute z-25 rounded-full touch-none overflow-hidden ${
          ball.grabbed ? "cursor-grabbing" : "cursor-grab"
        }`}
        style={{
          left: `${proj.screenX + ballParallaxX}px`,
          top: `${proj.screenY + ballParallaxY}px`,
          width: `${proj.radiusPx * 2}px`,
          height: `${proj.radiusPx * 2}px`,
          transform: `translate(-50%, -50%) scale(${ball.squashX.toFixed(3)}, ${ball.squashY.toFixed(3)})`,
          filter: `brightness(${ballBrightness.toFixed(3)})`,
          // Realistic warm suede/stoneware palette harmonized directly with the living room's walnut & taupe pillows
          background: `radial-gradient(circle at ${highlightX}% 28%, #E4CCB2 0%, #B79474 32%, #7D5E44 70%, #443122 100%)`,
          boxShadow: [
            // Soft warm floor bounce light on the lower hemisphere from the cream rug
            "inset 0 -6px 12px rgba(235, 222, 204, 0.24)",
            // Subtle cool daylight rim on the left side from the sheer curtains
            "inset 5px 1px 10px rgba(226, 236, 245, 0.22)",
            // Deep side core shadow opposite the floor lamp
            "inset -6px -5px 14px rgba(32, 22, 14, 0.45)",
          ].join(", "),
        }}
      >
        {/* Subtle stitched suede/linen panels that visibly rotate in 3D as the ball rolls */}
        <svg
          viewBox="0 0 100 100"
          className="w-full h-full pointer-events-none opacity-35"
          style={{
            transform: `rotate(${ball.rotZ.toFixed(2)}rad)`,
          }}
        >
          <defs>
            <filter id="wovenGrain">
              <feTurbulence
                type="fractalNoise"
                baseFrequency="0.85"
                numOctaves="2"
                stitchTiles="stitch"
              />
              <feColorMatrix type="saturate" values="0" />
            </filter>
          </defs>
          {/* Matte tactile suede/bouclé micro-grain */}
          <rect
            width="100"
            height="100"
            filter="url(#wovenGrain)"
            opacity="0.32"
          />
          {/* Curved stitched seam arcs */}
          <path
            d={`M -10 ${(50 + Math.sin(ball.rotX) * 24).toFixed(1)} Q 50 ${(18 + Math.cos(ball.rotX) * 20).toFixed(1)} 110 ${(50 - Math.sin(ball.rotX) * 24).toFixed(1)}`}
            stroke="rgba(52, 36, 24, 0.45)"
            strokeWidth="1.6"
            fill="none"
          />
          <path
            d={`M ${(50 + Math.cos(ball.rotX) * 22).toFixed(1)} -10 Q ${(22 + Math.sin(ball.rotX) * 18).toFixed(1)} 50 ${(50 - Math.cos(ball.rotX) * 22).toFixed(1)} 110`}
            stroke="rgba(246, 235, 220, 0.35)"
            strokeWidth="1.3"
            fill="none"
          />
        </svg>

        {/* Soft diffused warm lamp reflection (no plastic glossy glare) */}
        <div
          className="pointer-events-none absolute top-[15%] right-[19%] w-[28%] h-[20%] rounded-full"
          style={{
            background: lampOn
              ? "rgba(255, 241, 218, 0.34)"
              : "rgba(235, 238, 242, 0.16)",
            filter: "blur(4px)",
          }}
        />
      </div>
    </div>
  );
}
