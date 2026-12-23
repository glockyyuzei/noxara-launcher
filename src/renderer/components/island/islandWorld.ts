// Block data for the Home hero island. No three.js in here: this file only decides
// which block sits where, and answers "which block is under this ray?".

export const TILES = [
  "grassTop", "grassSide", "dirt", "stone", "cobble", "deep",
  "logSide", "logTop", "leaves", "brick", "plank", "path",
  "blossom", "snowTop", "snowSide", "sand",
] as const;
export type Tile = (typeof TILES)[number];

interface BlockType {
  top: Tile;
  side: Tile;
  bottom: Tile;
  leafy?: boolean;
}

const BLOCKS = {
  grass: { top: "grassTop", side: "grassSide", bottom: "dirt" },
  dirt: { top: "dirt", side: "dirt", bottom: "dirt" },
  stone: { top: "stone", side: "stone", bottom: "stone" },
  cobble: { top: "cobble", side: "cobble", bottom: "cobble" },
  deep: { top: "deep", side: "deep", bottom: "deep" },
  log: { top: "logTop", side: "logSide", bottom: "logTop" },
  leaves: { top: "leaves", side: "leaves", bottom: "leaves", leafy: true },
  brick: { top: "brick", side: "brick", bottom: "brick" },
  plank: { top: "plank", side: "plank", bottom: "plank" },
  path: { top: "path", side: "cobble", bottom: "cobble" },
  blossom: { top: "blossom", side: "blossom", bottom: "blossom", leafy: true },
  snow: { top: "snowTop", side: "snowSide", bottom: "dirt" },
  sand: { top: "sand", side: "sand", bottom: "sand" },
} satisfies Record<string, BlockType>;
export type BlockName = keyof typeof BLOCKS;
const NAMES = Object.keys(BLOCKS) as BlockName[];

export interface Block {
  x: number;
  y: number;
  z: number;
  type: BlockType;
  /** Hidden one layer below the surface. Stays still and lights up behind moving blocks. */
  core: boolean;
  /** Direction the block travels when the pointer pushes it out. */
  dir: [number, number, number];
  /** Corner shading, one value per cube corner (x + 2y + 4z). */
  ao: number[];
  seed: number;
  /** 0 for the main island, otherwise the bobbing phase of a small floating rock. */
  bob: number;
}

export interface Tuft { host: number; dx: number; dz: number; size: number; turn: number }
export interface Vine { host: number; nx: number; nz: number; length: number }

export interface IslandWorld {
  blocks: Block[];
  tufts: Tuft[];
  vines: Vine[];
  water: Array<{ x: number; y: number; z: number }>;
  /** Waterfall: left edge, width, height of the lip and how far it drops. */
  fall: { x: number; width: number; top: number; z: number; drop: number } | null;
  /** Glowing blocks such as windows and lamps. */
  lights: Array<{ x: number; y: number; z: number; w: number; h: number; d: number }>;
  raycast(origin: Vec3, dir: Vec3): Vec3 | null;
}
export interface Vec3 { x: number; y: number; z: number }

export function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FACES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const;

function createGrid(size: number) {
  const half = size / 2;
  const cells = new Uint8Array(size ** 3); // 0 = air, otherwise block index + 1
  const index = (x: number, y: number, z: number) => (x + half) + (y + half) * size + (z + half) * size * size;
  const inside = (x: number, y: number, z: number) =>
    x >= -half && x < half && y >= -half && y < half && z >= -half && z < half;
  const get = (x: number, y: number, z: number) => (inside(x, y, z) ? cells[index(x, y, z)] : 0);
  return {
    size,
    half,
    index,
    get,
    set(x: number, y: number, z: number, name: BlockName) {
      if (inside(x, y, z)) cells[index(x, y, z)] = NAMES.indexOf(name) + 1;
    },
    clear(x: number, y: number, z: number) { if (inside(x, y, z)) cells[index(x, y, z)] = 0; },
    nameAt: (x: number, y: number, z: number) => NAMES[get(x, y, z) - 1],
    /** Bobbing phase of blocks that belong to small floating rocks. */
    bobs: new Map<number, number>(),
  };
}
type Grid = ReturnType<typeof createGrid>;

