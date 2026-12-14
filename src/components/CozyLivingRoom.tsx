import { useRef, useState } from "react";
import livingRoomUrl from "../assets/cozy-living-room.jpg";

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
  const interactedRef = useRef(false);

  const markInteracted = () => {
    if (!interactedRef.current) {
      interactedRef.current = true;
      onFirstInteract?.();
    }
  };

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
  };

  return (
    <div
      ref={containerRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={() => {
        setCameraTilt({ rx: 0, ry: 0, tx: 0, ty: 0 });
      }}
      className="relative w-full h-full overflow-hidden select-none bg-[#231E19]"
      style={{ perspective: "1400px" }}
    >
      {/* PHOTOREALISTIC 3D LIVING ROOM SPACE WITH SUBTLE CAMERA PARALLAX */}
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
    </div>
  );
}
