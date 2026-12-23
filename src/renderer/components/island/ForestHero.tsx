import { useEffect, useRef } from "react";
import { CinematicForestBackdrop } from "./IslandFallback";

/**
 * Previous Home hero, kept as a spare. Not used right now.
 * Cinematic animated hero over the supplied high-quality Minecraft forest still.
 * The leaves and fireflies are independently simulated and rendered every frame
 * using the browser's Canvas API. This is NOT an animated image or a GIF.
 *
 * Keeping the atmospheric photo as the backdrop is intentional: the previous
 * procedurally built island was far below the quality of the provided reference.
 * Real interactive 3D of comparable quality would need a custom textured world.
 */

type FallingLeaf = {
  x: number;
  y: number;
  speed: number;
  drift: number;
  sway: number;
  size: number;
  twist: number;
  phase: number;
  tint: string;
  depth: number;
};

type Firefly = {
  x: number;
  y: number;
  seed: number;
  radius: number;
  wander: number;
  glow: number;
  warmth: boolean;
};

type AnimationControl = { setPaused: (next: boolean) => void };

// Deterministic distribution prevents visible changes every time the page remounts.
function seededRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function createGlowSprite(color: string): HTMLCanvasElement {
  const sprite = document.createElement("canvas");
  sprite.width = sprite.height = 64;
  const ctx = sprite.getContext("2d");
  if (!ctx) return sprite;
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 31);
  gradient.addColorStop(0, "rgba(255,255,245,0.97)");
  gradient.addColorStop(0.08, color);
  gradient.addColorStop(0.18, color.replace("0.85", "0.42"));
  gradient.addColorStop(0.52, color.replace("0.85", "0.10"));
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  return sprite;
}

