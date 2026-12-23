/**
 * Noxara's cinematic real-time voxel world. Leaves sway in a GPU wind shader,
 * tiny falling leaves drift past the camera and fireflies wander independently.
 * Kept independent from the launcher UI and account/game services.
 *
 * Deliberately framework-free so the React wrapper only owns the canvas lifecycle.
 * Everything is procedural and local: no GIFs, downloaded models or network
 * requests. Subtle water, mist and glow textures are generated on-device.
 *
 * Performance contract:
 *  - voxel blocks are instanced in material families to reduce draw calls;
 *  - capped pixel ratio and adaptive 30/60 fps without postprocessing;
 *  - no animation frames are drawn while hidden, paused (a game is running) or when
 *    reduced motion is requested;
 *  - every geometry/material/texture is released in dispose().
 */
import * as THREE from "three";

export interface IslandSceneOptions {
  /** Called when WebGL is unavailable or the context is lost, so the UI can show the
   * static fallback instead of a blank canvas. */
  onFailure?: () => void;
  /** Start paused (e.g. an instance is already running). */
  paused?: boolean;
}

export interface IslandSceneHandle {
  setPaused(paused: boolean): void;
  resetView(): void;
  dispose(): void;
}

const PALETTE = {
  grass: [0x456e59, 0x4d785f, 0x60836a, 0x3d6657, 0x65816a],
  dirt: [0x5c5046, 0x665548, 0x4b433f],
  stone: [0x465562, 0x536271, 0x394954, 0x657281],
  deep: [0x29333d, 0x34404b],
  bark: [0x493a33, 0x5f4837, 0x382f2c],
  leaves: [0x304f45, 0x416657, 0x53745e, 0x65816c, 0x354d49],
  vine: [0x456a59, 0x53765e],
  water: 0x8bbbc8,
  portal: 0x8a9da9,
  lantern: 0xffc788,
} as const;

// The camera frames a point left of the island's centre so the island sits in the
// right half of the hero, clear of the headline.
const TARGET = new THREE.Vector3(0, -1, 0);
const DEFAULT_VIEW = { yaw: 0.46, pitch: 0.29, distance: 43 };
const MIN_DISTANCE = 28;
const MAX_DISTANCE = 56;
const FOV = 38;

interface Block {
  x: number;
  y: number;
  z: number;
  color: number;
}

