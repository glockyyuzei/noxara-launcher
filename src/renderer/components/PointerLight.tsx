import { useEffect, useRef } from "react";
import { motionAllowed } from "../lib/motion";

// Carries the hero's hover to the rest of the launcher: edges near the pointer light up,
// and small cards act like the island's blocks (the one you touch tilts, the ones
// around it make room). The look itself is in index.css under "Pointer light".

const LIT = ".yz-card, .yz-panel, .yz-instance-card, .yz-hero-panel, .yz-btn-secondary, .yz-titlebar-search, .yz-icon-btn, .yz-nav-item, .yz-shortcut, .yz-sidebar, .yz-titlebar";
const BLOCKS = ".yz-instance-card, .yz-tile, .yz-shortcut";
/** How far the light reaches, in pixels. */
const REACH = 190;
/** How far neighbouring cards move away, in pixels. */
const PUSH = 5;
/** Strongest tilt of the card under the pointer, in degrees. */
const TILT = 3.5;
/** Rows (mods, modpacks, shaders…) are much wider than tall. The same tilt would swing
 * their ends a lot and barely show up and down, so they get their own numbers. */
const ROW_TILT = { up: 9, side: 2.2 };

export function PointerLight() {
  const glowRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let raf = 0;
    let x = 0;
    let y = 0;
    let inside = false;
    let active = new Set<HTMLElement>();

    const clear = (element: HTMLElement) => {
      element.removeAttribute("data-lit");
      for (const name of ["--lit-x", "--lit-y", "--push-x", "--push-y", "--tilt", "--row-tilt"]) element.style.removeProperty(name);
    };

    const update = () => {
      raf = 0;
      const next = new Set<HTMLElement>();
      const moves = motionAllowed();
      // Read every position first, then write, so the browser only lays out once.
      const found: Array<{ element: HTMLElement; rect: DOMRect; dx: number; dy: number }> = [];
      if (inside) {
        // An open dialog covers the page, so only light what is inside it.
        const scope = document.querySelector("dialog[open]") ?? document;
        scope.querySelectorAll<HTMLElement>(LIT).forEach((element) => {
          const rect = element.getBoundingClientRect();
          const dx = Math.max(rect.left - x, 0, x - rect.right);
          const dy = Math.max(rect.top - y, 0, y - rect.bottom);
          if (rect.width && Math.hypot(dx, dy) < REACH) found.push({ element, rect, dx, dy });
        });
      }
      for (const { element, rect, dx, dy } of found) {
        next.add(element);
        const style = element.style;
        element.setAttribute("data-lit", "");
        style.setProperty("--lit-x", `${Math.round(x - rect.left)}px`);
        style.setProperty("--lit-y", `${Math.round(y - rect.top)}px`);
        if (!moves || !element.matches(BLOCKS)) continue;
        const cx = (x - rect.left - rect.width / 2) / (rect.width / 2);
        const cy = (y - rect.top - rect.height / 2) / (rect.height / 2);
        if (dx === 0 && dy === 0) {
          style.setProperty("--push-x", "0px");
          style.setProperty("--push-y", "-3px");
          const angle = Math.min(1, Math.hypot(cx, cy)) * TILT;
          const turn = rect.width > rect.height * 3 ? ROW_TILT : { up: TILT, side: TILT };
          style.setProperty("--row-tilt", `rotateX(${(-cy * turn.up).toFixed(2)}deg) rotateY(${(cx * turn.side).toFixed(2)}deg)`);
          style.setProperty("--tilt", angle > 0.05 ? `${(-cy).toFixed(3)} ${cx.toFixed(3)} 0 ${angle.toFixed(2)}deg` : "none");
        } else {
          const strength = PUSH * (1 - Math.hypot(dx, dy) / REACH);
          const length = Math.hypot(cx, cy) || 1;
          style.setProperty("--push-x", `${((-cx / length) * strength).toFixed(1)}px`);
          style.setProperty("--push-y", `${((-cy / length) * strength).toFixed(1)}px`);
          style.setProperty("--tilt", "none");
          style.setProperty("--row-tilt", "rotateX(0deg) rotateY(0deg)");
        }
      }
      active.forEach((element) => { if (!next.has(element)) clear(element); });
      active = next;
      const glow = glowRef.current;
      if (glow) {
        glow.style.opacity = inside ? "1" : "0";
        glow.style.translate = `${x}px ${y}px`;
      }
    };
    const schedule = () => { if (!raf) raf = requestAnimationFrame(update); };
    const onMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      x = event.clientX;
      y = event.clientY;
      inside = true;
      schedule();
    };
    const onLeave = () => { inside = false; schedule(); };

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("scroll", schedule, { passive: true, capture: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    window.addEventListener("blur", onLeave);
    return () => {
      cancelAnimationFrame(raf);
      active.forEach(clear);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("scroll", schedule, { capture: true });
      document.documentElement.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("blur", onLeave);
    };
  }, []);

  return (
    <div className="yz-sky" aria-hidden="true">
      <div className="yz-sky__glow" ref={glowRef} />
    </div>
  );
}
