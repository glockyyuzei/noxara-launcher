import * as THREE from "three";
import { TILES, seededRandom, type Block, type IslandWorld, type Vec3 } from "./islandWorld";
import { makeTileTexture, makeTuftTexture, makeVineTexture, makeWaterTexture } from "./islandTextures";

// Everything that moves when the pointer touches an island: blocks, plants and water.
// The Home hero and the instance cards both use this, so they behave the same.

// ---- Easy settings ---------------------------------------------------------
/** 0 = black and white, 1 = full Minecraft colours. */
const COLOR = 0.4;
/** How wide the push is around the pointer, in blocks. */
const PUSH_RADIUS = 5.6;
/** How far a block travels, in blocks. */
const PUSH_DISTANCE = 1.9;
/** How fast water falls, in blocks per second. */
const FALL_SPEED = 9;
const GRAVITY = 24;
// ----------------------------------------------------------------------------

// Shared by blocks, grass and vines, and by the shadow pass, so they all move together.
const MOVE_PARS = /* glsl */ `
attribute vec3 aHost;
attribute vec3 aDir;
attribute float aLift;
attribute vec4 aInfo; // seed, bob phase, core, sway
uniform float uTime;
uniform vec3 uPointer;
uniform float uHeat;
varying float vLift;
varying float vHeat;
varying float vInner;
varying float vCore;
mat3 turn(vec3 axis, float angle) {
  float s = sin(angle), c = cos(angle), o = 1.0 - c;
  return mat3(
    o*axis.x*axis.x + c, o*axis.x*axis.y + axis.z*s, o*axis.z*axis.x - axis.y*s,
    o*axis.x*axis.y - axis.z*s, o*axis.y*axis.y + c, o*axis.y*axis.z + axis.x*s,
    o*axis.z*axis.x + axis.y*s, o*axis.y*axis.z - axis.x*s, o*axis.z*axis.z + c);
}
mat3 liftTurn() {
  vec3 axis = normalize(cross(aDir, vec3(0.31, 0.9, 0.22)) + vec3(0.01, aInfo.x - 0.5, 0.0));
  return turn(axis, aLift * (aInfo.x - 0.4) * 1.1);
}
`;
const MOVE_VERTEX = /* glsl */ `
#include <begin_vertex>
{
  vec3 p = (instanceMatrix * vec4(transformed, 1.0)).xyz;
  p = aHost + liftTurn() * (p - aHost) + aDir * aLift * ${PUSH_DISTANCE.toFixed(2)};
  p.xz += aInfo.w * vec2(sin(uTime * 1.1 + aHost.x * 0.5 + aHost.z * 0.4), cos(uTime * 0.8 + aHost.z * 0.6));
  p.y += aInfo.y > 0.0 ? sin(uTime * 0.6 + aInfo.y) * 0.22 : 0.0;
  float away = distance(p, uPointer);
  vHeat = uHeat * exp(-away * away / 15.0);
  vLift = aLift;
  vCore = aInfo.z;
  transformed = p;
}
`;

/** The stock shader applies instanceMatrix again after begin_vertex. We already did it. */
function skipInstanceMatrix(vertexShader: string): string {
  return vertexShader
    .replace("#include <project_vertex>", /* glsl */ `
      vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
      gl_Position = projectionMatrix * mvPosition;`)
    .replace("#include <worldpos_vertex>", "vec4 worldPosition = modelMatrix * vec4(transformed, 1.0);");
}

type Uniforms = Record<"uTime" | "uHeat" | "uColor", { value: number }> & {
  uPointer: { value: THREE.Vector3 };
  uTiles: { value: THREE.DataArrayTexture };
};

const GRAY = "mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))) * vec3(0.95, 0.99, 1.06), diffuseColor.rgb, uColor)";

function patchPlant(material: THREE.MeshLambertMaterial, uniforms: Uniforms) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = skipInstanceMatrix(MOVE_PARS + shader.vertexShader)
      .replace("#include <beginnormal_vertex>", "vec3 objectNormal = vec3(0.0, 1.0, 0.0); vInner = 0.0;")
      .replace("#include <begin_vertex>", MOVE_VERTEX);
    shader.fragmentShader = `uniform float uColor;\nvarying float vHeat;\n${shader.fragmentShader}`
      .replace("#include <map_fragment>", `#include <map_fragment>\ndiffuseColor.rgb = ${GRAY};`)
      // Light both sides of a leaf the same way, otherwise the back turns black.
      .replace("#include <normal_fragment_begin>", "vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;")
      .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance += vec3(0.85, 0.94, 1.0) * vHeat * 0.35;");
  };
}

