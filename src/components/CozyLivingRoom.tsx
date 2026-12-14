import { useEffect, useRef, useState } from "react";
import livingRoomUrl from "../assets/cozy-living-room.jpg";
import {
  createInitialBall,
  createInitialLeaves,
  stepBallPhysics,
  stepLeafWind,
  type BallState,
  type LeafState,
  type WindSource,
} from "../lib/roomPhysics";

interface CozyLivingRoomProps {
  onFirstInteract?: () => void;
}

interface BranchSpec {
  leafIndex: number;
  baseX: number;
  baseY: number;
  baseRot: number;
  len: number;
  colorDark: string;
  colorLight: string;
  pairs: number;
}

const RIGHT_OLIVE_BRANCHES: BranchSpec[] = [
  { leafIndex: 0, baseX: 92, baseY: 196, baseRot: -48, len: 118, colorDark: "#4B5942", colorLight: "#6E7F61", pairs: 4 },
  { leafIndex: 1, baseX: 106, baseY: 188, baseRot: -24, len: 146, colorDark: "#3F4C37", colorLight: "#627356", pairs: 5 },
  { leafIndex: 2, baseX: 120, baseY: 184, baseRot: -4, len: 162, colorDark: "#536249", colorLight: "#788B6A", pairs: 5 },
  { leafIndex: 3, baseX: 134, baseY: 188, baseRot: 18, len: 140, colorDark: "#43503A", colorLight: "#687A5C", pairs: 4 },
  { leafIndex: 4, baseX: 146, baseY: 196, baseRot: 40, len: 112, colorDark: "#59684E", colorLight: "#7F9171", pairs: 4 },
];

const LEFT_OLIVE_SPRIGS: BranchSpec[] = [
  { leafIndex: 5, baseX: 46, baseY: 198, baseRot: 12, len: 122, colorDark: "#4C5A43", colorLight: "#748667", pairs: 4 },
  { leafIndex: 6, baseX: 60, baseY: 194, baseRot: 32, len: 142, colorDark: "#59684F", colorLight: "#829475", pairs: 5 },
  { leafIndex: 7, baseX: 34, baseY: 196, baseRot: -10, len: 134, colorDark: "#3F4C38", colorLight: "#66785B", pairs: 4 },
];

const DUST_MOTES = [
  { left: "14%", top: "24%", size: 3, delay: "0s", dur: "11s" },
  { left: "22%", top: "42%", size: 2.5, delay: "2.2s", dur: "14s" },
  { left: "31%", top: "30%", size: 3.5, delay: "4.1s", dur: "12s" },
  { left: "18%", top: "58%", size: 2, delay: "1.4s", dur: "15s" },
  { left: "68%", top: "26%", size: 2.5, delay: "3.0s", dur: "13s" },
  { left: "78%", top: "44%", size: 3, delay: "0.7s", dur: "12s" },
];

function OliveBranch({
  spec,
  windAngle,
}: {
  spec: BranchSpec;
  windAngle: number;
}) {
  const totalRot = spec.baseRot + windAngle;
  const leafNodes = [];
  for (let i = 1; i <= spec.pairs; i++) {
    const t = i / (spec.pairs + 0.6);
    const y = -spec.len * t;
    const leafLen = 22 + (1 - Math.abs(t - 0.55)) * 12;
    const leafW = 7.5 + (1 - t) * 2.5;
    leafNodes.push(
      <g key={`l-${i}`} transform={`translate(0, ${y.toFixed(1)}) rotate(-44)`}>
        <path
          d={`M 0 0 C ${-leafW} ${-leafLen * 0.35}, ${-leafW * 0.7} ${-leafLen * 0.85}, 0 ${-leafLen} C ${leafW * 0.7} ${-leafLen * 0.85}, ${leafW} ${-leafLen * 0.35}, 0 0 Z`}
          fill={i % 2 === 0 ? spec.colorLight : spec.colorDark}
        />
      </g>,
      <g key={`r-${i}`} transform={`translate(0, ${(y + 6).toFixed(1)}) rotate(44)`}>
        <path
          d={`M 0 0 C ${-leafW} ${-leafLen * 0.35}, ${-leafW * 0.7} ${-leafLen * 0.85}, 0 ${-leafLen} C ${leafW * 0.7} ${-leafLen * 0.85}, ${leafW} ${-leafLen * 0.35}, 0 0 Z`}
          fill={i % 2 === 0 ? spec.colorDark : spec.colorLight}
        />
      </g>,
    );
  }

  return (
    <g
      transform={`translate(${spec.baseX}, ${spec.baseY}) rotate(${totalRot.toFixed(2)})`}
    >
      {/* Natural tapered woody olive twig */}
      <path
        d={`M 0 0 Q 3 ${(-spec.len * 0.45).toFixed(1)} 0 ${(-spec.len).toFixed(1)}`}
        stroke="#5A4B3C"
        strokeWidth="2.1"
        strokeLinecap="round"
        fill="none"
      />
      {leafNodes}
      {/* Terminal tip leaf */}
      <path
        d={`M 0 ${(-spec.len).toFixed(1)} C -7 ${(-spec.len - 10).toFixed(1)}, -5 ${(-spec.len - 22).toFixed(1)}, 0 ${(-spec.len - 26).toFixed(1)} C 5 ${(-spec.len - 22).toFixed(1)}, 7 ${(-spec.len - 10).toFixed(1)}, 0 ${(-spec.len).toFixed(1)} Z`}
        fill={spec.colorLight}
      />
    </g>
  );
}