/** Turns a filled grid into what the scene needs: visible blocks, plants and the raycast. */
function finishWorld(
  grid: Grid,
  rng: () => number,
  extras: Pick<IslandWorld, "water" | "fall" | "lights">
): IslandWorld {
  const { size: SIZE, half: HALF, index, get, nameAt, bobs } = grid;
  const { fall } = extras;

  // --- Keep the surface plus one hidden layer --------------------------------
  const exposed = (x: number, y: number, z: number) =>
    FACES.some(([a, b, c]) => !get(x + a, y + b, z + c));
  const blocks: Block[] = [];
  for (let z = -HALF; z < HALF; z += 1) {
    for (let y = -HALF; y < HALF; y += 1) {
      for (let x = -HALF; x < HALF; x += 1) {
        if (!get(x, y, z)) continue;
        const surface = exposed(x, y, z);
        const core = !surface && FACES.some(([a, b, c]) => exposed(x + a, y + b, z + c));
        if (!surface && !core) continue;

        // Away from the island centre, leaning toward whichever sides are open.
        let [dx, dy, dz] = [x / 9, (y - 1) / 9, z / 7];
        for (const [a, b, c] of FACES) {
          if (!get(x + a, y + b, z + c)) { dx += a * 0.7; dy += b * 0.7; dz += c * 0.7; }
        }
        const length = Math.hypot(dx, dy, dz) || 1;

        const ao: number[] = [];
        for (let corner = 0; corner < 8; corner += 1) {
          const sx = corner & 1 ? 1 : -1;
          const sy = corner & 2 ? 1 : -1;
          const sz = corner & 4 ? 1 : -1;
          let solid = 0;
          for (let n = 1; n < 8; n += 1) {
            if (get(x + (n & 1 ? sx : 0), y + (n & 2 ? sy : 0), z + (n & 4 ? sz : 0))) solid += 1;
          }
          ao.push(1 - 0.72 * Math.min(1, Math.max(0, (solid - 3) / 3)));
        }
        blocks.push({
          x, y, z, core, ao,
          type: BLOCKS[nameAt(x, y, z)],
          dir: [dx / length, dy / length, dz / length],
          seed: rng(),
          bob: bobs.get(index(x, y, z)) ?? 0,
        });
      }
    }
  }

  // --- Grass tufts and vines, each attached to the block it grows on ----------
  const tufts: Tuft[] = [];
  const vines: Vine[] = [];
  blocks.forEach((block, host) => {
    if (block.core || !["grass", "snow"].includes(nameAt(block.x, block.y, block.z))) return;
    if (!get(block.x, block.y + 1, block.z) && rng() < 0.36) {
      tufts.push({
        host, dx: (rng() - 0.5) * 0.4, dz: (rng() - 0.5) * 0.4,
        size: 0.55 + rng() * 0.4, turn: rng() * Math.PI,
      });
    }
    for (const [nx, nz] of [[0, 1], [1, 0], [-1, 0]]) {
      if (get(block.x + nx, block.y, block.z + nz) || rng() > 0.2) continue;
      if (nz === 1 && fall && block.x > fall.x - 1 && block.x < fall.x + fall.width + 1) continue; // leave the waterfall clear
      vines.push({ host, nx, nz, length: block.bob ? 1 : 1.5 + Math.floor(rng() * 3) });
    }
  });

  // Steps through the grid cell by cell, so it only tests blocks the ray touches.
  function raycast(origin: Vec3, dir: Vec3): Vec3 | null {
    const lo = -HALF - 0.5;
    const hi = HALF - 0.5;
    let enter = 0;
    let leave = Infinity;
    for (const axis of ["x", "y", "z"] as const) {
      const inv = 1 / (dir[axis] || 1e-9);
      const a = (lo - origin[axis]) * inv;
      const b = (hi - origin[axis]) * inv;
      enter = Math.max(enter, Math.min(a, b));
      leave = Math.min(leave, Math.max(a, b));
    }
    if (enter >= leave) return null;
    let t = enter + 1e-4;
    const at = (axis: "x" | "y" | "z") => origin[axis] + dir[axis] * t;
    for (let step = 0; step < SIZE * 3 && t < leave; step += 1) {
      const [cx, cy, cz] = [Math.round(at("x")), Math.round(at("y")), Math.round(at("z"))];
      if (get(cx, cy, cz)) return { x: at("x"), y: at("y"), z: at("z") };
      let next = Infinity;
      for (const [axis, c] of [["x", cx], ["y", cy], ["z", cz]] as const) {
        const d = dir[axis];
        if (Math.abs(d) < 1e-9) continue;
        next = Math.min(next, (c + Math.sign(d) * 0.5 - origin[axis]) / d);
      }
      t = Math.max(next, t) + 1e-4;
    }
    return null;
  }

  return { blocks, tufts, vines, ...extras, raycast };
}