export default function ForestHero({ paused = false }: { paused?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const controlRef = useRef<AnimationControl | null>(null);

  useEffect(() => {
    controlRef.current?.setPaused(paused);
  }, [paused]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = canvas?.parentElement;
    const ctx = canvas?.getContext("2d", { alpha: true });
    if (!canvas || !container || !ctx) return;

    const random = seededRandom(0x4e4f5841);
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const glowWarm = createGlowSprite("rgba(255,204,124,0.85)");
    const glowCool = createGlowSprite("rgba(185,218,243,0.85)");
    const leaves: FallingLeaf[] = [];
    const fireflies: Firefly[] = [];
    const colors = ["#737d70", "#8b8875", "#596b68", "#a49b87", "#657774"];
    let width = 1;
    let height = 1;
    let pausedNow = paused;
    let documentVisible = document.visibilityState === "visible";
    let inView = true;
    let stopped = false;
    let raf = 0;
    let lastStamp = 0;
    let lastDraw = 0;
    let elapsed = 0;

    const makeParticles = () => {
      leaves.length = 0;
      fireflies.length = 0;
      for (let i = 0; i < 24; i++) {
        leaves.push({
          x: random() * width,
          y: random() * height,
          speed: 7 + random() * 18,
          drift: -7 + random() * 14,
          sway: 5 + random() * 17,
          size: 1.2 + random() * 3.1,
          twist: random() * 6.28,
          phase: random() * 6.28,
          tint: colors[Math.floor(random() * colors.length)],
          depth: 0.5 + random() * 0.9,
        });
      }
      for (let i = 0; i < 27; i++) {
        fireflies.push({
          x: (0.10 + random() * 0.84) * width,
          y: (0.16 + random() * 0.76) * height,
          seed: random() * 6.28,
          radius: 1.3 + random() * 1.5,
          wander: 4 + random() * 22,
          glow: 0.22 + random() * 0.45,
          warmth: random() > 0.22,
        });
      }
    };

    const resize = () => {
      const bounds = container.getBoundingClientRect();
      width = Math.max(1, bounds.width);
      height = Math.max(1, bounds.height);
      const dpr = Math.min(window.devicePixelRatio || 1, 1.65);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      makeParticles();
    };

    const animationAllowed = () =>
      !pausedNow &&
      documentVisible &&
      inView &&
      !motionQuery.matches &&
      !document.documentElement.classList.contains("noxara-no-anim");

    const render = () => {
      ctx.clearRect(0, 0, width, height);

      // Leaves move through 2D space independently; the curved oscillation and
      // alternating width imitate a slow leaf tumble instead of a linear GIF loop.
      for (const leaf of leaves) {
        const wave = Math.sin(elapsed * (0.65 + leaf.depth * 0.4) + leaf.phase);
        const x = leaf.x + wave * leaf.sway;
        const y = leaf.y;
        const angle = elapsed * (0.5 + leaf.depth * 0.6) + leaf.twist;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.sin(angle) * 0.5);
        ctx.scale(0.55 + Math.abs(Math.cos(angle)) * 0.45, 1);
        ctx.globalAlpha = 0.27 + 0.43 * leaf.depth;
        ctx.fillStyle = leaf.tint;
        const s = leaf.size;
        ctx.beginPath();
        ctx.moveTo(-s * 1.8, 0);
        ctx.quadraticCurveTo(-s * 0.25, -s * 1.65, s * 1.5, -s * 0.35);
        ctx.quadraticCurveTo(s * 0.45, s * 1.2, -s * 1.8, 0);
        ctx.fill();
        ctx.restore();
      }

      // Each firefly has its own wandering orbit and asynchronous brightness
      // curve. Their glows are pre-rendered into tiny textures for low CPU cost.
      ctx.globalCompositeOperation = "screen";
      for (const fly of fireflies) {
        const theta = elapsed * (0.30 + fly.radius * 0.04) + fly.seed;
        const x = fly.x + Math.sin(theta) * fly.wander + Math.cos(theta * 0.44) * 7;
        const y = fly.y + Math.cos(theta * 0.77) * fly.wander * 0.62;
        const twinkle = 0.5 + 0.5 * Math.sin(elapsed * (1.0 + fly.radius * 0.35) + fly.seed * 4);
        ctx.globalAlpha = fly.glow * (0.38 + twinkle * 0.62);
        const diameter = 15 + fly.radius * 8;
        const sprite = fly.warmth ? glowWarm : glowCool;
        ctx.drawImage(sprite, x - diameter / 2, y - diameter / 2, diameter, diameter);
      }
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
    };

    const tick = (stamp: number) => {
      raf = 0;
      if (!animationAllowed() || stopped) return;
      // The 60 fps cap limits work; simulation uses elapsed time, so animation
      // speed remains consistent even when individual frames are dropped.
      if (stamp - lastDraw >= 1000 / 60) {
        const dt = lastStamp ? Math.min((stamp - lastStamp) / 1000, 0.05) : 0;
        lastStamp = stamp;
        lastDraw = stamp;
        elapsed += dt;
        for (const leaf of leaves) {
          leaf.y += leaf.speed * dt * leaf.depth;
          leaf.x += (leaf.drift + Math.sin(elapsed * 0.6 + leaf.phase) * 5) * dt;
          if (leaf.y > height + 12 || leaf.x < -25 || leaf.x > width + 25) {
            leaf.y = -15 - random() * 28;
            leaf.x = random() * width;
          }
        }
        render();
      }
      raf = requestAnimationFrame(tick);
    };

    const sync = () => {
      if (animationAllowed() && !stopped) {
        if (!raf) {
          lastStamp = 0;
          raf = requestAnimationFrame(tick);
        }
      } else {
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        lastStamp = 0;
        if (motionQuery.matches || document.documentElement.classList.contains("noxara-no-anim")) {
          ctx.clearRect(0, 0, width, height);
        }
      }
    };

    const onVisibility = () => {
      documentVisible = document.visibilityState === "visible";
      sync();
    };
    const rootObserver = new MutationObserver(sync);
    rootObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    const visibleObserver = new IntersectionObserver((entries) => {
      inView = entries[0]?.isIntersecting ?? true;
      sync();
    });
    const sizeObserver = new ResizeObserver(() => {
      resize();
      sync();
    });

    controlRef.current = { setPaused(next) { pausedNow = next; sync(); } };
    resize();
    sizeObserver.observe(container);
    visibleObserver.observe(container);
    motionQuery.addEventListener("change", sync);
    document.addEventListener("visibilitychange", onVisibility);
    sync();

    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      controlRef.current = null;
      sizeObserver.disconnect();
      visibleObserver.disconnect();
      rootObserver.disconnect();
      motionQuery.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", onVisibility);
    };
    // Initialize the renderer exactly once; pause changes are forwarded through
    // controlRef without destroying and rebuilding particle distributions.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="yz-cinematic-forest" data-paused={paused ? "true" : "false"}>
      <CinematicForestBackdrop />
      <canvas
        className="yz-cinematic-forest__particles"
        ref={canvasRef}
        role="img"
        aria-label="Ambient animated Minecraft forest with gently drifting leaves and fireflies"
      />
    </div>
  );
}