/** Small deterministic PRNG so the island looks identical every launch. */
function mulberry32(seed: number): () => number {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick(rng: () => number, values: readonly number[]): number {
  return values[Math.floor(rng() * values.length)] ?? values[0];
}

function shade(hex: number, amount: number): number {
  return new THREE.Color(hex).offsetHSL(0, 0, amount).getHex();
}

function makeInstanced(
  blocks: Block[],
  geometry: THREE.BoxGeometry,
  material: THREE.Material
): THREE.InstancedMesh | null {
  if (blocks.length === 0) return null;
  const mesh = new THREE.InstancedMesh(geometry, material, blocks.length);
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const rotation = new THREE.Quaternion();
  const scale = new THREE.Vector3(1, 1, 1);
  const color = new THREE.Color();
  blocks.forEach((block, index) => {
    position.set(block.x, block.y, block.z);
    matrix.compose(position, rotation, scale);
    mesh.setMatrixAt(index, matrix);
    color.setHex(block.color);
    mesh.setColorAt(index, color);
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.frustumCulled = false;
  return mesh;
}

function makeWaterTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 32;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  if (context) {
    const gradient = context.createLinearGradient(0, 0, 0, 128);
    gradient.addColorStop(0, "rgba(205, 248, 255, 0.95)");
    gradient.addColorStop(0.45, "rgba(140, 230, 255, 0.7)");
    gradient.addColorStop(1, "rgba(150, 236, 255, 0.12)");
    context.fillStyle = gradient;
    context.fillRect(0, 0, 32, 128);
    const rng = mulberry32(11);
    for (let i = 0; i < 30; i += 1) {
      context.fillStyle = `rgba(255, 255, 255, ${0.06 + rng() * 0.22})`;
      context.fillRect(rng() * 32, rng() * 128, 1 + rng() * 2, 6 + rng() * 40);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1, 1.6);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Tiny procedurally generated pixel texture adds Minecraft-like material detail.
 * Repeated per face of every instanced voxel; does not download external assets. */
function makeVoxelSurfaceTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 16;
  canvas.height = 16;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const rng = mulberry32(14352);
    for (let y = 0; y < 16; y += 1) {
      for (let x = 0; x < 16; x += 1) {
        const grain = 224 + Math.round(rng() * 31);
        const variance = ((x * 3 + y * 7) % 11 === 0) ? 9 : 0;
        const gray = Math.max(200, grain - variance);
        ctx.fillStyle = `rgb(${gray},${gray},${gray})`;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestMipmapLinearFilter;
  texture.generateMipmaps = true;
  return texture;
}

/** Low-intensity ancient portal texture with slowly drifting streaks. */
function makePortalTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  if (context) {
    const gradient = context.createLinearGradient(0, 128, 0, 0);
    gradient.addColorStop(0, "rgba(196, 225, 229, 0.86)");
    gradient.addColorStop(0.46, "rgba(98, 143, 156, 0.72)");
    gradient.addColorStop(1, "rgba(25, 46, 61, 0.5)");
    context.fillStyle = gradient;
    context.fillRect(0, 0, 64, 128);
    const rng = mulberry32(77);
    for (let i = 0; i < 18; i += 1) {
      context.fillStyle = `rgba(225, 239, 240, ${0.12 + rng() * 0.23})`;
      context.fillRect(rng() * 64, rng() * 128, 1 + rng() * 3, 10 + rng() * 48);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Soft radial sprite used for light blooms (portal, lantern, waterfall mist). */
function makeGlowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  if (context) {
    const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, "rgba(255, 255, 255, 1)");
    gradient.addColorStop(0.35, "rgba(255, 255, 255, 0.45)");
    gradient.addColorStop(0.7, "rgba(255, 255, 255, 0.1)");
    gradient.addColorStop(1, "rgba(255, 255, 255, 0)");
    context.fillStyle = gradient;
    context.fillRect(0, 0, 128, 128);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}


/** Wind bends leaf voxels gently in the vertex shader (zero per-frame geometry uploads).
 * Each instance receives a different phase, so crowns flutter instead of rotating
 * like one rigid object. This retains the InstancedMesh draw-call savings. */
function makeWindCanopyMaterial(time: { value: number }): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial({ side: THREE.FrontSide });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uNoxaraWindTime = time;
    shader.vertexShader = `uniform float uNoxaraWindTime;\n${shader.vertexShader}`;
    shader.vertexShader = shader.vertexShader.replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
#ifdef USE_INSTANCING
  vec3 crown = instanceMatrix[3].xyz;
  float breeze = sin(uNoxaraWindTime * 0.95 + crown.x * 0.47 + crown.z * 0.37);
  float flutter = sin(uNoxaraWindTime * 1.72 + crown.x * 1.07 - crown.z * 0.64);
  float exposure = clamp((crown.y - 2.0) / 6.0, 0.2, 1.0);
  transformed.x += (breeze * 0.115 + flutter * 0.028) * exposure;
  transformed.z += sin(uNoxaraWindTime * 0.77 + crown.z * 0.72) * 0.07 * exposure;
#endif`
    );
  };
  material.customProgramCacheKey = () => "noxara-real-time-canopy-wind-v1";
  return material;
}

/** Soft wisps, drawn as transparent sprites rather than expensive volumetric fog. */
function makeMistTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const rng = mulberry32(8931);
    for (let i = 0; i < 16; i += 1) {
      const x = 35 + rng() * 185;
      const y = 34 + rng() * 60;
      const radius = 24 + rng() * 45;
      const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
      gradient.addColorStop(0, "rgba(255,255,255,0.105)");
      gradient.addColorStop(0.55, "rgba(255,255,255,0.045)");
      gradient.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = gradient;
      ctx.fillRect(x-radius, y-radius, radius*2, radius*2);
    }
  }
  return new THREE.CanvasTexture(canvas);
}

interface FallingLeaf {
  x: number;
  z: number;
  phase: number;
  fallSpeed: number;
  size: number;
  sway: number;
}

/** Builds the static voxel geometry: returns a group plus the animated bits. */
function buildIsland(): {
  group: THREE.Group;
  fragments: THREE.Group[];
  waterTexture: THREE.CanvasTexture;
  glowTexture: THREE.CanvasTexture;
  portalTexture: THREE.CanvasTexture;
  portal: THREE.Mesh;
  portalCore: THREE.Mesh;
  portalLight: THREE.PointLight;
  lanternLight: THREE.PointLight;
  cabinLight: THREE.PointLight;
  clouds: THREE.Mesh[];
  fireflies: THREE.Points;
  fireflyTime: { value: number };
  windTime: { value: number };
  fallingLeaves: THREE.InstancedMesh;
  fallingLeafData: FallingLeaf[];
  mist: THREE.Sprite[];
  mistTexture: THREE.CanvasTexture;
  voxelTexture: THREE.CanvasTexture;
} {
  const rng = mulberry32(20261120);
  const group = new THREE.Group();
  const box = new THREE.BoxGeometry(1, 1, 1);
  const grassGeometry = new THREE.BoxGeometry(1, 0.34, 1);
  const windTime = { value: 0 };
  const voxelTexture = makeVoxelSurfaceTexture();
  const canopyMaterial = makeWindCanopyMaterial(windTime);
  canopyMaterial.map = voxelTexture;
  const materials = {
    blocks: new THREE.MeshLambertMaterial({ map: voxelTexture }),
    grass: new THREE.MeshLambertMaterial({ map: voxelTexture }),
    canopy: canopyMaterial,
    vine: new THREE.MeshLambertMaterial(),
    cloud: new THREE.MeshLambertMaterial({
      color: 0xa2b8c4,
      transparent: true,
      opacity: 0.09,
      depthWrite: false,
    }),
  };

  const earth: Block[] = [];
  const grass: Block[] = [];
  const leaves: Block[] = [];
  const vines: Block[] = [];
  const flowerStems: Block[] = [];
  const flowerPetals: Block[] = [];
  const roof: Block[] = [];

  const RX = 11;
  const RZ = 9.4;
  const columns: Array<{ x: number; z: number; top: number; bottom: number; edge: number }> = [];

  for (let x = -Math.ceil(RX); x <= Math.ceil(RX); x += 1) {
    for (let z = -Math.ceil(RZ); z <= Math.ceil(RZ); z += 1) {
      const angle = Math.atan2(z / RZ, x / RX);
      const wobble =
        1 +
        0.09 * Math.sin(angle * 3 + 1.7) +
        0.05 * Math.sin(angle * 7 + 0.4) +
        0.03 * Math.sin(angle * 13 + 2.2);
      const normalized =
        Math.pow(Math.abs(x) / RX, 2.3) + Math.pow(Math.abs(z) / RZ, 2.3);
      if (normalized > wobble) continue;
      const edge = Math.min(1, Math.sqrt(normalized / wobble));
      // A few columns are simply missing at the rim, giving the silhouette its
      // weathered, broken edge instead of a perfect oval.
      if (edge > 0.9 && rng() < 0.1) continue;
      // Flat grass shelf with a gentle one-block rise on the left (tree side).
      const top = x < -3 && z > -3 && z < 4 ? 1 : 0;
      const depth = 2 + Math.pow(1 - edge, 1.25) * 5.2 + rng() * 1.6;
      const bottom = top - Math.round(depth);
      columns.push({ x, z, top, bottom, edge });
    }
  }

  for (const column of columns) {
    const checker = ((column.x + column.z) & 1) === 0 ? 0.025 : -0.025;
    grass.push({
      x: column.x,
      y: column.top - 0.17,
      z: column.z,
      color: shade(pick(rng, PALETTE.grass), checker + (rng() - 0.5) * 0.08),
    });
    for (let y = column.top - 1; y >= column.bottom; y -= 1) {
      const depthFromTop = column.top - y;
      const isDirt = depthFromTop <= 2 && rng() < 0.85;
      const base = isDirt
        ? pick(rng, PALETTE.dirt)
        : depthFromTop > 5
          ? pick(rng, PALETTE.deep)
          : pick(rng, PALETTE.stone);
      // Darken with depth and vary every block so the underside reads as stacked
      // voxels instead of one smooth slab.
      earth.push({
        x: column.x,
        y,
        z: column.z,
        color: shade(base, -depthFromTop * 0.008 + (rng() - 0.5) * 0.14),
      });
    }
    // Hanging vines on the outer rim.
    if (column.edge > 0.82 && rng() < 0.3) {
      const length = 1 + Math.floor(rng() * 3);
      for (let i = 0; i < length; i += 1) {
        vines.push({
          x: column.x + (rng() - 0.5) * 0.7,
          y: column.top - 0.4 - i * 0.55,
          z: column.z + (rng() - 0.5) * 0.7,
          color: pick(rng, PALETTE.vine),
        });
      }
    }
  }

  // --- Trees ---------------------------------------------------------------
  function addTree(cx: number, cz: number, ground: number, height: number, canopy: number) {
    for (let i = 0; i < height; i += 1) {
      earth.push({ x: cx, y: ground + i + 0.5, z: cz, color: pick(rng, PALETTE.bark) });
    }
    const crown = ground + height;
    for (let ly = -1; ly <= 3; ly += 1) {
      const radius =
        ly === -1
          ? canopy - 0.7
          : ly === 0
            ? canopy
            : ly === 1
              ? canopy - 0.8
              : ly === 2
                ? canopy - 1.8
                : canopy - 2.7;
      for (let dx = -Math.ceil(radius); dx <= Math.ceil(radius); dx += 1) {
        for (let dz = -Math.ceil(radius); dz <= Math.ceil(radius); dz += 1) {
          const distance = Math.sqrt(dx * dx + dz * dz);
          if (distance > radius + 0.35) continue;
          if (distance > radius - 0.5 && rng() < 0.45) continue;
          if (rng() < 0.03) continue;
          leaves.push({
            x: cx + dx,
            y: crown + ly,
            z: cz + dz,
            color: shade(
              pick(rng, PALETTE.leaves),
              ((dx + dz) & 1 ? 0.02 : -0.02) + (rng() - 0.5) * 0.1
            ),
          });
        }
      }
    }
  }
  addTree(-5, -0.7, 1, 5, 3.1);
  addTree(-7.8, 3, 0, 3, 1.7);
  addTree(-3.5, -6.4, 0, 2, 1.4);

  // --- Ruined stone portal -------------------------------------------------
  const portalZ = -3.6;
  const portalX = 0.5;
  const stoneBrick = 0x404750;
  function brick(x: number, y: number, z: number, tone = 0) {
    earth.push({ x, y: y + 0.5, z, color: shade(stoneBrick, tone + (rng() - 0.5) * 0.05) });
  }
  for (let y = 0; y < 4; y += 1) {
    brick(portalX - 1.5, y, portalZ);
    brick(portalX + 1.5, y, portalZ, y === 3 ? 0.05 : 0);
    // Front course gives the frame real thickness from the hero's camera angle.
    brick(portalX - 1.5, y, portalZ + 1, 0.02);
    brick(portalX + 1.5, y, portalZ + 1, -0.02);
  }
  brick(portalX - 0.5, 4, portalZ, 0.06);
  brick(portalX + 0.5, 4, portalZ, -0.04);
  brick(portalX - 0.5, 4, portalZ + 1, 0.04);
  brick(portalX + 0.5, 4, portalZ + 1, -0.02);
  // Broken rubble around the base.
  brick(portalX - 2.5, 0, portalZ + 1, -0.06);
  brick(portalX + 2.5, 0, portalZ - 1, 0.03);
  brick(portalX + 0.5, 0, portalZ + 2, -0.03);
  brick(portalX - 2.5, 0, portalZ + 2, -0.05);

  const portalGroup = new THREE.Group();
  const glowTexture = makeGlowTexture();
  const portalTexture = makePortalTexture();
  const portalBack = new THREE.Mesh(
    new THREE.PlaneGeometry(1.95, 3.15),
    new THREE.MeshBasicMaterial({ color: 0x25363b, side: THREE.DoubleSide })
  );
  portalBack.position.set(portalX, 1.95, portalZ + 0.52);
  const portal = new THREE.Mesh(
    new THREE.PlaneGeometry(1.75, 2.95),
    new THREE.MeshBasicMaterial({
      map: portalTexture,
      transparent: true,
      opacity: 0.42,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  portal.position.set(portalX, 1.95, portalZ + 0.6);
  const portalCore = new THREE.Mesh(
    new THREE.PlaneGeometry(0.9, 1.9),
    new THREE.MeshBasicMaterial({
      color: 0xe1e6de,
      transparent: true,
      opacity: 0.13,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  portalCore.position.set(portalX, 2.05, portalZ + 0.64);
  const portalHalo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTexture,
      color: PALETTE.portal,
      transparent: true,
      opacity: 0.13,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  portalHalo.position.set(portalX, 2.1, portalZ + 0.45);
  portalHalo.scale.set(5.4, 6.4, 1);
  portalGroup.add(portalBack, portal, portalCore, portalHalo);
  const portalLight = new THREE.PointLight(PALETTE.portal, 1.4, 8, 2);
  portalLight.position.set(portalX, 2.1, portalZ + 1.6);
  portalGroup.add(portalLight);
  group.add(portalGroup);

  // --- Warm-lit woodland cabin -------------------------------------------
  // Keep the cottage and roof tiles instanced with the terrain: there are no
  // separate draw calls for the many individual wooden/stone blocks.
  const cabinX = 5.2;
  const cabinZ = 2.4;
  for (let x = -2; x <= 2; x += 1) {
    for (let z = -2; z <= 2; z += 1) {
      for (let y = 0; y < 3; y += 1) {
        if (Math.abs(x) !== 2 && Math.abs(z) !== 2) continue;
        const isCorner = Math.abs(x) === 2 && Math.abs(z) === 2;
        earth.push({
          x: cabinX + x,
          y: y + 0.55,
          z: cabinZ + z,
          color: isCorner
            ? pick(rng, PALETTE.bark)
            : pick(rng, [0x956138, 0xab7445, 0x835331, 0x9d6e46]),
        });
      }
    }
  }
  // Distinct stepped gable roof and overhanging eaves.
  for (let x = -3; x <= 3; x += 1) {
    for (let z = -3; z <= 3; z += 1) {
      const height = 5.55 - Math.abs(x) * 0.64;
      roof.push({
        x: cabinX + x,
        y: height,
        z: cabinZ + z,
        color: pick(rng, [0x383046, 0x484054, 0x544359, 0x39334c]),
      });
      if (Math.abs(x) === 3 && z % 2 === 0) {
        roof.push({ x: cabinX + x, y: height - 0.43, z: cabinZ + z, color: 0x64455a });
      }
    }
  }
  // Chimney near the rear (visible over the roof ridge).
  for (let y = 0; y < 3; y += 1) {
    roof.push({ x: cabinX + 2, y: 5.2 + y, z: cabinZ - 1.5, color: pick(rng, PALETTE.stone) });
  }
  // Front door, amber windows and porch. All glow effects are unshadowed, cheap.
  const cabinTrim = new THREE.MeshLambertMaterial({ color: 0x382822 });
  const warmGlass = new THREE.MeshBasicMaterial({ color: 0xffbc5e });
  const frontDoor = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.9, 0.13), cabinTrim);
  frontDoor.position.set(cabinX, 1.0, cabinZ + 2.58);
  group.add(frontDoor);
  const doorKnob = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.12), warmGlass);
  doorKnob.position.set(cabinX + 0.28, 0.95, cabinZ + 2.7);
  group.add(doorKnob);
  for (const x of [-1.35, 1.35]) {
    const glass = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.83, 0.13), warmGlass);
    glass.position.set(cabinX + x, 1.96, cabinZ + 2.6);
    group.add(glass);
    const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.91, 0.15), cabinTrim);
    mullion.position.set(cabinX + x, 1.96, cabinZ + 2.69);
    group.add(mullion);
  }
  const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.84, 0.9), warmGlass);
  sideGlass.position.set(cabinX + 2.59, 1.95, cabinZ - 0.35);
  group.add(sideGlass);
  const cabinLight = new THREE.PointLight(0xffa34c, 3.2, 9, 2);
  cabinLight.position.set(cabinX, 2.1, cabinZ + 3.2);
  group.add(cabinLight);
  const cabinGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture, color: 0xffa351, transparent: true, opacity: 0.12,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  cabinGlow.position.set(cabinX, 2.2, cabinZ + 3);
  cabinGlow.scale.set(5, 4, 1);
  group.add(cabinGlow);
  // Wooden fence by the cabin; a stepping-stone path reaches the waterfall.
  for (const x of [2.2, 4.2, 6.2, 8.2]) {
    earth.push({ x, y: 0.48, z: 6.1, color: 0x795139 });
    earth.push({ x, y: 1.35, z: 6.1, color: 0x795139 });
  }
  for (const x of [3.2, 5.2, 7.2]) {
    earth.push({ x, y: 0.88, z: 6.1, color: 0x986b46 });
  }
  for (let i = 0; i < 5; i += 1) {
    const step = new THREE.Mesh(
      new THREE.BoxGeometry(0.8, 0.13, 0.75),
      new THREE.MeshLambertMaterial({ color: i % 2 ? 0x7a8394 : 0x9298a4 })
    );
    step.position.set(cabinX - 0.2 + Math.sin(i * 1.4) * 0.45, 0.27, 5.4 + i * 0.62);
    group.add(step);
  }
  // Small flowers and grass tufts kept away from the house, portal and water.
  for (let i = 0; i < 75; i += 1) {
    const x = -9.2 + rng() * 18.4;
    const z = -7.5 + rng() * 15;
    if ((x / 10.1) ** 2 + (z / 8.4) ** 2 > 0.78) continue;
    if (x > 2 && z > -0.4 && z < 7) continue;
    if (x > -2 && x < 3.5 && z > -5.4 && z < -1.5) continue;
    if (x < -2 && z > -4 && z < 2) continue;
    flowerStems.push({ x, y: 0.35, z, color: pick(rng, PALETTE.vine) });
    if (rng() < 0.52) {
      flowerPetals.push({ x, y: 0.66, z, color: pick(rng, [0xffa9c9, 0xffe8a0, 0xd5acff, 0xf6f9ff]) });
    }
  }

  // No sci-fi energy ring: the reference is a quiet, atmospheric Minecraft
  // landscape. Fireflies and leaves provide the movement instead.

  // --- Lantern post --------------------------------------------------------
  const lantern = new THREE.Group();
  for (let i = 0; i < 4; i += 1) {
    earth.push({ x: -2, y: 0.5 + i, z: 5, color: pick(rng, PALETTE.bark) });
  }
  // Arm reaching toward the viewer so the lamp hangs clear of the trunk.
  earth.push({ x: -2, y: 3.5, z: 5.7, color: pick(rng, PALETTE.bark) });
  earth.push({ x: -2, y: 3.5, z: 6.3, color: pick(rng, PALETTE.bark) });
  const chain = new THREE.Mesh(
    new THREE.BoxGeometry(0.1, 0.55, 0.1),
    new THREE.MeshLambertMaterial({ color: 0x2b2b28 })
  );
  chain.position.set(-2, 3.25, 6.3);
  const lampFrame = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 0.62, 0.46),
    new THREE.MeshLambertMaterial({ color: 0x3a3a34 })
  );
  lampFrame.position.set(-2, 2.72, 6.3);
  const lamp = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.44, 0.32),
    new THREE.MeshBasicMaterial({ color: PALETTE.lantern })
  );
  lamp.position.set(-2, 2.72, 6.3);
  const lampGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTexture,
      color: PALETTE.lantern,
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  lampGlow.position.set(-2, 2.72, 6.34);
  lampGlow.scale.set(3, 3, 1);
  lantern.add(chain, lampFrame, lamp, lampGlow);
  const lanternLight = new THREE.PointLight(0xffb877, 4.2, 8, 2);
  lanternLight.position.set(-2, 2.7, 6.5);
  lantern.add(lanternLight);
  group.add(lantern);

  // --- Waterfall -----------------------------------------------------------
  const waterTexture = makeWaterTexture();
  const waterMaterial = new THREE.MeshBasicMaterial({
    map: waterTexture,
    transparent: true,
    opacity: 0.69,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const fallHeight = 9.8;
  const waterfall = new THREE.Mesh(new THREE.PlaneGeometry(1.55, fallHeight), waterMaterial);
  waterfall.position.set(4.4, -fallHeight / 2 + 0.35, 8.55);
  group.add(waterfall);
  const fallMist = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTexture,
      color: 0xcdf6ff,
      transparent: true,
      opacity: 0.12,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  fallMist.position.set(4.4, -fallHeight + 0.7, 8.6);
  fallMist.scale.set(4.4, 3, 1);
  group.add(fallMist);
  // Shallow stream running to the fall.
  const waterBlocks: Block[] = [
    { x: 2.8, y: 0.2, z: 6.4, color: PALETTE.water },
    { x: 3.3, y: 0.2, z: 7.2, color: shade(PALETTE.water, -0.04) },
    { x: 3.8, y: 0.2, z: 8, color: shade(PALETTE.water, 0.03) },
    { x: 4.3, y: 0.2, z: 8.5, color: shade(PALETTE.water, -0.02) },
  ];
  for (const block of waterBlocks) {
    const stream = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 0.08, 0.9),
      new THREE.MeshBasicMaterial({ color: block.color, transparent: true, opacity: 0.55, depthWrite: false })
    );
    stream.position.set(block.x, block.y, block.z);
    group.add(stream);
  }

  // --- Clouds --------------------------------------------------------------
  const clouds: THREE.Mesh[] = [];
  for (let i = 0; i < 6; i += 1) {
    const cloud = new THREE.Mesh(new THREE.BoxGeometry(3.5 + rng() * 4, 0.65, 1.6 + rng() * 2.4), materials.cloud);
    cloud.position.set(-18 + rng() * 36, -7.9 - rng() * 1.5, -12 + rng() * 24);
    cloud.userData.speed = 0.1 + rng() * 0.18;
    clouds.push(cloud);
    group.add(cloud);
  }

  // Multiple thin layers of drifting mist create cinematic depth while keeping
  // the WebGL canvas transparent over Noxara's CSS night-sky gradient.
  const mistTexture = makeMistTexture();
  const mist: THREE.Sprite[] = [];
  for (let i = 0; i < 9; i += 1) {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: mistTexture,
      color: i % 3 === 0 ? 0xb8cadb : 0x91a7ba,
      transparent: true,
      opacity: 0.15 + rng() * 0.08,
      depthWrite: false,
    }));
    sprite.position.set(-16 + rng() * 32, -5.4 + rng() * 4.0, -8 + rng() * 16);
    sprite.scale.set(9 + rng() * 10, 3.5 + rng() * 3.5, 1);
    sprite.userData.baseX = sprite.position.x;
    sprite.userData.phase = rng() * Math.PI * 2;
    sprite.userData.speed = 0.05 + rng() * 0.12;
    mist.push(sprite);
    group.add(sprite);
  }

  // --- Floating fragments --------------------------------------------------
  const fragments: THREE.Group[] = [];
  const fragmentSpots = [
    { size: 2, x: 11.4, y: 1.6, z: 3.4 },
    { size: 1, x: -10.6, y: -3.2, z: 6.4 },
    { size: 1, x: 8.2, y: 4.6, z: -3.2 },
    { size: 1, x: -8.4, y: 4.2, z: -1.2 },
    { size: 1, x: 13.2, y: -2.4, z: -5.4 },
  ];
  fragmentSpots.forEach((spot, i) => {
    const fragment = new THREE.Group();
    const size = spot.size;
    const fragmentBlocks: Block[] = [];
    const fragmentGrass: Block[] = [];
    for (let dx = -size; dx <= size; dx += 1) {
      for (let dz = -size; dz <= size; dz += 1) {
        if (Math.abs(dx) + Math.abs(dz) > size + 0.4) continue;
        fragmentGrass.push({
          x: dx,
          y: 0,
          z: dz,
          color: shade(pick(rng, PALETTE.grass), (rng() - 0.5) * 0.05),
        });
        const depth = 1 + Math.floor(rng() * 2.4);
        for (let dy = 1; dy <= depth; dy += 1) {
          fragmentBlocks.push({
            x: dx,
            y: -dy,
            z: dz,
            color: shade(pick(rng, dy > 1 ? PALETTE.stone : PALETTE.dirt), (rng() - 0.5) * 0.06),
          });
        }
      }
    }
    const rocks = makeInstanced(fragmentBlocks, box, materials.blocks);
    const caps = makeInstanced(fragmentGrass, grassGeometry, materials.grass);
    if (rocks) fragment.add(rocks);
    if (caps) fragment.add(caps);
    fragment.position.set(spot.x, spot.y, spot.z);
    fragment.userData.baseY = spot.y;
    fragment.userData.phase = i * 1.7 + 0.4;
    fragments.push(fragment);
    group.add(fragment);
  });

  // --- Real-time drifting fireflies ----------------------------------------
  // Lightweight custom point sprites with a radial glow drawn directly on GPU.
  // Their positions follow independent, smooth paths; none orbit in lockstep.
  const fireflyCount = 54;
  const fireflyPositions = new Float32Array(fireflyCount * 3);
  const fireflySeeds = new Float32Array(fireflyCount * 5);
  const fireflyPhases = new Float32Array(fireflyCount);
  const fireflyHues = new Float32Array(fireflyCount);
  for (let i = 0; i < fireflyCount; i += 1) {
    const cluster = i % 4;
    const cx = [-5.5, -1.5, 5.3, 0][cluster];
    const cz = [0.8, 5.2, 3.6, -4][cluster];
    const x = cx + (rng() - 0.5) * (cluster === 0 ? 8 : 5);
    const y = 1.1 + rng() * (cluster === 0 ? 6 : 4.5);
    const z = cz + (rng() - 0.5) * 6;
    const phase = rng() * Math.PI * 2;
    const speed = 0.35 + rng() * 0.75;
    fireflySeeds.set([x, y, z, phase, speed], i * 5);
    fireflyPositions.set([x, y, z], i * 3);
    fireflyPhases[i] = phase;
    fireflyHues[i] = rng();
  }
  const fireflyGeometry = new THREE.BufferGeometry();
  fireflyGeometry.setAttribute("position", new THREE.BufferAttribute(fireflyPositions, 3).setUsage(THREE.DynamicDrawUsage));
  fireflyGeometry.setAttribute("aPhase", new THREE.BufferAttribute(fireflyPhases, 1));
  fireflyGeometry.setAttribute("aHue", new THREE.BufferAttribute(fireflyHues, 1));
  const fireflyTime = { value: 0 };
  const fireflies = new THREE.Points(fireflyGeometry, new THREE.ShaderMaterial({
    uniforms: { uTime: fireflyTime },
    vertexShader: `
      attribute float aPhase;
      attribute float aHue;
      uniform float uTime;
      varying float vPulse;
      varying vec3 vColor;
      void main() {
        float pulse = 0.5 + 0.5 * sin(uTime * (1.3 + aHue) + aPhase * 2.8);
        vPulse = 0.65 + pulse * 0.35;
        vColor = mix(vec3(0.77, 0.91, 0.68), vec3(1.0, 0.73, 0.36), aHue);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp((10.0 + pulse * 3.0) * (36.0 / max(5.0, -mv.z)), 2.0, 18.0);
      }
    `,
    fragmentShader: `
      varying float vPulse;
      varying vec3 vColor;
      void main() {
        float distanceFromCenter = length(gl_PointCoord - vec2(0.5));
        float halo = 1.0 - smoothstep(0.06, 0.5, distanceFromCenter);
        float core = 1.0 - smoothstep(0.005, 0.14, distanceFromCenter);
        float alpha = (halo * 0.36 + core * 0.64) * vPulse;
        if (alpha < 0.012) discard;
        gl_FragColor = vec4(vColor, alpha);
      }
    `,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  }));
  fireflies.userData.seeds = fireflySeeds;
  fireflies.frustumCulled = false;
  group.add(fireflies);

  // --- Individually drifting fallen leaves ---------------------------------
  // A single InstancedMesh for all leaves; animation updates only a few matrices.
  const leafCount = 34;
  const leafGeometry = new THREE.BoxGeometry(0.28, 0.06, 0.19);
  const fallingLeaves = new THREE.InstancedMesh(
    leafGeometry,
    new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }),
    leafCount
  );
  const fallingLeafData: FallingLeaf[] = [];
  const leafMatrix = new THREE.Matrix4();
  const leafColor = new THREE.Color();
  for (let i = 0; i < leafCount; i += 1) {
    const nearMainTree = i < 24;
    const x = (nearMainTree ? -5.3 : -7.9) + (rng() - 0.5) * (nearMainTree ? 7.5 : 4);
    const z = (nearMainTree ? -0.3 : 2.4) + (rng() - 0.5) * 5.7;
    fallingLeafData.push({
      x, z,
      phase: rng() * 14,
      fallSpeed: 0.26 + rng() * 0.35,
      size: 0.55 + rng() * 0.55,
      sway: rng() * Math.PI * 2,
    });
    const size = fallingLeafData[i].size;
    leafMatrix.makeScale(size, size, size);
    leafMatrix.setPosition(x, 2.5 + rng() * 7, z);
    fallingLeaves.setMatrixAt(i, leafMatrix);
    leafColor.setHex(pick(rng, PALETTE.leaves));
    fallingLeaves.setColorAt(i, leafColor);
  }
  fallingLeaves.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  fallingLeaves.instanceMatrix.needsUpdate = true;
  fallingLeaves.frustumCulled = false;
  group.add(fallingLeaves);

  // --- Instanced block families -------------------------------------------
  const earthMesh = makeInstanced(earth, box, materials.blocks);
  if (earthMesh) group.add(earthMesh);
  const grassMesh = makeInstanced(grass, grassGeometry, materials.grass);
  if (grassMesh) group.add(grassMesh);
  const leavesMesh = makeInstanced(leaves, box, materials.canopy);
  if (leavesMesh) group.add(leavesMesh);
  const vineMesh = makeInstanced(vines, new THREE.BoxGeometry(0.16, 0.55, 0.16), materials.vine);
  if (vineMesh) group.add(vineMesh);
  const roofMesh = makeInstanced(roof, box, materials.blocks);
  if (roofMesh) group.add(roofMesh);
  const flowerStemMesh = makeInstanced(flowerStems, new THREE.BoxGeometry(0.13, 0.45, 0.13), materials.vine);
  if (flowerStemMesh) group.add(flowerStemMesh);
  const flowerMesh = makeInstanced(flowerPetals, new THREE.BoxGeometry(0.32, 0.22, 0.32), materials.grass);
  if (flowerMesh) group.add(flowerMesh);

  return {
    group,
    fragments,
    waterTexture,
    glowTexture,
    portalTexture,
    portal,
    portalCore,
    portalLight,
    lanternLight,
    cabinLight,
    clouds,
    fireflies,
    fireflyTime,
    windTime,
    fallingLeaves,
    fallingLeafData,
    mist,
    mistTexture,
    voxelTexture,
  };
}

