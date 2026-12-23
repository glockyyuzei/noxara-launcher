import type { PointerEvent, ReactNode } from "react";
import { motionAllowed } from "../lib/motion";

/** The visible part of the main launch button. Flat in its slot at rest, a solid 3D block
 * that turns toward the pointer once it is lifted out. The button around it stays still,
 * so it never slips away while clicking. */
export function LaunchBlock({ children }: { children: ReactNode }) {
  return (
    <span className="yz-launch-block">
      <span className="yz-launch-block__shadow" aria-hidden="true" />
      <span className="yz-launch-block__side yz-launch-block__side--bottom" aria-hidden="true" />
      <span className="yz-launch-block__side yz-launch-block__side--top" aria-hidden="true" />
      <span className="yz-launch-block__side yz-launch-block__side--left" aria-hidden="true" />
      <span className="yz-launch-block__side yz-launch-block__side--right" aria-hidden="true" />
      <span className="yz-launch-block__front">{children}</span>
    </span>
  );
}

/** Spread on the button or link that holds a LaunchBlock. */
export const launchBlockEvents = {
  onPointerMove(event: PointerEvent<HTMLElement>) {
    if (!motionAllowed()) return;
    const element = event.currentTarget;
    const rect = element.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const y = ((event.clientY - rect.top) / rect.height) * 2 - 1;
    element.style.setProperty("--turn-y", `${(x * 15).toFixed(1)}deg`);
    element.style.setProperty("--turn-x", `${(-y * 16).toFixed(1)}deg`);
    element.style.setProperty("--shine", `${((x + 1) * 50).toFixed(0)}%`);
  },
  onPointerLeave(event: PointerEvent<HTMLElement>) {
    for (const name of ["--turn-x", "--turn-y", "--shine"]) event.currentTarget.style.removeProperty(name);
  },
};
