import * as THREE from "three";
import { motionAllowed, onMotionChange } from "../../lib/motion";
import { useLaunchStore } from "../../stores/useLaunchStore";
import { buildMiniWorld, type Vec3 } from "./islandWorld";
import { createIslandField, type IslandField } from "./islandField";
import { makeGlowTexture } from "./islandTextures";

// Draws the islands on the instance cards. Browsers allow only a few 3D canvases, so
// one hidden renderer draws every card in turn and copies the picture to it.

/** Resting view of each island. */
const VIEW = { pitch: 0.34, distance: 43, fov: 26 };
/** How far an island slowly turns left and right by itself. */
const SWAY = 0.32;
const LIGHTS = 3;

interface Card {
  canvas: HTMLCanvasElement;
  context: CanvasRenderingContext2D;
  seed: string;
  field: IslandField | null;
  extras: THREE.Group;
  lights: Vec3[];
  visible: boolean;
  /** Pointer over the picture, from -1 to 1. Null when it is elsewhere. */
  pointer: { x: number; y: number } | null;
  look: { x: number; y: number };
  time: number;
  last: number;
  drawn: boolean;
}

export interface CardIsland {
  setPointer(pointer: { x: number; y: number } | null): void;
  dispose(): void;
}

function createStage() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(VIEW.fov, 2, 1, 120);
  const sun = new THREE.DirectionalLight(0xf2f6ff, 3.1);
  sun.position.set(-9, 20, 14);
  sun.castShadow = true;
  sun.shadow.mapSize.set(512, 512);
  Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 50 });
  sun.shadow.normalBias = 0.08;
  const rim = new THREE.DirectionalLight(0xa9c4e6, 1.5);
  rim.position.set(16, 5, -14);
  // A fixed number of lamps, moved to whichever island is being drawn.
  const lamps = Array.from({ length: LIGHTS }, () => new THREE.PointLight(0xe2efff, 0, 8, 1.6));
  const pointerLight = new THREE.PointLight(0xe2efff, 0, 10, 1.4);
  scene.add(sun, rim, new THREE.HemisphereLight(0xc4d2e4, 0x2a2f38, 1.35), pointerLight, ...lamps);
  return { renderer, scene, camera, sun, lamps, pointerLight, glow: makeGlowTexture() };
}

let stage: ReturnType<typeof createStage> | null = null;
let failed = false;
let raf = 0;
let turn = 0;
let stopWatching: (() => void) | null = null;
const cards = new Set<Card>();
const raycaster = new THREE.Raycaster();
const ray = new THREE.Ray();
const inverse = new THREE.Matrix4();
const mouse = new THREE.Vector2();

function buildCard(card: Card) {
  if (!stage) return;
  const world = buildMiniWorld(card.seed);
  card.field = createIslandField(world);
  card.extras = new THREE.Group();
  card.lights = world.lights.slice(0, LIGHTS).map((l) => ({ x: l.x, y: l.y, z: l.z + l.d / 2 + 1.1 }));
  for (const l of world.lights) {
    const block = new THREE.Mesh(new THREE.BoxGeometry(l.w, l.h, l.d), new THREE.MeshBasicMaterial({ color: 0xe9f1fa }));
    block.position.set(l.x, l.y, l.z);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: stage.glow, color: 0xdcebfa, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    glow.scale.setScalar(2 + Math.max(l.w, l.h) * 1.2);
    glow.position.set(l.x, l.y, l.z + l.d / 2 + 0.7);
    card.extras.add(block, glow);
  }
  card.field.group.add(card.extras);
  card.field.group.visible = false;
  stage.scene.add(card.field.group);
}

function freeCard(card: Card) {
  if (!card.field) return;
  card.extras.traverse((object) => {
    if (object instanceof THREE.Mesh || object instanceof THREE.Sprite) {
      if (object instanceof THREE.Mesh) object.geometry.dispose();
      (object.material as THREE.Material).dispose();
    }
  });
  stage?.scene.remove(card.field.group);
  card.field.dispose();
  card.field = null;
}

