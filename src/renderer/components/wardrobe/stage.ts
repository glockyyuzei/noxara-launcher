import * as THREE from "three";
import { motionAllowed } from "../../lib/motion";
import { PlayerModel, type SkinModel } from "../skin-viewer/playerModel";
import { createCloak } from "./cloak";

// The showcase of the wardrobe: the player on a podium of blocks, and a small moving picture for every cloak.
// The page around it only says what to wear.

export interface Look { id: string; picture: string; glow: boolean }
export type Side = "back" | "front";
const YAW: Record<Side, number> = { back: Math.PI - 0.5, front: 0.45 };
const TILE = [240, 264] as const;

function lights(scene: THREE.Scene) {
  const key = new THREE.DirectionalLight(0xffffff, 2.5); key.position.set(16, 34, 30);
  const rimA = new THREE.DirectionalLight(0xdfeaff, 3.6); rimA.position.set(-26, 16, -22);
  const rimB = new THREE.DirectionalLight(0xdfeaff, 2.2); rimB.position.set(28, 8, -20);
  scene.add(key, rimA, rimB, new THREE.HemisphereLight(0xe3ebf6, 0x2c3038, 1.7));
}
function setup(canvas: HTMLCanvasElement | OffscreenCanvas) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
  return r;
}
const dice = (n: number) => { const x = Math.sin(n * 78.233 + 1.7) * 43758.5453; return x - Math.floor(x); };

/** A round floor of stone blocks with a bright ring. Around it a few blocks float. Putting on a cloak sends a wave through it. */
function podium() {
  const SIZE = 2, R = 8.4, spots: Array<{ x: number; z: number; r: number; ring: boolean; seed: number }> = [];
  for (let x = -9; x <= 9; x++) for (let z = -9; z <= 9; z++) {
    const r = Math.hypot(x, z); if (r > R) continue;
    spots.push({ x: x * SIZE, z: z * SIZE, r: r / R, ring: r > R - 1.15, seed: dice(x * 31 + z * 7) });
  }
  const FLOAT = 22, all = spots.length * 2 + FLOAT;
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.9 }), all), glow = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xe9f1fa }), spots.filter((s) => s.ring).length);
  mesh.frustumCulled = glow.frustumCulled = false; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); glow.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const color = new THREE.Color(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), at = new THREE.Vector3(), big = new THREE.Vector3();
  spots.forEach((s, i) => { mesh.setColorAt(i, color.setScalar(0.06 + s.seed * 0.05)); mesh.setColorAt(spots.length + i, color.setScalar(0.03 + s.seed * 0.03)); });
  for (let i = 0; i < FLOAT; i++) mesh.setColorAt(spots.length * 2 + i, color.setScalar(0.07 + dice(i) * 0.14));
  return {
    group: new THREE.Group().add(mesh, glow),
    /** wave is the time since a cloak was put on, in seconds. */
    tick(t: number, wave: number) {
      let bright = 0;
      spots.forEach((s, i) => {
        // The wave runs from the middle to the edge.
        const d = wave * 1.7 - s.r, up = d > 0 && d < 0.75 ? Math.sin((d / 0.75) * Math.PI) * 1.5 * (1 - s.r * 0.35) : 0, y = up - 1 + (s.ring ? 0.12 : 0);
        mesh.setMatrixAt(i, m.compose(at.set(s.x, y, s.z), q.identity(), big.set(SIZE * 0.97, SIZE, SIZE * 0.97)));
        // Below it hangs an uneven underside, like the islands.
        const deep = 1 + (1 - s.r) * 5 + s.seed * 2; mesh.setMatrixAt(spots.length + i, m.compose(at.set(s.x, y - 1 - deep / 2, s.z), q, big.set(SIZE * 0.97, deep, SIZE * 0.97)));
        if (s.ring) glow.setMatrixAt(bright++, m.compose(at.set(s.x, y + 0.99, s.z), q, big.set(SIZE * 0.5, 0.08, SIZE * 0.5)));
      });
      for (let i = 0; i < FLOAT; i++) {
        // They stay behind the player and drift from side to side.
        const a = Math.PI + dice(i + 40) * Math.PI + Math.sin(t * 0.08 + i) * 0.16, r = 21 + dice(i + 9) * 16, size = 0.5 + dice(i + 3) * 1.5;
        mesh.setMatrixAt(spots.length * 2 + i, m.compose(at.set(Math.cos(a) * r, 2 + dice(i + 77) * 34 + Math.sin(t * 0.6 + i) * 0.9, Math.sin(a) * r), q.setFromEuler(e.set(t * 0.2 * dice(i), t * 0.25 * dice(i + 5), i)), big.setScalar(size)));
      }
      mesh.instanceMatrix.needsUpdate = glow.instanceMatrix.needsUpdate = true;
    },
    dispose() { for (const x of [mesh, glow]) { x.geometry.dispose(); (x.material as THREE.Material).dispose(); x.dispose(); } },
  };
}

