import { useEffect, useRef, useState } from "react";
import wallPaintingUrl from "../assets/wall-painting.jpg";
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

const LEAF_SHAPES = [
  { baseX: 74, baseY: 168, baseRot: -44, len: 92, width: 28, color: "#688064", vein: "#89A384" },
  { baseX: 84, baseY: 160, baseRot: -24, len: 112, width: 32, color: "#587054", vein: "#7A9475" },
  { baseX: 98, baseY: 154, baseRot: -6, len: 126, width: 34, color: "#769070", vein: "#9AB394" },
  { baseX: 112, baseY: 158, baseRot: 18, len: 116, width: 31, color: "#5F785B", vein: "#819C7C" },
  { baseX: 124, baseY: 166, baseRot: 42, len: 94, width: 27, color: "#7D9677", vein: "#A2BA9C" },
  { baseX: 92, baseY: 168, baseRot: -62, len: 76, width: 24, color: "#88A081", vein: "#ABC0A5" },
  { baseX: 104, baseY: 152, baseRot: 5, len: 138, width: 30, color: "#4D6449", vein: "#708A6C" },
];

export function CozyLivingRoom({ onFirstInteract }: CozyLivingRoomProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [lampOn, setLampOn] = useState(true);
  const [parallax, setParallax] = useState({ x: 0, y: 0 });
  const [ball, setBall] = useState<BallState>(() =>
    createInitialBall({ width: 980, height: 640, floorY: 560 }),
  );
  const [leaves, setLeaves] = useState<LeafState[]>(createInitialLeaves);

  const boundsRef = useRef({ width: 980, height: 640, floorY: 560 });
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

  // Track responsive room dimensions (including F11 fullscreen)
  useEffect(() => {
    const updateSize = () => {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const width = Math.max(320, rect.width);
      const height = Math.max(300, rect.height);
      const floorY = height * 0.87;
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

  // 60fps lightweight spring & bounce physics loop
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();

    const loop = (now: number) => {
      const dt = Math.min(0.04, (now - lastTime) / 1000);
      lastTime = now;

      const bounds = boundsRef.current;
      const cur = cursorRef.current;

      // Decay cursor velocity gently between mousemove events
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
      if (cur.active && (Math.abs(cur.vx) > 8 || Math.abs(cur.vy) > 8)) {
        windSources.push({
          x: cur.x,
          y: cur.y,
          vx: cur.vx,
          vy: cur.vy,
          radius: Math.max(190, bounds.width * 0.24),
        });
      }
      // Ball moving near the plant also creates a subtle breeze!
      if (Math.abs(nextBall.vx) > 35 || Math.abs(nextBall.vy) > 35) {
        windSources.push({
          x: nextBall.x,
          y: nextBall.y,
          vx: nextBall.vx * 0.65,
          vy: nextBall.vy * 0.4,
          radius: 170,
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
      vx: Math.max(-2400, Math.min(2400, dx * 48)),
      vy: Math.max(-2400, Math.min(2400, dy * 48)),
      active: true,
    };

    // Subtle living-room depth parallax for the framed wall painting
    const nx = (x / Math.max(1, rect.width) - 0.5) * 2;
    const ny = (y / Math.max(1, rect.height) - 0.5) * 2;
    setParallax({ x: nx * 5, y: ny * 3.5 });

    // If brushing across the plant region, mark interacted
    if (x > rect.width * 0.68 && y > rect.height * 0.35 && Math.abs(dx) > 4) {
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
      // Ignore if capture already released
    }

    const start = grabClickStartRef.current;
    const elapsed = start ? performance.now() - start.time : 999;
    const cur = cursorRef.current;
    const moved = start ? Math.hypot(cur.x - start.x, cur.y - start.y) : 999;

    // Quick click tap gives a cheerful playful hop!
    if (elapsed < 220 && moved < 14) {
      ballRef.current = {
        ...ballRef.current,
        grabbed: false,
        vx: (Math.random() - 0.5) * 380,
        vy: -680,
        scaleX: 0.88,
        scaleY: 1.16,
      };
    } else {
      // Flick / toss with cursor momentum
      ballRef.current = {
        ...ballRef.current,
        grabbed: false,
        vx: Math.max(-1350, Math.min(1350, cur.vx * 0.68)),
        vy: Math.max(-1250, Math.min(1000, cur.vy * 0.68)),
      };
    }
    grabClickStartRef.current = null;
  };

  const bounds = boundsRef.current;
  const heightAboveFloor = Math.max(0, bounds.floorY - ball.radius - ball.y);
  const shadowScale = Math.max(0.35, 1 - heightAboveFloor / 360);
  const shadowOpacity = Math.max(0.08, 0.28 * shadowScale);

  return (
    <div
      ref={containerRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={() => {
        cursorRef.current.active = false;
        if (ballRef.current.grabbed) {
          ballRef.current = { ...ballRef.current, grabbed: false };
        }
      }}
      className="relative w-full h-full overflow-hidden select-none"
      style={{
        background: lampOn
          ? "linear-gradient(175deg, #F6F0E6 0%, #EFE6D8 62%, #E7DCCB 100%)"
          : "linear-gradient(175deg, #EAE6DF 0%, #E1DCD3 62%, #D8D2C8 100%)",
        transition: "background 500ms ease",
      }}
    >
      {/* Soft afternoon sunlight diagonal window beams */}
      <div
        className="pointer-events-none absolute inset-0 transition-opacity duration-700"
        style={{
          opacity: lampOn ? 0.72 : 0.35,
          background:
            "linear-gradient(118deg, rgba(255, 249, 235, 0.68) 0%, rgba(255, 248, 232, 0.18) 38%, rgba(255, 248, 232, 0) 64%)",
        }}
      />

      {/* Warm lamp ambient radial glow on the left wall */}
      <div
        className="pointer-events-none absolute -left-16 top-[16%] w-[44%] h-[68%] rounded-full transition-opacity duration-500"
        style={{
          opacity: lampOn ? 0.85 : 0,
          background:
            "radial-gradient(circle, rgba(255, 224, 174, 0.42) 0%, rgba(255, 224, 174, 0.14) 45%, rgba(255, 224, 174, 0) 75%)",
        }}
      />

      {/* Cozy minimalist floor & wooden baseboard */}
      <div
        className="pointer-events-none absolute left-0 right-0 bottom-0"
        style={{
          height: "24%",
          background: "linear-gradient(180deg, #DFCFB9 0%, #D4C0A6 100%)",
          borderTop: "7px solid #EFE7DA",
          boxShadow: "inset 0 6px 14px rgba(84, 64, 44, 0.08)",
        }}
      >
        {/* Subtle pale-oak floorboard lines */}
        <div
          className="w-full h-full opacity-25"
          style={{
            backgroundImage:
              "repeating-linear-gradient(180deg, transparent 0px, transparent 26px, rgba(110, 86, 62, 0.25) 27px)",
          }}
        />
      </div>

      {/* Soft woven oatmeal living room rug */}
      <div
        className="pointer-events-none absolute left-1/2 -translate-x-1/2 bottom-[3%] w-[78%] max-w-[900px] h-[16%] rounded-[999px]"
        style={{
          background: "radial-gradient(ellipse at center, #F3ECE2 0%, #E7DDD0 78%, #DFD3C3 100%)",
          boxShadow: "0 6px 20px rgba(72, 56, 38, 0.09)",
          border: "1px solid rgba(130, 108, 84, 0.16)",
        }}
      />

      {/* Clickable minimalist standing floor lamp (left side) */}
      <button
        type="button"
        onClick={() => {
          setLampOn((prev) => !prev);
          markInteracted();
        }}
        title={lampOn ? "Dim cozy lamp" : "Turn on cozy lamp"}
        className="group absolute left-[6.5%] bottom-[16%] z-10 flex flex-col items-center cursor-pointer focus:outline-none"
        style={{ height: "54%" }}
      >
        {/* Linen lamp shade */}
        <div
          className="relative w-16 h-12 rounded-t-[20px] rounded-b-[6px] transition-all duration-300 group-hover:scale-[1.03]"
          style={{
            background: lampOn
              ? "linear-gradient(180deg, #FBF4E4 0%, #F2DEC0 100%)"
              : "linear-gradient(180deg, #E6DFD4 0%, #D8CFC2 100%)",
            boxShadow: lampOn
              ? "0 8px 34px rgba(240, 186, 104, 0.52), inset 0 -4px 12px rgba(235, 170, 85, 0.3)"
              : "0 4px 12px rgba(45, 38, 32, 0.12)",
            border: "1px solid rgba(120, 96, 70, 0.18)",
          }}
        />
        {/* Slender brass/walnut stem */}
        <div
          className="w-1.5 flex-1"
          style={{
            background: "linear-gradient(90deg, #8B7055 0%, #B49676 50%, #7C6249 100%)",
          }}
        />
        {/* Weighted minimalist base */}
        <div
          className="w-12 h-2.5 rounded-full"
          style={{
            background: "linear-gradient(180deg, #8A6F54 0%, #634E39 100%)",
            boxShadow: "0 4px 10px rgba(45, 36, 26, 0.22)",
          }}
        />
      </button>

      {/* FRAMED WALL PAINTING — User's photo styled as a gallery artwork */}
      <div
        className="pointer-events-none absolute left-1/2 top-[8%] z-10 flex flex-col items-center transition-transform duration-200 ease-out"
        style={{
          transform: `translate(calc(-50% + ${parallax.x.toFixed(1)}px), ${parallax.y.toFixed(1)}px)`,
        }}
      >
        {/* Subtle brass hanging wire */}
        <svg width="88" height="16" viewBox="0 0 88 16" className="-mb-1 opacity-55">
          <circle cx="44" cy="3" r="2.5" fill="#9A7E5B" />
          <line x1="44" y1="3" x2="10" y2="16" stroke="#9A7E5B" strokeWidth="1" />
          <line x1="44" y1="3" x2="78" y2="16" stroke="#9A7E5B" strokeWidth="1" />
        </svg>

        {/* Warm walnut wooden gallery frame */}
        <div
          className="p-[9px] rounded-[5px]"
          style={{
            background: "linear-gradient(135deg, #8A6849 0%, #6A4D34 52%, #553D29 100%)",
            boxShadow:
              "0 18px 34px -10px rgba(48, 36, 24, 0.30), 0 6px 12px rgba(48, 36, 24, 0.14), inset 0 1px 1px rgba(255, 244, 226, 0.35)",
          }}
        >
          {/* Museum off-white archival mat board */}
          <div
            className="p-[12px] sm:p-[15px] rounded-[2px]"
            style={{
              backgroundColor: "#FAF6EE",
              boxShadow: "inset 0 1px 4px rgba(52, 42, 30, 0.16)",
            }}
          >
            {/* Framed artwork with subtle warm painterly finish & glass reflection */}
            <div
              className="relative overflow-hidden rounded-[1px]"
              style={{
                width: "clamp(118px, min(20vw, 28vh), 240px)",
                aspectRatio: "3 / 4",
                boxShadow: "inset 0 0 0 1px rgba(60, 48, 36, 0.18)",
              }}
            >
              <img
                src={wallPaintingUrl}
                alt="Framed living room painting"
                draggable={false}
                className="w-full h-full object-cover object-center"
                style={{
                  filter: "saturate(0.95) contrast(0.97) sepia(0.08) brightness(1.01)",
                }}
              />
              {/* Delicate diagonal gallery glass reflection */}
              <div
                className="absolute inset-0"
                style={{
                  background:
                    "linear-gradient(125deg, rgba(255, 252, 245, 0.22) 0%, rgba(255, 252, 245, 0.04) 38%, rgba(255, 252, 245, 0) 58%)",
                }}
              />
            </div>
          </div>
        </div>

        {/* Tiny minimalist gallery plaque */}
        <div
          className="mt-2 px-2.5 py-0.5 rounded-full text-[9px] tracking-[0.22em] uppercase font-semibold"
          style={{
            backgroundColor: "rgba(245, 239, 229, 0.82)",
            color: "#6E6256",
            border: "1px solid rgba(110, 98, 86, 0.18)",
          }}
        >
          Ya Yey · Lounge
        </div>
      </div>

      {/* Minimalist wooden credenza silhouette behind the lower center */}
      <div
        className="pointer-events-none absolute left-1/2 -translate-x-1/2 bottom-[18%] w-[46%] max-w-[480px] h-[11%] rounded-t-lg"
        style={{
          background: "linear-gradient(180deg, #C7AE8F 0%, #B79B79 100%)",
          boxShadow: "0 12px 22px rgba(60, 44, 28, 0.14), inset 0 2px 0 rgba(255, 247, 234, 0.35)",
          border: "1px solid rgba(98, 76, 52, 0.20)",
        }}
      >
        <div className="absolute inset-y-2 left-1/2 w-px bg-black/10" />
        <div className="absolute -bottom-4 left-6 w-1.5 h-4 rounded-b bg-[#8C7053] -rotate-6" />
        <div className="absolute -bottom-4 right-6 w-1.5 h-4 rounded-b bg-[#8C7053] rotate-6" />
      </div>

      {/* WIND-REACTIVE POTTED BOTANICAL PLANT (Right side) */}
      <div
        className="pointer-events-none absolute right-[4%] bottom-[13%] z-20"
        style={{
          width: "clamp(165px, 23vw, 250px)",
          height: "clamp(210px, 34vw, 320px)",
        }}
      >
        <svg viewBox="0 0 200 250" className="w-full h-full overflow-visible">
          <defs>
            <linearGradient id="terracottaPot" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#D69A7B" />
              <stop offset="45%" stopColor="#C48364" />
              <stop offset="100%" stopColor="#A6694D" />
            </linearGradient>
            <linearGradient id="potRim" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#DFAA8D" />
              <stop offset="100%" stopColor="#B67658" />
            </linearGradient>
          </defs>

          {/* Soft contact shadow under flower pot */}
          <ellipse cx="100" cy="236" rx="46" ry="8" fill="rgba(56, 42, 28, 0.18)" />

          {/* Wind-driven organic stems & leaves */}
          {LEAF_SHAPES.map((shape, idx) => {
            const leafState = leaves[idx];
            const totalRot = shape.baseRot + (leafState?.angle ?? 0);
            const tipY = -shape.len;
            const halfW = shape.width * 0.52;
            return (
              <g
                key={idx}
                transform={`translate(${shape.baseX}, ${shape.baseY}) rotate(${totalRot.toFixed(2)})`}
              >
                {/* Delicate curved stem */}
                <path
                  d={`M 0 0 Q 2 ${tipY * 0.35} 0 ${tipY * 0.92}`}
                  stroke="#53684E"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  fill="none"
                />
                {/* Minimalist botanical leaf blade */}
                <path
                  d={`M 0 ${tipY * 0.22} C ${-halfW} ${tipY * 0.45}, ${-halfW * 0.85} ${tipY * 0.82}, 0 ${tipY} C ${halfW * 0.85} ${tipY * 0.82}, ${halfW} ${tipY * 0.45}, 0 ${tipY * 0.22} Z`}
                  fill={shape.color}
                />
                {/* Soft central leaf vein */}
                <path
                  d={`M 0 ${tipY * 0.25} L 0 ${tipY * 0.92}`}
                  stroke={shape.vein}
                  strokeWidth="1.1"
                  strokeLinecap="round"
                  opacity="0.65"
                />
              </g>
            );
          })}

          {/* Rich soil bed */}
          <ellipse cx="100" cy="170" rx="37" ry="7" fill="#5A4738" />

          {/* Sculptural ceramic terracotta flower pot */}
          <path
            d="M 62 170 L 72 232 Q 100 240 128 232 L 138 170 Z"
            fill="url(#terracottaPot)"
          />
          {/* Rounded pot rim */}
          <rect x="57" y="162" width="86" height="12" rx="6" fill="url(#potRim)" />
        </svg>
      </div>

      {/* INTERACTIVE PHYSICS BALL — Dynamic floor shadow */}
      <div
        className="pointer-events-none absolute z-20 rounded-full"
        style={{
          left: `${ball.x}px`,
          top: `${bounds.floorY}px`,
          width: `${ball.radius * 2.1 * shadowScale}px`,
          height: `${Math.max(8, ball.radius * 0.42 * shadowScale)}px`,
          transform: "translate(-50%, -50%)",
          backgroundColor: `rgba(55, 42, 30, ${shadowOpacity.toFixed(3)})`,
          filter: "blur(4px)",
        }}
      />

      {/* INTERACTIVE PHYSICS BALL — Click to pop, drag to move with cursor, flick to bounce */}
      <div
        onPointerDown={handleBallPointerDown}
        onPointerUp={handleBallPointerUp}
        title="Click, drag, or toss me!"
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
            "radial-gradient(circle at 32% 28%, #E5A584 0%, #C87856 54%, #9D563B 100%)",
          boxShadow: ball.grabbed
            ? "0 14px 26px rgba(68, 42, 26, 0.28), inset -4px -5px 12px rgba(72, 34, 20, 0.26)"
            : "0 6px 14px rgba(68, 42, 26, 0.22), inset -4px -5px 10px rgba(72, 34, 20, 0.24)",
        }}
      >
        {/* Subtle cozy knit/linen stripe accent so spin is visible */}
        <div
          className="absolute inset-0 rounded-full opacity-30"
          style={{
            background:
              "linear-gradient(125deg, transparent 42%, rgba(250, 242, 232, 0.75) 48%, rgba(250, 242, 232, 0.75) 52%, transparent 58%)",
          }}
        />
        {/* Soft matte specular sheen */}
        <div
          className="absolute top-[16%] left-[20%] w-[26%] h-[18%] rounded-full"
          style={{
            background: "rgba(255, 248, 238, 0.45)",
            filter: "blur(2px)",
          }}
        />
      </div>
    </div>
  );
}