export function CozyLivingRoom({ onFirstInteract }: CozyLivingRoomProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [lampOn, setLampOn] = useState(true);
  const [cameraTilt, setCameraTilt] = useState({ rx: 0, ry: 0, tx: 0, ty: 0 });
  const [ball, setBall] = useState<BallState>(() =>
    createInitialBall({ width: 980, height: 640, floorY: 575 }),
  );
  const [leaves, setLeaves] = useState<LeafState[]>(createInitialLeaves);

  const boundsRef = useRef({ width: 980, height: 640, floorY: 575 });
  const ballRef = useRef<BallState>(ball);
  const leavesRef = useRef<LeafState[]>(leaves);
  const cursorRef = useRef<{ x: number; y: number; vx: number; vy: number; active: boolean }>({
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    active: false,
  });
  const grabClickStartRef = useRef<{ x: number; y: number; time: number } | null>(null);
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
      const width = Math.max(320, rect.width);
      const height = Math.max(300, rect.height);
      const floorY = height * 0.90;
      boundsRef.current = { width, height, floorY };

      const b = ballRef.current;
      const newRadius = Math.max(22, Math.min(34, width * 0.027));
      ballRef.current = {
        ...b,
        radius: newRadius,
        x: Math.min(width - newRadius - 16, Math.max(newRadius + 16, b.x)),
        y: Math.min(floorY - newRadius, b.y),
      };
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

      const bounds = boundsRef.current;
      const cur = cursorRef.current;

      cur.vx *= 0.84;
      cur.vy *= 0.84;

      const nextBall = stepBallPhysics(
        ballRef.current,
        bounds,
        dt,
        cur.active ? { x: cur.x, y: cur.y } : null,
      );
      ballRef.current = nextBall;

      const windSources: WindSource[] = [];
      if (cur.active && (Math.abs(cur.vx) > 6 || Math.abs(cur.vy) > 6)) {
        windSources.push({
          x: cur.x,
          y: cur.y,
          vx: cur.vx,
          vy: cur.vy,
          radius: Math.max(220, bounds.width * 0.25),
        });
      }
      if (Math.abs(nextBall.vx) > 35 || Math.abs(nextBall.vy) > 35) {
        windSources.push({
          x: nextBall.x,
          y: nextBall.y,
          vx: nextBall.vx * 0.7,
          vy: nextBall.vy * 0.4,
          radius: 185,
        });
      }

      const nextLeaves = stepLeafWind(
        leavesRef.current,
        bounds,
        windSources,
        now / 1000,
        dt,
      );
      leavesRef.current = nextLeaves;

      setBall(nextBall);
      setLeaves(nextLeaves);

      rafId = window.requestAnimationFrame(loop);
    };

    rafId = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const prev = cursorRef.current;
    const dx = prev.active ? x - prev.x : 0;
    const dy = prev.active ? y - prev.y : 0;

    cursorRef.current = {
      x,
      y,
      vx: Math.max(-2400, Math.min(2400, dx * 52)),
      vy: Math.max(-2400, Math.min(2400, dy * 52)),
      active: true,
    };

    // Smooth 3D camera parallax depth across the photorealistic room
    const nx = (x / Math.max(1, rect.width) - 0.5) * 2;
    const ny = (y / Math.max(1, rect.height) - 0.5) * 2;
    setCameraTilt({
      rx: -ny * 1.4,
      ry: nx * 1.8,
      tx: -nx * 14,
      ty: -ny * 9,
    });

    if ((x > rect.width * 0.76 || x < rect.width * 0.2) && y > rect.height * 0.45 && Math.abs(dx) > 4) {
      markInteracted();
    }
  };

  const handleBallPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    markInteracted();
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    e.currentTarget.setPointerCapture(e.pointerId);
    cursorRef.current = { ...cursorRef.current, x, y, active: true };
    grabClickStartRef.current = { x, y, time: performance.now() };
    ballRef.current = {
      ...ballRef.current,
      grabbed: true,
      scaleX: 1.07,
      scaleY: 0.93,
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

    const start = grabClickStartRef.current;
    const elapsed = start ? performance.now() - start.time : 999;
    const cur = cursorRef.current;
    const moved = start ? Math.hypot(cur.x - start.x, cur.y - start.y) : 999;

    if (elapsed < 220 && moved < 14) {
      ballRef.current = {
        ...ballRef.current,
        grabbed: false,
        vx: (Math.random() - 0.5) * 380,
        vy: -700,
        scaleX: 0.88,
        scaleY: 1.16,
      };
    } else {
      ballRef.current = {
        ...ballRef.current,
        grabbed: false,
        vx: Math.max(-1400, Math.min(1400, cur.vx * 0.68)),
        vy: Math.max(-1250, Math.min(1000, cur.vy * 0.68)),
      };
    }
    grabClickStartRef.current = null;
  };

  const bounds = boundsRef.current;
  const heightAboveFloor = Math.max(0, bounds.floorY - ball.radius - ball.y);
  const shadowScale = Math.max(0.32, 1 - heightAboveFloor / 360);
  const shadowOpacity = Math.max(0.1, 0.38 * shadowScale);

  return (
    <div
      ref={containerRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={() => {
        cursorRef.current.active = false;
        setCameraTilt({ rx: 0, ry: 0, tx: 0, ty: 0 });
        if (ballRef.current.grabbed) {
          ballRef.current = { ...ballRef.current, grabbed: false };
        }
      }}
      className="relative w-full h-full overflow-hidden select-none bg-[#231E19]"
      style={{ perspective: "1400px" }}
    >
      {/* PHOTOREALISTIC 3D LIVING ROOM LAYER WITH GENTLE CAMERA PARALLAX */}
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

      {/* FOREGROUND WIND-REACTIVE OLIVE PLANTER (Bottom-Right 3D Depth Layer) */}
      <div
        className="pointer-events-none absolute -right-4 -bottom-4 z-20 transition-transform duration-300 ease-out"
        style={{
          width: "clamp(190px, 23vw, 290px)",
          height: "clamp(220px, 31vw, 350px)",
          transform: `translate3d(${(cameraTilt.tx * 1.45).toFixed(1)}px, ${(cameraTilt.ty * 1.1).toFixed(1)}px, 0)`,
          filter: "drop-shadow(0 14px 20px rgba(32, 24, 16, 0.28))",
        }}
      >
        <svg viewBox="0 0 210 250" className="w-full h-full overflow-visible">
          <defs>
            <linearGradient id="stonewarePot" x1="0%" y1="0%" x2="100%" y2="25%">
              <stop offset="0%" stopColor="#CFC6B8" />
              <stop offset="48%" stopColor="#B5AA9A" />
              <stop offset="100%" stopColor="#897F71" />
            </linearGradient>
          </defs>
          {RIGHT_OLIVE_BRANCHES.map((spec) => (
            <OliveBranch
              key={spec.leafIndex}
              spec={spec}
              windAngle={leaves[spec.leafIndex]?.angle ?? 0}
            />
          ))}
          <ellipse cx="120" cy="196" rx="44" ry="8" fill="#463A2E" />
          <path
            d="M 74 196 C 68 228, 82 252, 120 252 C 158 252, 172 228, 166 196 Z"
            fill="url(#stonewarePot)"
          />
          <ellipse cx="120" cy="196" rx="46" ry="7" fill="none" stroke="#DDD4C7" strokeWidth="3" />
        </svg>
      </div>

      {/* FOREGROUND WIND-REACTIVE OLIVE SPRIGS (Bottom-Left Subtle Framing) */}
      <div
        className="pointer-events-none absolute -left-6 -bottom-5 z-20 transition-transform duration-300 ease-out"
        style={{
          width: "clamp(130px, 16vw, 200px)",
          height: "clamp(160px, 22vw, 250px)",
          transform: `translate3d(${(cameraTilt.tx * 1.5).toFixed(1)}px, ${(cameraTilt.ty * 1.1).toFixed(1)}px, 0)`,
          filter: "drop-shadow(0 10px 16px rgba(32, 24, 16, 0.24))",
        }}
      >
        <svg viewBox="0 0 150 210" className="w-full h-full overflow-visible">
          {LEFT_OLIVE_SPRIGS.map((spec) => (
            <OliveBranch
              key={spec.leafIndex}
              spec={spec}
              windAngle={leaves[spec.leafIndex]?.angle ?? 0}
            />
          ))}
        </svg>
      </div>

      {/* 3D INTERACTIVE PHYSICS BALL — Ambient Occlusion Rug Shadow */}
      <div
        className="pointer-events-none absolute z-20 rounded-full"
        style={{
          left: `${ball.x}px`,
          top: `${bounds.floorY + 2}px`,
          width: `${ball.radius * 2.3 * shadowScale}px`,
          height: `${Math.max(9, ball.radius * 0.44 * shadowScale)}px`,
          transform: "translate(-50%, -50%)",
          backgroundColor: `rgba(34, 24, 16, ${shadowOpacity.toFixed(3)})`,
          filter: "blur(5px)",
        }}
      />

      {/* 3D INTERACTIVE PHYSICS BALL — Warm Ceramic/Felt Sphere Lit by the Room */}
      <div
        onPointerDown={handleBallPointerDown}
        onPointerUp={handleBallPointerUp}
        title="Click, drag, or toss me across the rug!"
        className={`absolute z-30 rounded-full touch-none ${
          ball.grabbed ? "cursor-grabbing" : "cursor-grab"
        }`}
        style={{
          left: `${ball.x}px`,
          top: `${ball.y}px`,
          width: `${ball.radius * 2}px`,
          height: `${ball.radius * 2}px`,
          transform: `translate(-50%, -50%) scale(${ball.scaleX.toFixed(3)}, ${ball.scaleY.toFixed(3)}) rotate(${ball.rotation.toFixed(2)}rad)`,
          background:
            "radial-gradient(circle at 66% 26%, #F3D1B0 0%, #C88B63 36%, #8F5B3D 74%, #573523 100%)",
          boxShadow: ball.grabbed
            ? "0 18px 30px rgba(34, 22, 14, 0.36), inset -5px -6px 14px rgba(42, 22, 12, 0.42), inset 4px 4px 10px rgba(255, 240, 220, 0.25)"
            : "0 8px 18px rgba(34, 22, 14, 0.30), inset -5px -6px 12px rgba(42, 22, 12, 0.38), inset 4px 4px 8px rgba(255, 240, 220, 0.22)",
        }}
      >
        {/* Subtle spun-yarn seam so physical rotation is visible when rolling */}
        <div
          className="absolute inset-0 rounded-full opacity-25"
          style={{
            background:
              "linear-gradient(125deg, transparent 43%, rgba(255, 245, 232, 0.72) 49%, rgba(255, 245, 232, 0.72) 51%, transparent 57%)",
          }}
        />
        {/* Soft warm lamp specular highlight */}
        <div
          className="absolute top-[14%] right-[18%] w-[24%] h-[16%] rounded-full"
          style={{
            background: "rgba(255, 246, 230, 0.52)",
            filter: "blur(2.5px)",
          }}
        />
      </div>
    </div>
  );
}