/** The big island on Home. */
export function buildIslandWorld(): IslandWorld {
  const rng = seededRandom(20261222);
  const grid = createGrid(36);
  const { index, get, set, clear, bobs } = grid;

  // --- Ground ---------------------------------------------------------------
  const RX = 9;
  const RZ = 6.6;
  const tops = new Map<string, number>();
  for (let x = -10; x <= 10; x += 1) {
    for (let z = -8; z <= 8; z += 1) {
      const angle = Math.atan2(z / RZ, x / RX);
      const wobble = 1 + 0.1 * Math.sin(angle * 3 + 1.1) + 0.07 * Math.sin(angle * 7 + 0.4);
      const r = Math.hypot(x / RX, z / RZ) / wobble;
      if (r > 1) continue;
      let top = 0;
      if (z < -1 && x > 0) top = 1; // terrace under the arch
      if (z < -3 && x > 1) top = 2;
      if (x < -2 && z < 0) top = 1; // mound under the tree
      const depth = 2 + Math.pow(1 - r, 0.8) * 8.5 + rng() * 1.8;
      const bottom = Math.round(top - depth);
      tops.set(`${x},${z}`, top);
      for (let y = top; y >= bottom; y -= 1) {
        const d = top - y;
        if (d === 0) set(x, y, z, "grass");
        else if (d <= 1 + (rng() < 0.55 ? 1 : 0)) set(x, y, z, "dirt");
        else if (d <= 5) set(x, y, z, rng() < 0.35 ? "cobble" : "stone");
        else set(x, y, z, rng() < 0.7 ? "deep" : "stone");
      }
    }
  }

  // --- Stream from the arch to the front edge -------------------------------
  const water: IslandWorld["water"] = [];
  let fallZ = 0;
  for (const x of [1, 2]) {
    for (let z = -2; z <= 8; z += 1) {
      const top = tops.get(`${x},${z}`);
      if (top === undefined) continue;
      clear(x, top, z);
      set(x, top - 1, z, "cobble");
      set(x, top - 2, z, "stone");
      water.push({ x, y: top, z });
      fallZ = Math.max(fallZ, z);
    }
  }
  // Square off the lip so the fall has one straight edge.
  for (const x of [1, 2]) {
    if (!tops.has(`${x},${fallZ}`)) {
      set(x, -1, fallZ, "cobble");
      set(x, -2, fallZ, "stone");
      water.push({ x, y: 0, z: fallZ });
    }
  }

  // --- Stone arch -----------------------------------------------------------
  const wall = (x: number, y: number, z: number) => set(x, y, z, rng() < 0.75 ? "brick" : "cobble");
  for (const z of [-5, -4]) {
    for (let y = 2; y <= 7; y += 1) {
      for (const x of [2, 3, 6, 7]) {
        if (y === 7 && (x === 2 || x === 7)) continue;
        if (y === 6 && x === 7 && z === -4) continue;
        wall(x, y, z);
      }
    }
    for (const x of [3, 4, 5, 6]) {
      wall(x, 7, z);
      if (x === 4 || x === 5) wall(x, 8, z);
    }
  }
  for (const [x, y, z] of [[8, 2, -3], [8, 3, -4], [8, 2, -4], [1, 2, -4], [2, 2, -3], [7, 2, -3], [1, 3, -5], [1, 2, -5]]) {
    if (tops.has(`${x},${z}`)) wall(x, y, z);
  }
  for (const [x, z] of [[4, -3], [5, -3], [4, -2], [5, -2], [4, -1], [3, 0], [4, 0], [-1, 2], [0, 2], [-2, 3], [-3, 3]]) {
    const top = tops.get(`${x},${z}`);
    if (top !== undefined) set(x, top, z, "path");
  }

  // --- Tree -----------------------------------------------------------------
  const tx = -4;
  const tz = -2;
  for (let y = 2; y <= 8; y += 1) set(tx, y, tz, "log");
  set(tx + 1, 2, tz, "log");
  set(tx, 2, tz + 1, "log");
  set(tx - 1, 2, tz, "log");
  set(tx + 1, 6, tz, "log");
  const canopies = [
    { x: tx, y: 8.4, z: tz, rx: 4.4, ry: 2, rz: 3.8 },
    { x: tx + 0.4, y: 10.4, z: tz, rx: 2.7, ry: 1.7, rz: 2.4 },
    { x: tx + 2.4, y: 7.1, z: tz + 1.2, rx: 2.4, ry: 1.5, rz: 2.2 },
    { x: tx - 2.2, y: 7.2, z: tz + 1.4, rx: 2.6, ry: 1.5, rz: 2.2 },
  ];
  for (let x = -12; x <= 3; x += 1) {
    for (let y = 5; y <= 13; y += 1) {
      for (let z = -8; z <= 4; z += 1) {
        if (get(x, y, z)) continue;
        const d = Math.min(...canopies.map((c) =>
          Math.hypot((x - c.x) / c.rx, (y - c.y) / c.ry, (z - c.z) / c.rz)));
        if (d < 0.86 || (d < 1.04 && rng() < 0.62)) set(x, y, z, "leaves");
      }
    }
  }

  // --- Lantern post ---------------------------------------------------------
  for (let y = 1; y <= 4; y += 1) set(-7, y, 2, "plank");
  set(-7, 4, 3, "plank");
  set(-7, 4, 4, "plank");

  // --- Small floating rocks -------------------------------------------------
  const rocks = [
    { x: 12, y: 6, z: -3, phase: 0.8 },
    { x: 13, y: -3, z: 1, phase: 2.6 },
    { x: -12, y: -4, z: 3, phase: 4.1 },
    { x: -13, y: 4, z: -4, phase: 5.2 },
  ];
  for (const rock of rocks) {
    for (const [dx, dz] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const depth = 1 + Math.floor(rng() * 2.3);
      for (let d = 0; d <= depth; d += 1) {
        const [x, y, z] = [rock.x + dx, rock.y - d, rock.z + dz];
        set(x, y, z, d === 0 ? "grass" : d === 1 ? "dirt" : "stone");
        bobs.set(index(x, y, z), rock.phase);
      }
    }
  }

  return finishWorld(grid, rng, {
    water,
    fall: { x: 0.5, width: 2, top: 0.2, z: fallZ, drop: 11.5 },
    lights: [],
  });
}