function drawCard(card: Card, dt: number) {
  if (!stage) return;
  const width = card.canvas.width;
  const height = card.canvas.height;
  if (!width || !height) return;
  if (!card.field) buildCard(card);
  const field = card.field;
  if (!field) return;
  const { renderer, scene, camera, lamps, pointerLight } = stage;

  const size = renderer.getSize(new THREE.Vector2());
  if (size.x < width || size.y < height) renderer.setSize(Math.max(size.x, width), Math.max(size.y, height), false);

  card.time += dt;
  const ease = 1 - Math.exp(-dt * 6);
  card.look.x += ((card.pointer?.x ?? 0) - card.look.x) * ease;
  card.look.y += ((card.pointer?.y ?? 0) - card.look.y) * ease;
  const yaw = 0.42 + Math.sin(card.time * 0.35) * SWAY + card.look.x * 0.3;
  const pitch = VIEW.pitch - card.look.y * 0.14;
  // Narrow pictures need more distance to fit the whole island.
  const distance = VIEW.distance * Math.max(1, 1.12 / (width / height));
  camera.aspect = width / height;
  camera.position.set(
    distance * Math.cos(pitch) * Math.sin(yaw), 1.1 + distance * Math.sin(pitch), distance * Math.cos(pitch) * Math.cos(yaw)
  );
  camera.lookAt(0, 1.1, 0);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();

  field.group.visible = true;
  field.group.position.y = Math.sin(card.time * 0.8) * 0.16;
  field.group.updateMatrixWorld();
  let hit: Vec3 | null = null;
  if (card.pointer && Math.abs(card.pointer.x) <= 1 && Math.abs(card.pointer.y) <= 1) {
    raycaster.setFromCamera(mouse.set(card.pointer.x, card.pointer.y), camera);
    ray.copy(raycaster.ray).applyMatrix4(inverse.copy(field.group.matrixWorld).invert());
    hit = field.raycast(ray);
  }
  field.setTime(card.time);
  field.step(dt, hit);
  lamps.forEach((lamp, i) => {
    const at = card.lights[i];
    lamp.intensity = at ? 11 : 0;
    if (at) lamp.position.set(at.x, at.y, at.z);
  });
  pointerLight.position.copy(field.pointer).multiplyScalar(0.86);
  pointerLight.intensity = field.heat() * 26;

  renderer.shadowMap.needsUpdate = true;
  renderer.setViewport(0, 0, width, height);
  renderer.setScissor(0, 0, width, height);
  renderer.setScissorTest(true);
  renderer.render(scene, camera);
  field.group.visible = false;
  card.context.clearRect(0, 0, width, height);
  // WebGL counts from the bottom, a 2D canvas from the top.
  const source = renderer.domElement;
  card.context.drawImage(source, 0, source.height - height, width, height, 0, 0, width, height);
  card.drawn = true;
}

function frame(now: number) {
  raf = 0;
  if (!stage) return;
  const playing = useLaunchStore.getState().runningInstanceIds.size > 0;
  const moving = motionAllowed() && !document.hidden && !playing;
  turn += 1;
  let built = false;
  let index = 0;
  for (const card of cards) {
    index += 1;
    if (!card.visible) continue;
    if (!card.drawn) {
      // One new island per frame, so opening a page full of cards does not stutter.
      if (built) continue;
      built = true;
      drawCard(card, 0);
      card.last = now;
      continue;
    }
    // Idle islands take turns; the one being touched runs at full speed.
    const busy = card.pointer !== null || (card.field?.heat() ?? 0) > 0.01;
    if (!moving || (!busy && (turn + index) % 3 !== 0)) continue;
    drawCard(card, Math.min((now - card.last) / 1000, 0.05));
    card.last = now;
  }
  const waiting = [...cards].some((card) => card.visible && !card.drawn);
  if (waiting || (moving && [...cards].some((card) => card.visible))) wake();
}

function wake() {
  if (!raf && stage) raf = requestAnimationFrame(frame);
}

/** Puts a 3D island on a card. Returns null when 3D is not available on this computer. */
export function addCardIsland(canvas: HTMLCanvasElement, seed: string): CardIsland | null {
  const context = canvas.getContext("2d");
  if (failed || !context) return null;
  if (!stage) {
    try {
      stage = createStage();
    } catch {
      failed = true;
      return null;
    }
    const offMotion = onMotionChange(wake);
    const offLaunch = useLaunchStore.subscribe(wake);
    document.addEventListener("visibilitychange", wake);
    stopWatching = () => {
      offMotion();
      offLaunch();
      document.removeEventListener("visibilitychange", wake);
    };
  }
  const card: Card = {
    canvas, context, seed, field: null, extras: new THREE.Group(), lights: [], visible: false, pointer: null,
    look: { x: 0, y: 0 }, time: (seed.charCodeAt(0) + seed.charCodeAt(seed.length - 1)) % 18, last: 0, drawn: false,
  };
  cards.add(card);

  const resize = () => {
    const ratio = Math.min(window.devicePixelRatio || 1, 1.75);
    const width = Math.round(canvas.clientWidth * ratio);
    const height = Math.round(canvas.clientHeight * ratio);
    if (!width || !height || (canvas.width === width && canvas.height === height)) return;
    canvas.width = width;
    canvas.height = height;
    card.drawn = false;
    wake();
  };
  const sizes = new ResizeObserver(resize);
  sizes.observe(canvas);
  const views = new IntersectionObserver(([entry]) => {
    card.visible = entry.isIntersecting;
    // Islands scrolled out of view give their memory back.
    if (!card.visible) { freeCard(card); card.drawn = false; }
    wake();
  }, { rootMargin: "80px" });
  views.observe(canvas);

  return {
    setPointer(pointer) {
      card.pointer = pointer;
      wake();
    },
    dispose() {
      sizes.disconnect();
      views.disconnect();
      freeCard(card);
      cards.delete(card);
      // Changing page removes every card and adds new ones, so wait before cleaning up.
      window.setTimeout(() => {
        if (cards.size || !stage) return;
        cancelAnimationFrame(raf);
        raf = 0;
        stopWatching?.();
        stage.glow.dispose();
        stage.sun.dispose();
        stage.renderer.dispose();
        stage.renderer.forceContextLoss();
        stage = null;
      }, 4000);
    },
  };
}