function patchWater(material: THREE.MeshLambertMaterial, uniforms: Uniforms) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = skipInstanceMatrix(MOVE_PARS + shader.vertexShader)
      .replace("#include <beginnormal_vertex>", "vec3 objectNormal = liftTurn() * normal; vInner = 0.0;")
      .replace("#include <begin_vertex>", MOVE_VERTEX);
    shader.fragmentShader = `varying float vHeat;\nvarying float vLift;\n${shader.fragmentShader}`
      .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance += vec3(0.85, 0.94, 1.0) * (vHeat * 0.25 + clamp(vLift, 0.0, 1.0) * 0.2);");
  };
}

function patchBlocks(material: THREE.MeshLambertMaterial, uniforms: Uniforms) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = skipInstanceMatrix(/* glsl */ `
      attribute vec3 aTiles; // top, side, bottom
      attribute vec4 aAoBack;
      attribute vec4 aAoFront;
      varying vec3 vTile;
      varying float vAo;
      varying float vTint;
      ${MOVE_PARS}${shader.vertexShader}`)
      .replace("#include <beginnormal_vertex>", /* glsl */ `
        vec3 objectNormal = liftTurn() * normal;
        vInner = max(0.0, -dot(normal, aDir));
        vTile = vec3(uv, normal.y > 0.5 ? aTiles.x : normal.y < -0.5 ? aTiles.z : aTiles.y);
        vec3 c = step(0.0, position);
        vec4 pick = vec4((1.0-c.x)*(1.0-c.y), c.x*(1.0-c.y), (1.0-c.x)*c.y, c.x*c.y);
        vAo = mix(dot(pick, mix(aAoBack, aAoFront, c.z)), 1.0, clamp(aLift, 0.0, 1.0) * 0.7);
        vTint = 0.88 + aInfo.x * 0.22;`)
      .replace("#include <begin_vertex>", MOVE_VERTEX);
    shader.fragmentShader = /* glsl */ `
      precision highp sampler2DArray;
      #define LEAF ${TILES.indexOf("leaves")}.0
      #define BLOSSOM ${TILES.indexOf("blossom")}.0
      uniform sampler2DArray uTiles;
      uniform float uColor;
      varying vec3 vTile;
      varying float vAo;
      varying float vTint;
      varying float vLift;
      varying float vHeat;
      varying float vInner;
      varying float vCore;
      ${shader.fragmentShader}`
      .replace("#include <map_fragment>", /* glsl */ `
        vec4 tile = texture(uTiles, vec3(vTile.xy, floor(vTile.z + 0.5)));
        if (tile.a < 0.5 && vCore < 0.5) discard;
        diffuseColor.rgb *= tile.rgb * vTint * vAo;
        diffuseColor.rgb = ${GRAY};
        diffuseColor.rgb *= 1.0 - vCore * 0.55;`)
      .replace("#include <emissivemap_fragment>", /* glsl */ `
        // Light from inside: strong on the hidden layer and on faces turned inward,
        // plus a bright line along the edges of blocks that are moving.
        vec2 border = abs(vTile.xy - 0.5);
        float edge = smoothstep(0.40, 0.5, max(border.x, border.y));
        float lift = clamp(vLift, 0.0, 1.0);
        float glow = vCore * vHeat * 3.2
          + (1.0 - vCore) * (vInner * lift * 2.2 + edge * lift * ((abs(vTile.z - LEAF) < 0.5 || abs(vTile.z - BLOSSOM) < 0.5) ? 0.25 : 0.8) + vHeat * 0.03);
        totalEmissiveRadiance += vec3(0.86, 0.94, 1.0) * glow;`);
  };
}

function makeDepthMaterial(uniforms: Uniforms): THREE.MeshDepthMaterial {
  const material = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = skipInstanceMatrix(MOVE_PARS + shader.vertexShader)
      .replace("#include <begin_vertex>", MOVE_VERTEX);
  };
  return material;
}


/** Size of one piece of falling water, in blocks. */
const PIECE = 0.5;
const DROPS = 110;

/** Falling water. The texture sticks to where the piece started, so the stream looks
 * whole at rest and breaks into pieces when it is pushed. */
