import { useEffect, useRef, useState } from "react";
import { use3dEnabled } from "../lib/use3dEnabled";
import type { CardIsland } from "./island/cardIslands";

const COVERS = ["vanilla", "fabric", "forge", "neoforge", "quilt"];

/** A small 3D island. Every instance gets its own, made from its id, so it is different
 * from the others but stays the same each time. A still picture is used when 3D is off. */
export function InstanceCover({
  seed,
  className = "",
  compact = false,
  label,
}: {
  seed: string;
  className?: string;
  compact?: boolean;
  label?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const enabled = use3dEnabled();
  const [unavailable, setUnavailable] = useState(false);
  const live = enabled && !unavailable;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!live || !canvas) return;
    let island: CardIsland | null = null;
    let cancelled = false;
    // The link that opens the instance covers the picture, so listen on the whole card.
    const area = canvas.closest<HTMLElement>(".yz-instance-card") ?? canvas;
    const onMove = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      island?.setPointer({
        x: ((event.clientX - rect.left) / rect.width) * 2 - 1,
        y: Math.max(-1.5, 1 - ((event.clientY - rect.top) / rect.height) * 2),
      });
    };
    const onLeave = () => island?.setPointer(null);
    import("./island/cardIslands")
      .then(({ addCardIsland }) => {
        if (cancelled) return;
        island = addCardIsland(canvas, seed);
        if (!island) setUnavailable(true);
      })
      .catch(() => { if (!cancelled) setUnavailable(true); });
    area.addEventListener("pointermove", onMove);
    area.addEventListener("pointerleave", onLeave);
    return () => {
      cancelled = true;
      area.removeEventListener("pointermove", onMove);
      area.removeEventListener("pointerleave", onLeave);
      island?.dispose();
    };
  }, [live, seed]);

  const still = COVERS[[...seed].reduce((sum, char) => sum + char.charCodeAt(0), 0) % COVERS.length];
  return (
    <div className={`yz-cover relative overflow-hidden ${className}`}>
      {live
        ? <canvas ref={canvasRef} className="yz-cover__island yz-cover__island--live" aria-hidden="true" />
        : <img src={`./covers/${still}.webp`} alt="" draggable={false} className="yz-cover__island" />}
      {!compact && label && (
        <span className="absolute bottom-3 left-4 text-xs text-noxara-muted">{label}</span>
      )}
    </div>
  );
}