/** A small island for an instance card. The same seed always gives the same island. */
export function buildMiniWorld(seedText: string): IslandWorld {
  let seed = 2166136261;
  for (const char of seedText) seed = Math.imul(seed ^ char.charCodeAt(0), 16777619);
  const rng = seededRandom(seed);
  const pick = <T,>(items: readonly T[]) => items[Math.floor(rng() * items.length)];
  const grid = createGrid(24);
  const { get, set, clear } = grid;
  const lights: IslandWorld["lights"] = [];
  const water: IslandWorld["water"] = [];
  let fall: IslandWorld["fall"] = null;

  // --- Ground: a different outline, size and depth every time -----------------
  const ground = pick(["grass", "grass", "grass", "snow", "sand"] as const);
  const rx = 5 + rng() * 1.6;
  const rz = 3.9 + rng() * 1.1;
  const phase = rng() * 6.28;
  const depthScale = 3.6 + rng() * 2.6;
  const onGround = (x: number, z: number) => {
    const angle = Math.atan2(z / rz, x / rx);
    const wobble = 1 + 0.1 * Math.sin(angle * 3 + phase) + 0.08 * Math.sin(angle * 5 + phase * 2);
    return Math.hypot(x / rx, z / rz) / wobble;
  };
  for (let x = -9; x <= 9; x += 1) {
    for (let z = -8; z <= 8; z += 1) {
      const r = onGround(x, z);
      if (r > 1) continue;
      const bottom = -Math.round(1 + (1 - r) ** 0.8 * depthScale + rng() * 1.4);
      for (let y = 0; y >= bottom; y -= 1) {
        const soil = ground === "sand" ? "sand" : "dirt";
        set(x, y, z, y === 0 ? ground : y >= -1 ? soil : rng() < 0.4 ? "cobble" : y < -4 ? "deep" : "stone");
      }
    }
  }
  const free = (x: number, z: number) => onGround(x, z) <= 0.86 && !get(x, 1, z);
  const wall = (x: number, y: number, z: number) => set(x, y, z, rng() < 0.75 ? "brick" : "cobble");
  const light = (x: number, y: number, z: number, w = 0.7, h = 0.7, d = 0.12) => lights.push({ x, y, z, w, h, d });

  // --- Things that can stand on it ---------------------------------------------
  const foliage = ground === "snow" ? "leaves" : pick(["leaves", "leaves", "blossom"] as const);
  const tree = (tx: number, tz: number, height: number, radius: number) => {
    for (let y = 1; y <= height; y += 1) set(tx, y, tz, "log");
    const flat = 0.55 + rng() * 0.3;
    for (let x = -11; x < 11; x += 1) {
      for (let y = height - 1; y < height + 4; y += 1) {
        for (let z = -9; z < 9; z += 1) {
          if (get(x, y, z)) continue;
          const d = Math.hypot((x - tx) / radius, (y - height - 0.5) / (radius * flat), (z - tz) / radius);
          if (d < 0.82 || (d < 1.04 && rng() < 0.6)) set(x, y, z, foliage);
        }
      }
    }
  };
  const pine = (tx: number, tz: number, height: number) => {
    for (let y = 1; y <= height; y += 1) set(tx, y, tz, "log");
    for (let y = 2; y <= height + 1; y += 1) {
      const reach = Math.max(0, Math.round((height + 1 - y) * 0.42 + (y % 2) * 0.6));
      for (let x = -reach; x <= reach; x += 1) {
        for (let z = -reach; z <= reach; z += 1) {
          if (Math.abs(x) + Math.abs(z) <= reach && !get(tx + x, y, tz + z)) set(tx + x, y, tz + z, "leaves");
        }
      }
    }
  };
  const main: Record<string, () => void> = {
    grove() {
      tree(-1, -1, 3 + Math.floor(rng() * 2), 2.7 + rng() * 0.8);
      if (rng() < 0.7) tree(4, 1, 2, 1.5);
    },
    pines() {
      pine(-2, -1, 7);
      pine(2, -2, 5);
      pine(1, 2, 4);
    },
    arch() {
      const half = pick([2, 3]);
      const top = 4 + Math.floor(rng() * 2);
      for (const z of [-2, -1]) {
        for (let y = 1; y <= top; y += 1) for (const x of [-half, half]) wall(x, y, z);
        for (let x = -half; x <= half; x += 1) if (x === 0 || rng() < 0.92) wall(x, top + 1, z);
        if (rng() < 0.7) wall(0, top + 2, z);
      }
      wall(half + 1, 1, -1);
      light(0, (top + 1) / 2, -1.45, half * 2 - 1, top, 0.1);
    },
    cottage() {
      const w = pick([2, 3]);
      for (let x = -w; x <= w; x += 1) {
        for (let z = -3; z <= 1; z += 1) {
          const corner = Math.abs(x) === w && (z === -3 || z === 1);
          if (Math.abs(x) === w || z === -3 || z === 1) for (let y = 1; y <= 2; y += 1) set(x, y, z, corner ? "log" : "plank");
        }
      }
      for (let step = 0; step <= w; step += 1) {
        for (let x = -w - 1 + step; x <= w + 1 - step; x += 1) for (let z = -4; z <= 2; z += 1) set(x, 3 + step, z, ground === "snow" && step === w ? "snow" : "brick");
      }
      light(-1, 1.6, 1.52);
      light(1, 1.6, 1.52);
      if (rng() < 0.6) for (let y = 4; y <= 5 + w; y += 1) set(w - 1, y, -2, "cobble");
    },
    forge() {
      for (let x = -3; x <= 1; x += 1) for (let z = -3; z <= 0; z += 1) for (let y = 1; y <= 3; y += 1) if (!(z === 0 && y <= 2 && x === -1)) wall(x, y, z);
      for (let y = 4; y <= 6 + Math.floor(rng() * 2); y += 1) set(-1, y, -2, "cobble");
      for (const [x, y] of [[3, 1], [2, 2], [3, 2], [4, 2]]) set(x, y, 1, "deep");
      light(-1, 1.5, -0.3, 1, 2, 0.1);
    },
    ruins() {
      for (const x of [-3, 3]) for (let y = 1; y <= 2 + Math.floor(rng() * 5); y += 1) for (const z of [-1, 0]) set(x, y, z, rng() < 0.6 ? "deep" : "cobble");
      for (const [x, z] of [[-1, 0], [0, 0], [1, 0], [0, 1], [0, -1]]) set(x, 1, z, "path");
      light(0, 3.4, 0, 1.3, 1.3, 1.3);
    },
    tower() {
      const height = 6 + Math.floor(rng() * 2);
      for (let y = 1; y <= height; y += 1) {
        for (let x = -1; x <= 1; x += 1) for (let z = -2; z <= 0; z += 1) wall(x, y, z);
      }
      for (let x = -2; x <= 2; x += 1) for (let z = -3; z <= 1; z += 1) if ((x + z) % 2 === 0 || (Math.abs(x) < 2 && z > -3 && z < 1)) wall(x, height + 1, z);
      light(0, height - 1, 0.52, 0.8, 1.1);
      light(0, 1.6, 0.52, 0.8, 1.2);
    },
    crystals() {
      for (const [x, z, h] of [[-1, -1, 5], [0, -1, 7], [1, -2, 4], [-2, 1, 2], [2, 1, 3]]) for (let y = 1; y <= h; y += 1) set(x, y, z, y === h ? "path" : "deep");
      light(-1, 5.9, -1, 0.7, 0.9, 0.7);
      light(0, 7.9, -1, 0.7, 0.9, 0.7);
      light(2, 3.9, 1, 0.6, 0.8, 0.6);
    },
  };

  // A stream is cut before building, so nothing stands in it.
  if (rng() < 0.45 && ground !== "sand") {
    const x = pick([-4, 3]);
    let last = 0;
    for (let z = -2; z <= 8; z += 1) {
      if (onGround(x, z) > 1) break;
      clear(x, 0, z);
      set(x, -1, z, "cobble");
      water.push({ x, y: 0, z });
      last = z;
    }
    if (water.length > 2) fall = { x: x - 0.5, width: 1, top: 0.2, z: last, drop: 7 };
  }
  const isWater = (x: number, z: number) => water.some((w) => w.x === x && w.z === z);
  main[pick(Object.keys(main))]();
  // Whatever was built over the stream is removed again.
  for (const w of water) for (let y = 0; y <= 2; y += 1) clear(w.x, y, w.z);

  // --- Small extras in empty spots ----------------------------------------------
  for (let i = 0; i < 5; i += 1) {
    const x = Math.round((rng() - 0.5) * rx * 2);
    const z = Math.round((rng() - 0.2) * rz * 1.4);
    if (!free(x, z) || isWater(x, z)) continue;
    const extra = rng();
    if (extra < 0.3) set(x, 1, z, "cobble");
    else if (extra < 0.5) set(x, 1, z, foliage);
    else if (extra < 0.62 && lights.length < 3) { set(x, 1, z, "plank"); light(x, 1.85, z, 0.5, 0.6, 0.5); }
    else set(x, 0, z, "path");
  }
  // One or two loose rocks floating beside it.
  for (let i = 0; i < 2; i += 1) {
    if (rng() < 0.35) continue;
    const x = (i ? 1 : -1) * 9;
    const y = Math.round(-3 + rng() * 7);
    const z = Math.round(-2 + rng() * 4);
    set(x, y, z, ground);
    set(x, y - 1, z, "stone");
    const bob = 1 + rng() * 5;
    grid.bobs.set(grid.index(x, y, z), bob);
    grid.bobs.set(grid.index(x, y - 1, z), bob);
  }
  return finishWorld(grid, rng, { water, fall, lights });
}
