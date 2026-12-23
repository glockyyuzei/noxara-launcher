import * as THREE from "three";
import { motionAllowed, onMotionChange } from "../../lib/motion";
import { buildIslandWorld, seededRandom, type Vec3 } from "./islandWorld";
import { createIslandField } from "./islandField";
import { createIslandBackdrop } from "./islandBackdrop";
import { makeGateTexture, makeGlowTexture, makeMistTexture } from "./islandTextures";

// ---- Easy settings ---------------------------------------------------------
/** How much the camera follows the pointer. 0 turns it off. */
const CAMERA_FOLLOW = 0.17;
const VIEW = { yaw: 0.4, pitch: 0.24, distance: 48, fov: 30 };
/** Where the island sits across the hero: 0.5 is the middle, 1 is the right edge. */
const ISLAND_X = 0.67;
const PLAY_BUTTONS = ".yz-launch-btn, .yz-icon-btn-play";
const GATE = { x: 4.5, y: 5, z: -3.4 };
const TARGET = new THREE.Vector3(0, 0.9, 0);
// ----------------------------------------------------------------------------

export interface HoverIslandOptions {
  /** Called when WebGL is missing or crashes, so the page can show the still image. */
  onFailure: () => void;
  paused: boolean;
  /** Blocks fly together when the scene first opens. */
  intro: boolean;
}
export interface HoverIslandHandle {
  setPaused(paused: boolean): void;
  dispose(): void;
}