/** Loads a cloak picture once and keeps it while the page is open. */
function pictures(load: (address: string) => Promise<string>) {
  const all = new Map<string, Promise<THREE.Texture>>();
  return {
    get(address: string): Promise<THREE.Texture> {
      let p = all.get(address);
      if (!p) {
        p = load(address).then((src) => new Promise<THREE.Texture>((ok, no) => new THREE.TextureLoader().load(src, (t) => {
          t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
          // Small pixel pictures stay sharp, big ones stay smooth.
          if ((t.image as HTMLImageElement).width <= 256) t.magFilter = THREE.NearestFilter;
          ok(t);
        }, undefined, no)));
        p.catch(() => all.delete(address)); all.set(address, p);
      }
      return p;
    },
    dispose() { for (const p of all.values()) void p.then((t) => t.dispose(), () => undefined); all.clear(); },
  };
}

export type Showcase = ReturnType<typeof createShowcase>;
/** Throws when this PC has no 3D. */
export function createShowcase(host: HTMLElement, load: (address: string) => Promise<string>) {
  // Its own canvas every time, because a canvas can't get 3D back after it was given up.
  const canvas = document.createElement("canvas"); const renderer = setup(canvas), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(27, 1, 1, 500), pics = pictures(load);
  canvas.setAttribute("aria-hidden", "true"); host.prepend(canvas); lights(scene);
  const floor = podium(), player = new PlayerModel("classic"), turn = new THREE.Group().add(player.root), cloak = createCloak();
  player.hang(cloak.obj); cloak.obj.visible = false; scene.add(floor.group, turn);
  // A soft shadow under the feet.
  const shade = new THREE.Mesh(new THREE.CircleGeometry(9, 40), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: "varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}", fragmentShader: "varying vec2 v;void main(){float r=length(v-.5)*2.;gl_FragColor=vec4(vec3(0.),(1.-smoothstep(0.,1.,r))*.75);}" }));
  shade.rotation.x = -Math.PI / 2; shade.position.y = 0.06; scene.add(shade);

  let time = 0, last = 0, raf = 0, on = false, shown = 0, want = 0, since = -9, walk = 0, walkTo = 0, key = "", idle = 9, turnNow = 0;
  const drag = { on: false, x: 0, yaw: YAW.back + 1.6, goal: YAW.back, tilt: 0.1, tiltGoal: 0.1, y: 0 };

  // ---- Tiles. One small player wears every cloak in turn, and each picture is handed to its tile ----
  const small = new OffscreenCanvas(TILE[0], TILE[1]); let tiny: THREE.WebGLRenderer | null = null;
  try { tiny = setup(small); tiny.setSize(TILE[0], TILE[1], false); } catch { /* the tiles stay empty, the big one still works */ }
  const booth = { scene: new THREE.Scene(), player: new PlayerModel("classic"), cloak: createCloak(), lens: new THREE.PerspectiveCamera(27, TILE[0] / TILE[1], 1, 500) };
  lights(booth.scene); booth.player.root.rotation.y = Math.PI - 0.36; booth.player.hang(booth.cloak.obj); booth.scene.add(booth.player.root); booth.lens.position.set(0, 21, 61); booth.lens.lookAt(0, 16.2, 0);
  interface Tile { look: Look; canvas: HTMLCanvasElement; map: THREE.Texture | null; seen: boolean }
  let tiles: Tile[] = [];
  const near = new IntersectionObserver((list) => { for (const e of list) {
    const t = tiles.find((x) => x.canvas === e.target); if (!t) continue; t.seen = e.isIntersecting;
    if (t.seen && !t.map) void pics.get(t.look.picture).then((m) => { t.map = m; }, () => undefined);
  } }, { rootMargin: "80px" });
  const drawTile = (t: Tile) => {
    booth.cloak.wear(t.map!, t.look.glow); booth.cloak.tick(time, 1, 0.12); tiny!.render(booth.scene, booth.lens);
    t.canvas.getContext("bitmaprenderer")?.transferFromImageBitmap(small.transferToImageBitmap());
  };

  const draw = (dt: number) => {
    const moving = motionAllowed();
    player.animationType = walk > 0.35 ? "walk" : "idle"; player.animationEnabled = moving; player.update(dt);
    shown += (want - shown) * (1 - Math.exp(-dt * 9)); if (Math.abs(want - shown) < 0.004) shown = want;
    cloak.obj.visible = shown > 0.01 && key !== "";
    cloak.tick(time, moving ? THREE.MathUtils.smoothstep((time - since) / 0.9, 0, 1) * shown : want, walk);
    turn.rotation.y = drag.yaw; floor.tick(time, moving ? time - since : 9);
    const far = camera.userData.far as number; camera.position.set(0, 18 + Math.sin(drag.tilt) * far, Math.cos(drag.tilt) * far); camera.lookAt(0, 14.6, 0);
    renderer.render(scene, camera);
  };
  const frame = (now: number) => {
    raf = 0; if (!on) return;
    const dt = last ? Math.min((now - last) / 1000, 0.05) : 0.016; last = now;
    if (motionAllowed()) time += dt;
    walk += (walkTo - walk) * (1 - Math.exp(-dt * 5)); idle += drag.on ? -idle : dt;
    // When nobody turns the player, it sways a little, so the cloak keeps moving.
    turnNow = motionAllowed() ? Math.sin(time * 0.45) * 0.2 * Math.min(1, Math.max(0, (idle - 1.5) / 2)) : 0;
    drag.yaw += (drag.goal + turnNow - drag.yaw) * (1 - Math.exp(-dt * 7)); drag.tilt += (drag.tiltGoal - drag.tilt) * (1 - Math.exp(-dt * 7));
    draw(dt);
    const live = tiny ? tiles.filter((t) => t.seen && t.map) : []; if (live.length) drawTile(live[Math.floor(now / 16) % live.length]);
    raf = requestAnimationFrame(frame);
  };
  const resize = () => {
    const { width, height } = host.getBoundingClientRect(); if (!width || !height) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.setSize(width, height, false);
    camera.aspect = width / height; camera.userData.far = Math.max(112, 88 / camera.aspect); camera.updateProjectionMatrix(); if (on) draw(0);
  };
  camera.userData.far = 112;
  const watch = new ResizeObserver(resize); watch.observe(host);
  const down = (e: PointerEvent) => { drag.on = true; drag.x = e.clientX; drag.y = e.clientY; canvas.setPointerCapture(e.pointerId); };
  const move = (e: PointerEvent) => { if (!drag.on) return; drag.goal += (e.clientX - drag.x) * 0.011; drag.tiltGoal = THREE.MathUtils.clamp(drag.tiltGoal + (e.clientY - drag.y) * 0.004, -0.12, 0.6); drag.x = e.clientX; drag.y = e.clientY; };
  const up = () => { drag.on = false; };
  canvas.addEventListener("pointerdown", down); canvas.addEventListener("pointermove", move); canvas.addEventListener("pointerup", up); canvas.addEventListener("pointercancel", up);
  const run = () => { cancelAnimationFrame(raf); raf = 0; last = 0; if (on && !document.hidden) raf = requestAnimationFrame(frame); };
  document.addEventListener("visibilitychange", run);

  return {
    show(next: boolean) { on = next; resize(); run(); },
    /** The skin of the player, on the big one and on every tile. */
    skin(dataUrl: string | null, model: SkinModel) { for (const p of [player, booth.player]) { p.setModel(model); void p.loadSkin(dataUrl); } },
    /** null takes the cloak off. */
    wear(look: Look | null) {
      const next = look ? `${look.id} ${look.picture}` : ""; if (next === key || (!look && want === 0)) return;
      if (!look) { want = 0; key = key || " "; return; }
      key = next;
      void pics.get(look.picture).then((map) => { if (key !== next) return; renderer.initTexture(map); cloak.wear(map, look.glow); since = time; want = 1; shown = 1; }, () => undefined);
    },
    walk(yes: boolean) { walkTo = yes ? 1 : 0; },
    /** Turns to the side, the short way round. */
    face(side: Side) { const full = Math.PI * 2; drag.goal = YAW[side] + Math.round((drag.goal - YAW[side]) / full) * full; drag.tiltGoal = 0.1; idle = 0; },
    tiles(looks: Look[], find: (id: string) => HTMLCanvasElement | null) {
      near.disconnect(); const before = tiles; tiles = [];
      for (const look of looks) { const c = find(look.id); if (!c) continue; if (c.width !== TILE[0]) { c.width = TILE[0]; c.height = TILE[1]; } tiles.push({ look, canvas: c, map: before.find((t) => t.look.picture === look.picture)?.map ?? null, seen: false }); near.observe(c); }
    },
    dispose() {
      on = false; cancelAnimationFrame(raf); watch.disconnect(); near.disconnect(); document.removeEventListener("visibilitychange", run);
      canvas.removeEventListener("pointerdown", down); canvas.removeEventListener("pointermove", move); canvas.removeEventListener("pointerup", up); canvas.removeEventListener("pointercancel", up);
      floor.dispose(); shade.geometry.dispose(); shade.material.dispose(); pics.dispose(); for (const x of [player, booth.player, cloak, booth.cloak]) x.dispose();
      for (const r of [renderer, tiny]) { r?.dispose(); r?.forceContextLoss(); }
      canvas.remove();
    },
  };
}