function makeFallMaterial(uniforms: Uniforms, map: THREE.Texture, drop: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uMap: { value: map }, uDrop: { value: drop } },
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute vec3 aHost;
      attribute vec3 aShift;
      attribute float aFlow;
      uniform float uTime;
      uniform vec3 uPointer;
      uniform float uHeat;
      varying vec2 vMapUv;
      varying float vDown;
      varying float vFlow;
      varying float vGlow;
      varying float vSide;
      void main() {
        // Less water means a thinner piece.
        vec3 local = position * vec3(0.6 + 0.4 * aFlow, 1.0, 0.45 + 0.55 * aFlow);
        vec3 p = aHost + local + aShift;
        vMapUv = vec2(aHost.x + position.x, (aHost.y + position.y) * 0.16) * vec2(0.5, 1.0) + vec2(0.0, uTime * 0.16 * ${FALL_SPEED.toFixed(1)});
        vDown = -aHost.y;
        vFlow = aFlow;
        float away = distance(p, uPointer);
        vGlow = uHeat * exp(-away * away / 9.0);
        vSide = abs(normal.x);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform float uDrop;
      varying vec2 vMapUv;
      varying float vDown;
      varying float vFlow;
      varying float vGlow;
      varying float vSide;
      void main() {
        vec3 color = texture2D(uMap, vMapUv).rgb * vec3(0.87, 0.91, 0.95) * (1.0 - vSide * 0.25);
        float fade = 1.0 - smoothstep(uDrop * 0.45, uDrop, vDown);
        gl_FragColor = vec4(color + vGlow * 0.4, fade * smoothstep(0.02, 0.45, vFlow) * 0.9 * (1.0 - vSide * 0.65));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

export interface IslandField {
  group: THREE.Group;
  /** 0 to 1: how strongly the pointer is affecting the island right now. */
  heat(): number;
  pointer: THREE.Vector3;
  raycast(ray: THREE.Ray): Vec3 | null;
  /** Moves everything forward. Returns true when shadows need a redraw. */
  step(dt: number, hit: Vec3 | null, wide?: boolean): boolean;
  setTime(time: number): void;
  /** Scatter every block, so they fly together. */
  scatter(): void;
  /** Put everything back in place at once. */
  settle(): void;
  dispose(): void;
}

export function createIslandField(world: IslandWorld): IslandField {
  const group = new THREE.Group();
  const { blocks, fall } = world;
  const uniforms: Uniforms = {
    uTime: { value: 0 },
    uHeat: { value: 0 },
    uColor: { value: COLOR },
    uPointer: { value: new THREE.Vector3(0, 0, 6) },
    uTiles: { value: makeTileTexture() },
  };
  const depthMaterial = makeDepthMaterial(uniforms);

  // Water on the island moves with the same springs as the blocks around it.
  const streamBlocks: Block[] = world.water.map((w) => {
    const bed = blocks.find((b) => b.x === w.x && b.y === w.y - 1 && b.z === w.z);
    return { ...(bed ?? blocks[0]), ...w, dir: [w.x * 0.03, 0.96, 0.28], core: false, bob: 0 };
  });
  const bodies = [...blocks, ...streamBlocks];
  const lift = new Float32Array(bodies.length);
  const speed = new Float32Array(bodies.length);
  const followers: Array<{ attribute: THREE.InstancedBufferAttribute; hosts: number[] }> = [];

  /** Adds an instanced mesh whose pieces follow the given bodies. */
  function addMesh(
    geometry: THREE.BufferGeometry, material: THREE.Material, hosts: number[],
    matrices: THREE.Matrix4[], sway: (b: Block) => number, castShadow = false
  ) {
    const list = hosts.map((i) => bodies[i]);
    const put = (name: string, size: number, read: (b: Block) => number[]) =>
      geometry.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap(read)), size));
    put("aHost", 3, (b) => [b.x, b.y, b.z]);
    put("aDir", 3, (b) => b.dir);
    put("aInfo", 4, (b) => [b.seed, b.bob, b.core ? 1 : 0, sway(b)]);
    const attribute = new THREE.InstancedBufferAttribute(new Float32Array(list.length), 1).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute("aLift", attribute);
    followers.push({ attribute: attribute as THREE.InstancedBufferAttribute, hosts });
    const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
    matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.frustumCulled = false;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    mesh.customDepthMaterial = depthMaterial;
    group.add(mesh);
  }

  // ---- Blocks --------------------------------------------------------------
  const blockGeometry = new THREE.BoxGeometry(1, 1, 1);
  const tile = (name: (typeof TILES)[number]) => TILES.indexOf(name);
  const perBlock = (name: string, size: number, read: (b: Block) => number[]) =>
    blockGeometry.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(blocks.flatMap(read)), size));
  perBlock("aTiles", 3, (b) => [tile(b.type.top), tile(b.type.side), tile(b.type.bottom)]);
  perBlock("aAoBack", 4, (b) => b.ao.slice(0, 4));
  perBlock("aAoFront", 4, (b) => b.ao.slice(4));
  const blockMaterial = new THREE.MeshLambertMaterial();
  patchBlocks(blockMaterial, uniforms);
  addMesh(blockGeometry, blockMaterial, blocks.map((_, i) => i),
    blocks.map((b) => new THREE.Matrix4().makeTranslation(b.x, b.y, b.z)), (b) => (b.type.leafy ? 0.05 : 0), true);

  // ---- Grass and vines -----------------------------------------------------
  const plant = (map: THREE.Texture) => {
    const material = new THREE.MeshLambertMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide });
    patchPlant(material, uniforms);
    return material;
  };
  const tufts = world.tufts.flatMap((t) => [t, { ...t, turn: t.turn + Math.PI / 2 }]);
  if (tufts.length) {
    addMesh(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), plant(makeTuftTexture()), tufts.map((t) => t.host), tufts.map((t) => {
      const b = blocks[t.host];
      return new THREE.Matrix4().makeRotationY(t.turn).scale(new THREE.Vector3(0.9, t.size, 0.9))
        .setPosition(b.x + t.dx, b.y + 0.5, b.z + t.dz);
    }), () => 0);
  }
  if (world.vines.length) {
    addMesh(new THREE.PlaneGeometry(0.9, 1).translate(0, -0.5, 0), plant(makeVineTexture()), world.vines.map((v) => v.host), world.vines.map((v) => {
      const b = blocks[v.host];
      return new THREE.Matrix4().makeRotationY(Math.atan2(v.nx, v.nz)).scale(new THREE.Vector3(1, v.length, 1))
        .setPosition(b.x + v.nx * 0.56, b.y + 0.45, b.z + v.nz * 0.56);
    }), () => 0.03);
  }

  // ---- Stream --------------------------------------------------------------
  const waterMap = makeWaterTexture();
  const streamMap = waterMap.clone();
  streamMap.repeat.set(0.5, 0.25);
  if (streamBlocks.length) {
    const material = new THREE.MeshLambertMaterial({ map: streamMap, transparent: true, opacity: 0.84, emissive: 0x33414e });
    patchWater(material, uniforms);
    addMesh(new THREE.BoxGeometry(1, 0.7, 1), material, streamBlocks.map((_, i) => blocks.length + i),
      streamBlocks.map((w) => new THREE.Matrix4().makeTranslation(w.x, w.y - 0.15, w.z)), () => 0);
  }

  // ---- Waterfall: a grid of small pieces, each with its own position and speed ----
  const columns = fall ? Math.round(fall.width / PIECE) : 0;
  const rows = fall ? Math.round(fall.drop / PIECE) : 0;
  const pieces = columns * rows;
  const home = new Float32Array(pieces * 3);
  const shift = new Float32Array(pieces * 3);
  const drift = new Float32Array(pieces * 3);
  const flow = new Float32Array(pieces).fill(1);
  const flowBefore = new Float32Array(pieces);
  const fallGeometry = new THREE.BoxGeometry(PIECE, PIECE, 0.34);
  const shiftAttribute = new THREE.InstancedBufferAttribute(shift, 3).setUsage(THREE.DynamicDrawUsage);
  const flowAttribute = new THREE.InstancedBufferAttribute(flow, 1).setUsage(THREE.DynamicDrawUsage);
  // Water blocks right at the lip: if they are knocked away, less water comes down.
  const lip = streamBlocks.map((b, i) => ({ b, i: blocks.length + i })).filter(({ b }) => fall && b.z >= fall.z - 1).map(({ i }) => i);
  if (fall) {
    for (let c = 0; c < columns; c += 1) {
      for (let row = 0; row < rows; row += 1) {
        home.set([fall.x + (c + 0.5) * PIECE, fall.top - (row + 0.5) * PIECE, fall.z + 0.68], (c * rows + row) * 3);
      }
    }
    fallGeometry.setAttribute("aHost", new THREE.InstancedBufferAttribute(home, 3));
    fallGeometry.setAttribute("aShift", shiftAttribute);
    fallGeometry.setAttribute("aFlow", flowAttribute);
    const mesh = new THREE.InstancedMesh(fallGeometry, makeFallMaterial(uniforms, waterMap, fall.drop), pieces);
    mesh.frustumCulled = false;
    mesh.renderOrder = 2;
    group.add(mesh);
  }

  // ---- Drops thrown off the water --------------------------------------------
  const rng = seededRandom(9);
  const drops = Array.from({ length: fall ? DROPS : 0 }, () => ({ x: 0, y: -99, z: 0, vx: 0, vy: 0, vz: 0, size: 0 }));
  const dropMesh = fall
    ? new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ color: 0xd7e4f0, emissive: 0x5b6a78 }), DROPS)
    : null;
  if (dropMesh) {
    dropMesh.frustumCulled = false;
    dropMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(dropMesh);
  }
  const dropMatrix = new THREE.Matrix4();
  let nextDrop = 0;
  let owed = 0;
  function throwDrop(x: number, y: number, z: number, push: number) {
    const drop = drops[nextDrop];
    nextDrop = (nextDrop + 1) % drops.length;
    Object.assign(drop, {
      x, y, z,
      vx: (rng() - 0.5) * (1.5 + push * 8),
      vy: rng() * (1 + push * 5),
      vz: 0.6 + rng() * (1 + push * 5),
      size: 0.1 + rng() * 0.16,
    });
  }

  function stepWater(dt: number, hit: Vec3 | null, radius: number) {
    if (!fall) return;
    let lipLift = 0;
    for (const i of lip) lipLift += Math.min(1, Math.abs(lift[i])) / lip.length;
    // The amount of water travels down, so a gap at the pointer falls away below it.
    flowBefore.set(flow);
    const moved = (FALL_SPEED * dt) / PIECE;
    let pushed = 0;
    let pushedAt = -1;
    for (let c = 0; c < columns; c += 1) {
      for (let row = 0; row < rows; row += 1) {
        const i = c * rows + row;
        const from = row - moved;
        const at = Math.floor(from);
        const above = at < 0 ? 1 - lipLift * 0.75 : flowBefore[c * rows + at];
        const below = at + 1 < 0 ? above : flowBefore[c * rows + Math.min(at + 1, rows - 1)];
        flow[i] = above + (below - above) * (from - at);

        const k = i * 3;
        let gx = 0;
        let gy = 0;
        let gz = 0;
        if (hit) {
          const dx = home[k] - hit.x;
          const dy = home[k + 1] - hit.y;
          const near = 1 - Math.hypot(dx, dy, (home[k + 2] - hit.z) * 0.6) / (radius * 0.62);
          if (near > 0) {
            // Water parts to both sides of the pointer and is thrown forward.
            const push = near * near * (3 - 2 * near);
            const side = Math.abs(dx) < 0.12 ? (c < columns / 2 ? -1 : 1) : Math.sign(dx);
            gx = side * push * 1.5;
            gy = -push * 0.35;
            gz = push * 1.35;
            flow[i] = Math.min(flow[i], 1 - push * 0.8);
            if (push > pushed) { pushed = push; pushedAt = i; }
          }
        }
        // The lip rises with the blocks under it.
        if (row < 3) { gy += lipLift * (3 - row) * 0.4; gz += lipLift * (3 - row) * 0.22; }
        const goal = [gx, gy, gz];
        for (let axis = 0; axis < 3; axis += 1) {
          drift[k + axis] += ((goal[axis] - shift[k + axis]) * 70 - drift[k + axis] * 10) * dt;
          shift[k + axis] += drift[k + axis] * dt;
        }
      }
    }
    shiftAttribute.needsUpdate = true;
    flowAttribute.needsUpdate = true;

    owed += dt * (3 + (pushed + lipLift) * 75);
    while (owed > 1) {
      owed -= 1;
      if (pushedAt >= 0) {
        const k = pushedAt * 3;
        throwDrop(home[k] + shift[k] + (rng() - 0.5) * 1.4, home[k + 1] + (rng() - 0.3) * 1.6, home[k + 2] + 0.3, pushed);
      } else {
        throwDrop(fall.x + rng() * fall.width, fall.top + lipLift, fall.z + 0.7, lipLift * 0.7);
      }
    }
    drops.forEach((drop, i) => {
      if (drop.y < -fall.drop - 3) {
        dropMatrix.makeScale(0, 0, 0);
      } else {
        drop.vy -= GRAVITY * dt;
        drop.x += drop.vx * dt;
        drop.y += drop.vy * dt;
        drop.z += drop.vz * dt;
        // Fast drops stretch, slow ones are cubes.
        dropMatrix.makeScale(drop.size, drop.size * (1 + Math.min(2, Math.abs(drop.vy) * 0.09)), drop.size).setPosition(drop.x, drop.y, drop.z);
      }
      dropMesh?.setMatrixAt(i, dropMatrix);
    });
    if (dropMesh) dropMesh.instanceMatrix.needsUpdate = true;
  }

  // ---- Springs -------------------------------------------------------------
  const pointer = uniforms.uPointer.value;
  let settled = false;
  const upload = () => {
    for (const { attribute, hosts } of followers) {
      for (let i = 0; i < hosts.length; i += 1) attribute.array[i] = lift[hosts[i]];
      attribute.needsUpdate = true;
    }
  };

  function stepOnce(dt: number, hit: Vec3 | null, radius: number): boolean {
    uniforms.uHeat.value += ((hit ? 1 : 0) - uniforms.uHeat.value) * (1 - Math.exp(-dt * (hit ? 7 : 4)));
    if (hit) {
      if (uniforms.uHeat.value < 0.05) pointer.copy(hit as THREE.Vector3);
      else pointer.lerp(hit as THREE.Vector3, 1 - Math.exp(-dt * 13));
    }
    stepWater(dt, hit ? pointer : null, radius);
    if (settled && !hit) return false;
    let moving = false;
    for (let i = 0; i < bodies.length; i += 1) {
      const b = bodies[i];
      if (b.core) continue;
      let goal = 0;
      if (hit) {
        const near = 1 - Math.hypot(b.x - pointer.x, b.y - pointer.y, b.z - pointer.z) / radius;
        if (near > 0) goal = near * near * (3 - 2 * near) * (0.6 + b.seed * 0.65);
      }
      // Each block has its own stiffness, so neighbours do not move as one slab.
      const stiffness = 55 + b.seed * 65;
      speed[i] += ((goal - lift[i]) * stiffness - speed[i] * 9.5) * dt;
      lift[i] += speed[i] * dt;
      if (Math.abs(speed[i]) > 0.002 || Math.abs(goal - lift[i]) > 0.002) moving = true;
      else lift[i] = goal;
    }
    settled = !moving && uniforms.uHeat.value < 0.01;
    return true;
  }

  return {
    group,
    pointer,
    heat: () => uniforms.uHeat.value,
    raycast(ray) {
      const solid = world.raycast(ray.origin, ray.direction);
      if (!fall) return solid;
      // The waterfall is a flat sheet, so test it separately and keep the nearer hit.
      const t = (fall.z + 0.7 - ray.origin.z) / ray.direction.z;
      const x = ray.origin.x + ray.direction.x * t;
      const y = ray.origin.y + ray.direction.y * t;
      const wet = t > 0 && x > fall.x - 0.4 && x < fall.x + fall.width + 0.4 && y < fall.top + 0.3 && y > fall.top - fall.drop * 0.85;
      if (!wet) return solid;
      const water = { x, y, z: fall.z + 0.7 };
      if (!solid) return water;
      return Math.hypot(solid.x - ray.origin.x, solid.y - ray.origin.y, solid.z - ray.origin.z) < t ? solid : water;
    },
    step(dt, hit, wide = false) {
      const radius = PUSH_RADIUS * (wide ? 1.45 : 1);
      // Two short steps keep the springs stable if a frame is slow.
      const first = stepOnce(dt / 2, hit, radius);
      const second = stepOnce(dt / 2, hit, radius);
      if (first || second) upload();
      return first || second;
    },
    setTime(time) {
      uniforms.uTime.value = time;
      streamMap.offset.y = (time * 0.12) % 1;
    },
    scatter() {
      bodies.forEach((b, i) => { if (!b.core) lift[i] = 3 + b.seed * 5; });
      settled = false;
    },
    settle() {
      for (const list of [lift, speed, shift, drift]) list.fill(0);
      flow.fill(1);
      drops.forEach((drop) => { drop.y = -99; });
      uniforms.uHeat.value = 0;
      settled = true;
      stepWater(0, null, PUSH_RADIUS);
      upload();
    },
    dispose() {
      group.traverse((object) => {
        if (!(object instanceof THREE.InstancedMesh)) return;
        object.geometry.dispose();
        const material = object.material as THREE.MeshLambertMaterial;
        material.map?.dispose();
        material.dispose();
        object.dispose();
      });
      waterMap.dispose();
      depthMaterial.dispose();
      uniforms.uTiles.value.dispose();
    },
  };
}