export function createIslandScene(
  canvas: HTMLCanvasElement,
  container: HTMLElement,
  options: IslandSceneOptions = {}
): IslandSceneHandle {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: "low-power",
    });
  } catch {
    options.onFailure?.();
    return { setPaused() {}, resetView() {}, dispose() {} };
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x314457, 0.011);
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 200);

  const ambient = new THREE.HemisphereLight(0xc1d6e4, 0x24323c, 1.55);
  // Cloudy moonlight from above evokes the user's misty Minecraft reference.
  const key = new THREE.DirectionalLight(0xc8e1f1, 2.45);
  key.position.set(-11, 32, 25);
  const rim = new THREE.DirectionalLight(0x768da5, 0.78);
  rim.position.set(20, 12, -26);
  // A restrained fill prevents the voxel underside from becoming a flat gray slab.
  const fill = new THREE.DirectionalLight(0x7894aa, 0.44);
  fill.position.set(8, -13, 20);
  scene.add(ambient, key, rim, fill);

  const island = buildIsland();
  scene.add(island.group);
  // Cinematic cool moonlight and warm fireflies are confined to the hero canvas.
  // No grayscale post-filter or texture-based looping animation is involved.

  const view = { ...DEFAULT_VIEW };
  const targetView = { ...DEFAULT_VIEW };
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let paused = options.paused ?? false;
  let hidden = document.visibilityState === "hidden";
  let disposed = false;
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  let needsRender = true;
  let loopReady = false;
  let rafId = 0;
  let elapsed = 0;
  let lastDraw = 0;
  const clock = new THREE.Clock();
  // 60 FPS on modern CPUs for fluid swaying; 30 FPS on smaller devices.
  const frameInterval = 1000 / ((navigator.hardwareConcurrency || 4) >= 8 ? 60 : 30);
  const leafMatrix = new THREE.Matrix4();
  const leafPosition = new THREE.Vector3();
  const leafRotation = new THREE.Quaternion();
  const leafScale = new THREE.Vector3();
  const leafEuler = new THREE.Euler();
  const requestFrame = () => {
    if (!disposed && rafId === 0) rafId = requestAnimationFrame(frame);
  };

  const motionAllowed = () =>
    !reducedMotion.matches && !document.documentElement.classList.contains("noxara-no-anim");

  const resize = () => {
    const rect = container.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    renderer.setSize(rect.width, rect.height, false);
    camera.aspect = rect.width / rect.height;
    camera.updateProjectionMatrix();
    needsRender = true;
    if (loopReady) requestFrame();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();

  const applyCamera = () => {
    const cosPitch = Math.cos(view.pitch);
    camera.position.set(
      TARGET.x + view.distance * cosPitch * Math.sin(view.yaw),
      TARGET.y + view.distance * Math.sin(view.pitch),
      TARGET.z + view.distance * cosPitch * Math.cos(view.yaw)
    );
    camera.lookAt(TARGET);
  };

  const clampView = () => {
    targetView.pitch = THREE.MathUtils.clamp(targetView.pitch, 0.02, 0.62);
    targetView.distance = THREE.MathUtils.clamp(targetView.distance, MIN_DISTANCE, MAX_DISTANCE);
    targetView.yaw = THREE.MathUtils.clamp(targetView.yaw, -0.85, 0.85);
  };

  const onPointerDown = (event: PointerEvent) => {
    dragging = true;
    lastX = event.clientX;
    lastY = event.clientY;
    canvas.setPointerCapture(event.pointerId);
    canvas.classList.add("cursor-grabbing");
    needsRender = true;
    requestFrame();
  };
  const onPointerMove = (event: PointerEvent) => {
    if (!dragging) return;
    const dx = event.clientX - lastX;
    const dy = event.clientY - lastY;
    lastX = event.clientX;
    lastY = event.clientY;
    targetView.yaw -= dx * 0.004;
    targetView.pitch += dy * 0.003;
    clampView();
    needsRender = true;
    requestFrame();
  };
  const onPointerUp = (event: PointerEvent) => {
    dragging = false;
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    canvas.classList.remove("cursor-grabbing");
  };
  const onWheel = (event: WheelEvent) => {
    event.preventDefault();
    targetView.distance = THREE.MathUtils.clamp(
      targetView.distance + event.deltaY * 0.012,
      MIN_DISTANCE,
      MAX_DISTANCE
    );
    needsRender = true;
    requestFrame();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const step = 0.06;
    switch (event.key) {
      case "ArrowLeft":
        targetView.yaw -= step;
        break;
      case "ArrowRight":
        targetView.yaw += step;
        break;
      case "ArrowUp":
        targetView.pitch += step;
        break;
      case "ArrowDown":
        targetView.pitch -= step;
        break;
      case "+":
      case "=":
        targetView.distance -= 2;
        break;
      case "-":
      case "_":
        targetView.distance += 2;
        break;
      case "r":
      case "R":
        Object.assign(targetView, DEFAULT_VIEW);
        break;
      default:
        return;
    }
    event.preventDefault();
    clampView();
    needsRender = true;
    requestFrame();
  };
  const onVisibility = () => {
    hidden = document.visibilityState === "hidden";
    needsRender = true;
    requestFrame();
  };
  const onMotionPreference = () => {
    needsRender = true;
    requestFrame();
  };
  const onContextLost = (event: Event) => {
    event.preventDefault();
    if (!disposed) options.onFailure?.();
  };

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerUp);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  canvas.addEventListener("keydown", onKeyDown);
  canvas.addEventListener("webglcontextlost", onContextLost);
  document.addEventListener("visibilitychange", onVisibility);
  reducedMotion.addEventListener("change", onMotionPreference);

  const frame = (now: number) => {
    rafId = 0;
    if (disposed) return;
    const active = !paused && !hidden;
    const motion = active && motionAllowed();
    // Throttle only the real-time WebGL scene, not the rest of the launcher.
    if (motion && now - lastDraw < frameInterval && !dragging) {
      requestFrame();
      return;
    }
    const dt = Math.min(clock.getDelta(), 0.05);
    lastDraw = now;
    if (motion) {
      elapsed += dt;
      // Stationary cinematic composition: only subtle environmental motion.
      island.group.position.y = Math.sin(elapsed * 0.35) * 0.045;
      island.windTime.value = elapsed;
      for (const fragment of island.fragments) {
        fragment.position.y =
          (fragment.userData.baseY as number) +
          Math.sin(elapsed * 0.44 + (fragment.userData.phase as number)) * 0.11;
      }
      for (const cloud of island.clouds) {
        cloud.position.x += (cloud.userData.speed as number) * dt * 0.35;
        if (cloud.position.x > 22) cloud.position.x = -22;
      }
      for (const mist of island.mist) {
        mist.position.x = (mist.userData.baseX as number) +
          Math.sin(elapsed * (mist.userData.speed as number) + (mist.userData.phase as number)) * 1.4;
      }
      island.waterTexture.offset.y = (island.waterTexture.offset.y - dt * 0.28 + 1) % 1;
      island.portalTexture.offset.y = (island.portalTexture.offset.y + dt * 0.045) % 1;
      island.portalLight.intensity = 1.4 + Math.sin(elapsed * 0.7) * 0.16;
      island.portal.scale.setScalar(1 + Math.sin(elapsed * 0.4) * 0.008);
      (island.portalCore.material as THREE.MeshBasicMaterial).opacity =
        0.12 + Math.sin(elapsed * 0.7) * 0.018;
      island.lanternLight.intensity = 4.2 + Math.sin(elapsed * 2.3) * 0.12;
      island.cabinLight.intensity = 3.2 + Math.sin(elapsed * 1.4) * 0.08;

      // Small fireflies meander in independent 3D paths. A GPU shader fades
      // their glow in and out smoothly; no sprite GIFs or frame swapping.
      const positions = island.fireflies.geometry.getAttribute("position") as THREE.BufferAttribute;
      const seeds = island.fireflies.userData.seeds as Float32Array;
      island.fireflyTime.value = elapsed;
      for (let i = 0; i < positions.count; i += 1) {
        const index = i * 5;
        const phase = seeds[index + 3];
        const t = elapsed * seeds[index + 4];
        positions.setXYZ(
          i,
          seeds[index] + Math.sin(t * 0.72 + phase) * 0.55 + Math.sin(t * 0.23 + phase * 2) * 0.25,
          seeds[index + 1] + Math.sin(t * 0.95 + phase * 1.2) * 0.38,
          seeds[index + 2] + Math.cos(t * 0.61 + phase * 0.83) * 0.6
        );
      }
      positions.needsUpdate = true;

      // Separate falling leaf voxels rotate and flutter in the breeze.
      // 34 instanced transforms are inexpensive, even for weaker machines.
      for (let i = 0; i < island.fallingLeafData.length; i += 1) {
        const leaf = island.fallingLeafData[i];
        const fallProgress = (elapsed * leaf.fallSpeed + leaf.phase) % 10.5;
        leafPosition.set(
          leaf.x + Math.sin(elapsed * 0.6 + leaf.sway) * 0.52 + fallProgress * 0.16,
          8.8 - fallProgress,
          leaf.z + Math.cos(elapsed * 0.37 + leaf.sway) * 0.45
        );
        leafEuler.set(
          Math.sin(elapsed * 1.1 + leaf.sway) * 0.6,
          elapsed * 0.33 + leaf.sway,
          Math.cos(elapsed * 1.4 + leaf.sway) * 0.6
        );
        leafRotation.setFromEuler(leafEuler);
        leafScale.setScalar(leaf.size);
        leafMatrix.compose(leafPosition, leafRotation, leafScale);
        island.fallingLeaves.setMatrixAt(i, leafMatrix);
      }
      island.fallingLeaves.instanceMatrix.needsUpdate = true;
      needsRender = true;
    }

    if (active) {
      const damping = motion ? 1 - Math.pow(0.0015, dt) : 1;
      const yawDelta = targetView.yaw - view.yaw;
      const pitchDelta = targetView.pitch - view.pitch;
      const distanceDelta = targetView.distance - view.distance;
      if (
        Math.abs(yawDelta) > 1e-4 ||
        Math.abs(pitchDelta) > 1e-4 ||
        Math.abs(distanceDelta) > 1e-3
      ) {
        view.yaw += yawDelta * damping;
        view.pitch += pitchDelta * damping;
        view.distance += distanceDelta * damping;
        needsRender = true;
      }
    }
    if (needsRender && !hidden) {
      needsRender = false;
      applyCamera();
      renderer.render(scene, camera);
    }
    if (motion || (active && (dragging || needsRender || Math.abs(targetView.yaw - view.yaw) > 1e-4))) {
      requestFrame();
    }
  };
  loopReady = true;
  requestFrame();

  return {
    setPaused(next: boolean) {
      paused = next;
      needsRender = true;
      requestFrame();
    },
    resetView() {
      Object.assign(targetView, DEFAULT_VIEW);
      needsRender = true;
      requestFrame();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(rafId);
      observer.disconnect();
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerUp);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("keydown", onKeyDown);
      canvas.removeEventListener("webglcontextlost", onContextLost);
      document.removeEventListener("visibilitychange", onVisibility);
      reducedMotion.removeEventListener("change", onMotionPreference);
      const geometries = new Set<THREE.BufferGeometry>();
      const materials = new Set<THREE.Material>();
      const textures = new Set<THREE.Texture>([
        island.waterTexture, island.portalTexture, island.glowTexture, island.mistTexture, island.voxelTexture,
      ]);
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh || object instanceof THREE.Points || object instanceof THREE.Sprite) {
          geometries.add(object.geometry);
          const objectMaterials = Array.isArray(object.material) ? object.material : [object.material];
          for (const material of objectMaterials) {
            materials.add(material);
            const map = (material as THREE.MeshBasicMaterial).map;
            if (map) textures.add(map);
          }
        }
      });
      geometries.forEach((geometry) => geometry.dispose());
      materials.forEach((material) => material.dispose());
      textures.forEach((texture) => texture.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
