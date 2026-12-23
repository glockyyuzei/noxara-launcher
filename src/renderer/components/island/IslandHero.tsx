import { useEffect, useRef, useState } from "react";
import { createHoverIsland, type HoverIslandHandle } from "./hoverIslandScene";
import { IslandFallback } from "./IslandFallback";

// The blocks fly together once per launcher session, not on every visit to Home.
let introPlayed = false;

/** Floating 3D island. Blocks near the pointer push outward and light leaks through. */
export default function IslandHero({ paused = false }: { paused?: boolean }) {
  const holderRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<HoverIslandHandle | null>(null);
  const pausedRef = useRef(paused);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    pausedRef.current = paused;
    sceneRef.current?.setPaused(paused);
  }, [paused]);

  useEffect(() => {
    const holder = holderRef.current;
    if (!holder) return;
    // A fresh canvas per mount: a canvas cannot be reused once its context is released.
    const canvas = document.createElement("canvas");
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", "Floating block island with a tree, a stone arch and a waterfall");
    holder.appendChild(canvas);
    sceneRef.current = createHoverIsland(canvas, holder, {
      paused: pausedRef.current,
      intro: !introPlayed,
      onFailure: () => setFailed(true),
    });
    const played = window.setTimeout(() => { introPlayed = true; }, 1500);
    return () => {
      window.clearTimeout(played);
      sceneRef.current?.dispose();
      sceneRef.current = null;
      canvas.remove();
    };
  }, []);

  if (failed) return <IslandFallback />;
  return <div className="yz-island" ref={holderRef} />;
}