export function createHoverIsland(
  canvas: HTMLCanvasElement,
  container: HTMLElement,
  options: HoverIslandOptions
): HoverIslandHandle {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  } catch {
    options.onFailure();
    return { setPaused() {}, dispose() {} };
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(VIEW.fov, 1, 1, 300);
  const island = new THREE.Group();
  scene.add(island);
  const backdrop = createIslandBackdrop(VIEW.yaw);
  scene.add(backdrop.group);

  const sun = new THREE.DirectionalLight(0xf2f6ff, 3.1);
  sun.position.set(-9, 20, 14);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 1, far: 60 });
  sun.shadow.normalBias = 0.06;
  sun.shadow.bias = -0.0006;
  const rim = new THREE.DirectionalLight(0xa9c4e6, 1.5);
  rim.position.set(16, 5, -14);
  scene.add(sun, rim, new THREE.HemisphereLight(0xc4d2e4, 0x2a2f38, 1.35));

  const field = createIslandField(buildIslandWorld());
  island.add(field.group);

  // ---- Arch, lantern, glow -------------------------------------------------
  const glowMap = makeGlowTexture();
  const makeGlow = (size: number, opacity: number, color: number, depthTest = true) => {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowMap, color, opacity, transparent: true, depthWrite: false, depthTest, blending: THREE.AdditiveBlending,
    }));
    sprite.scale.setScalar(size);
    island.add(sprite);
    return sprite;
  };
  const gate = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 4),
    new THREE.MeshBasicMaterial({ map: makeGateTexture() })
  );
  gate.position.set(4.5, 4.5, -4.2);
  island.add(gate);
  const gateGlow = makeGlow(6.5, 0.34, 0xc9dcf0);
  gateGlow.position.set(4.5, 4.5, -3.3);
  const gateLight = new THREE.PointLight(0xcfe2f7, 16, 8, 1.8);
  gateLight.position.set(4.5, 4.3, -2.6);
  island.add(gateLight);

  const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.85, 0.7), new THREE.MeshBasicMaterial({ color: 0xffe6bd }));
  const lampCap = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.16, 0.9), new THREE.MeshLambertMaterial({ color: 0x33353a }));
  lamp.position.set(-7, 2.9, 4);
  lampCap.position.set(-7, 3.4, 4);
  island.add(lamp, lampCap);
  makeGlow(3.4, 0.42, 0xffd9a0).position.set(-7, 2.9, 4.4);
  const lampLight = new THREE.PointLight(0xffc98a, 12, 7, 1.8);
  lampLight.position.set(-6.4, 2.6, 4.8);
  island.add(lampLight);

  // Follows the pointer: the light that appears to leak from inside the island.
  const pointerGlow = makeGlow(13, 0, 0xdcebfa, false);
  const pointerLight = new THREE.PointLight(0xe2efff, 0, 11, 1.4);
  island.add(pointerLight);

  // ---- Mist and dust -------------------------------------------------------
  const rng = seededRandom(512);
  const mistMap = makeMistTexture();
  const mist = Array.from({ length: 9 }, (_, i) => {
    const front = i % 3 === 0;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: mistMap, color: 0xaab8c8, transparent: true, depthWrite: false, opacity: front ? 0.2 : 0.32,
    }));
    sprite.scale.set(17 + rng() * 11, 7 + rng() * 4, 1);
    const x = -18 + rng() * 36;
    sprite.position.set(x, -9.5 + rng() * 3.5, front ? 9 : -9 - rng() * 5);
    scene.add(sprite);
    return { sprite, x, phase: rng() * 6.28, speed: 0.05 + rng() * 0.08 };
  });
  const DUST = 70;
  const dustStart = Float32Array.from({ length: DUST * 3 }, (_, i) => (rng() - 0.5) * [36, 24, 22][i % 3]);
  const dustGeometry = new THREE.BufferGeometry();
  dustGeometry.setAttribute("position", new THREE.BufferAttribute(dustStart.slice(), 3).setUsage(THREE.DynamicDrawUsage));
  const dust = new THREE.Points(dustGeometry, new THREE.PointsMaterial({
    map: glowMap, color: 0xe4eefa, size: 0.42, transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  dust.frustumCulled = false;
  scene.add(dust);

  // ---- Pointer -------------------------------------------------------------
  const pointer = new THREE.Vector2();
  const look = { x: 0, y: 0 };
  const lookTarget = { x: 0, y: 0 };
  const drag = { active: false, lastX: 0, yaw: 0, target: 0 };
  let over = false;
  let gateOpen = false;
  let hit: Vec3 | null = null;
  const raycaster = new THREE.Raycaster();
  const localRay = new THREE.Ray();
  const inverse = new THREE.Matrix4();

  const findHit = () => {
    // Pointing at a play button opens the arch, wherever the button is on the page.
    if (gateOpen) { hit = GATE; return; }
    if (!over) { hit = null; return; }
    raycaster.setFromCamera(pointer, camera);
    localRay.copy(raycaster.ray).applyMatrix4(inverse.copy(island.matrixWorld).invert());
    hit = field.raycast(localRay);
  };

  const onMove = (event: PointerEvent) => {
    const rect = canvas.getBoundingClientRect();
    pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, 1 - ((event.clientY - rect.top) / rect.height) * 2);
    over = true;
    if (drag.active) {
      drag.target = THREE.MathUtils.clamp(drag.target - (event.clientX - drag.lastX) * 0.006, -1.1, 1.1);
      drag.lastX = event.clientX;
    }
  };
  const onLeave = () => {
    if (drag.active) return;
    over = false;
  };
  // The camera follows the pointer across the whole launcher, not only over the island.
  const onWindowMove = (event: PointerEvent) => {
    lookTarget.x = (event.clientX / window.innerWidth) * 2 - 1;
    lookTarget.y = 1 - (event.clientY / window.innerHeight) * 2;
    gateOpen = event.target instanceof Element && event.target.closest(PLAY_BUTTONS) !== null;
  };
  const onWindowLeave = () => {
    lookTarget.x = lookTarget.y = 0;
    gateOpen = false;
  };
  const onDown = (event: PointerEvent) => {
    onMove(event);
    drag.active = true;
    drag.lastX = event.clientX;
    canvas.setPointerCapture(event.pointerId);
    canvas.style.cursor = "grabbing";
  };
  const onUp = (event: PointerEvent) => {
    drag.active = false;
    drag.target = 0; // the island swings back to its resting angle
    canvas.style.cursor = "";
    if (event.pointerType !== "mouse") onLeave(); // a finger leaves nothing hovering
  };

  let introPending = options.intro;

  // ---- Frame ---------------------------------------------------------------
  const placeCamera = () => {
    const yaw = VIEW.yaw + look.x * CAMERA_FOLLOW + drag.yaw;
    const pitch = VIEW.pitch - look.y * CAMERA_FOLLOW * 0.55;
    camera.position.set(
      TARGET.x + VIEW.distance * Math.cos(pitch) * Math.sin(yaw),
      TARGET.y + VIEW.distance * Math.sin(pitch),
      TARGET.z + VIEW.distance * Math.cos(pitch) * Math.cos(yaw)
    );
    camera.lookAt(TARGET);
    camera.updateMatrixWorld();
  };

  let time = 0;
  function update(dt: number) {
    time += dt;
    field.setTime(time);
    const ease = 1 - Math.exp(-dt * 4);
    look.x += (lookTarget.x - look.x) * ease;
    look.y += (lookTarget.y - look.y) * ease;
    drag.yaw += (drag.target - drag.yaw) * (1 - Math.exp(-dt * (drag.active ? 12 : 3)));
    island.position.y = Math.sin(time * 0.5) * 0.18;
    island.updateMatrixWorld();
    placeCamera();
    findHit();
    if (field.step(dt, hit, drag.active)) renderer.shadowMap.needsUpdate = true;

    const heat = field.heat();
    pointerGlow.position.copy(field.pointer);
    pointerGlow.material.opacity = heat * 0.4;
    pointerLight.position.copy(field.pointer).multiplyScalar(0.86);
    pointerLight.intensity = heat * 34;

    backdrop.setTime(time);
    gateGlow.material.opacity = 0.34 + Math.sin(time * 0.9) * 0.06;
    for (const m of mist) m.sprite.position.x = m.x + Math.sin(time * m.speed + m.phase) * 3;
    const positions = dustGeometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < DUST; i += 1) {
      const fallBy = (dustStart[i * 3 + 1] + 12 + 24 - ((time * (0.25 + (i % 7) * 0.05)) % 24)) % 24;
      positions.setXY(i, dustStart[i * 3] + Math.sin(time * 0.4 + i) * 0.8, fallBy - 12);
    }
    positions.needsUpdate = true;
  }

  // ---- Loop: only runs while the hero can be seen and motion is allowed ------
  let paused = options.paused;
  let inView = true;
  let disposed = false;
  let raf = 0;
  let last = 0;

  const still = () => !motionAllowed();
  const canRun = () => !disposed && !paused && inView && !document.hidden && !still();
  const draw = () => renderer.render(scene, camera);
  const frame = (now: number) => {
    raf = 0;
    if (!canRun()) return;
    if (introPending) {
      introPending = false;
      field.scatter();
    }
    const dt = last ? Math.min((now - last) / 1000, 0.05) : 1 / 60;
    last = now;
    update(dt);
    draw();
    raf = requestAnimationFrame(frame);
  };
  const sync = () => {
    if (disposed) return;
    if (canRun()) {
      if (!raf) { last = 0; raf = requestAnimationFrame(frame); }
      return;
    }
    cancelAnimationFrame(raf);
    raf = 0;
    if (still()) {
      // No motion: one finished picture, with every block in place.
      field.settle();
      renderer.shadowMap.needsUpdate = true;
      hit = null;
      over = false;
      gateOpen = false;
      look.x = look.y = lookTarget.x = lookTarget.y = drag.yaw = drag.target = 0;
      pointerGlow.material.opacity = pointerLight.intensity = 0;
    }
    placeCamera();
    draw();
  };

  const resize = () => {
    const { width, height } = container.getBoundingClientRect();
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // On narrow shapes, widen the lens so the sides of the island are not cut off.
    const fit = Math.min(1, camera.aspect / 2.05);
    camera.fov = 2 * THREE.MathUtils.radToDeg(Math.atan(Math.tan(THREE.MathUtils.degToRad(VIEW.fov / 2)) / fit));
    camera.setViewOffset(width, height, (0.5 - ISLAND_X) * width, 0, width, height);
    backdrop.setSize(canvas.width, canvas.height);
    if (!raf) sync();
  };

  const onContextLost = (event: Event) => {
    event.preventDefault();
    if (!disposed) options.onFailure();
  };
  window.addEventListener("pointermove", onWindowMove, { passive: true });
  document.documentElement.addEventListener("pointerleave", onWindowLeave);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerleave", onLeave);
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onUp);
  canvas.addEventListener("webglcontextlost", onContextLost);
  document.addEventListener("visibilitychange", sync);
  const applyTheme = () => {
    const light = document.documentElement.dataset.theme === "light";
    backdrop.setTheme(light);
    mist.forEach((m) => m.sprite.material.color.set(light ? 0xf4f6f8 : 0x8a95a1));
    if (!raf) sync();
  };
  const themeWatch = new MutationObserver(applyTheme);
  themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  const stopMotionWatch = onMotionChange(sync);
  const sizeObserver = new ResizeObserver(resize);
  sizeObserver.observe(container);
  const viewObserver = new IntersectionObserver(([entry]) => { inView = entry.isIntersecting; sync(); });
  viewObserver.observe(container);
  renderer.shadowMap.needsUpdate = true;
  applyTheme();
  resize();

  return {
    setPaused(next) { paused = next; sync(); },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      sizeObserver.disconnect();
      viewObserver.disconnect();
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("pointermove", onWindowMove);
      document.documentElement.removeEventListener("pointerleave", onWindowLeave);
      stopMotionWatch();
      themeWatch.disconnect();
      field.dispose();
      scene.traverse((object) => {
        if (object instanceof THREE.InstancedMesh) object.dispose();
        if (object instanceof THREE.Mesh || object instanceof THREE.Points || object instanceof THREE.Sprite) {
          object.geometry.dispose();
          const material = object.material as THREE.MeshBasicMaterial;
          material.map?.dispose();
          material.dispose();
        }
      });
      sun.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
