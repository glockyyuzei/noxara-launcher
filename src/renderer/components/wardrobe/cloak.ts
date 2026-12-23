import * as THREE from "three";

// Every cloak is this one model. Only the picture on it changes.
// It is Minecraft's cape shape: 10 wide, 16 high and 1 thick. It bends in rows, and three small
// springs make it swing. The website (three/cloak.ts) and the game (gfx/Cloak.java) use the same numbers.

const ROWS = 24, WIDE = 10, LENGTH = 16, THICK = 1, BACK = -2.3;
/** Places in Minecraft's cape picture of 64 x 32: x, y, width, height. */
const OUT = [1, 1, 10, 16], IN = [12, 1, 10, 16], LEFT = [0, 1, 1, 16], RIGHT = [11, 1, 1, 16], TOP = [1, 0, 10, 1], HEM = [11, 0, 10, 1];

/** A spring that follows a goal and swings a little past it. */
const spring = (force: number, brake: number) => { let v = 0; const s = { at: 0, run(goal: number, dt: number) { v += ((goal - s.at) * force - v * brake) * dt; s.at += v * dt; } }; return s; };

export interface Cloak {
  obj: THREE.Mesh;
  wear(map: THREE.Texture, glow: boolean): void;
  /** show goes from 0 (gone) to 1. walk is how fast the player walks, from 0 to 1. */
  tick(t: number, show: number, walk?: number): void;
  dispose(): void;
}
export function createCloak(): Cloak {
  const uv: number[] = [], info: number[] = [], index: number[] = [];
  const at = (r: number[], u: number, v: number) => uv.push((r[0] + 0.03 + u * (r[2] - 0.06)) / 64, 1 - (r[1] + 0.03 + v * (r[3] - 0.06)) / 32);
  // Four long sides, two points per row each: outside, inside, left and right.
  [OUT, IN, LEFT, RIGHT].forEach((r, side) => { for (let j = 0; j <= ROWS; j++) {
    const s = j / ROWS; at(r, side === 1 ? 1 : 0, s); at(r, side === 1 ? 0 : 1, s); info.push(s, side === 1 ? 0 : 1, s, side === 1 ? 0 : 1);
    if (j < ROWS) { const k = (side * (ROWS + 1) + j) * 2; index.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
  } });
  const caps = (ROWS + 1) * 8;
  [TOP, HEM].forEach((r, i) => { at(r, 0, 0); at(r, 1, 0); at(r, 0, 1); at(r, 1, 1); for (let k = 0; k < 4; k++) info.push(i, 1); const k = caps + i * 4; index.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); });
  const pos = new Float32Array((caps + 8) * 3), nor = new Float32Array(pos.length), g = new THREE.BufferGeometry();
  const pa = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage), na = new THREE.BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute("position", pa); g.setAttribute("normal", na); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute("info", new THREE.Float32BufferAttribute(info, 2)); g.setIndex(index);

  const u = { t: { value: 0 }, show: { value: 1 }, shine: { value: 1 } };
  // A plain dark picture until the real one is here, so nothing has to be prepared again later.
  const plain = new THREE.DataTexture(new Uint8Array([16, 17, 20, 255]), 1, 1); plain.colorSpace = THREE.SRGBColorSpace; plain.needsUpdate = true;
  const mat = new THREE.MeshStandardMaterial({ map: plain, roughness: 0.6, side: THREE.DoubleSide });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec2 info; varying vec2 vInfo;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvInfo = info;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform float t, show, shine; varying vec2 vInfo;")
      .replace("#include <map_fragment>", `#include <map_fragment>
      // It appears pixel by pixel from the shoulders down when it is put on.
      vec2 cell = floor(vMapUv * vec2(128., 64.)); float woven = show * 1.25 - vInfo.x - fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453) * .22; if (woven < 0.) discard;`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
      // Bright parts of the picture give light, and a slow wave of light runs down.
      float bright = smoothstep(.42, .95, max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b))) * vInfo.y;
      float wave = pow(.5 + .5 * cos(6.2832 * (vInfo.x * .8 - t * .15)), 7.);
      totalEmissiveRadiance += diffuseColor.rgb * bright * shine * (.34 + wave * 1.15);`);
  };
  const obj = new THREE.Mesh(g, mat); obj.frustumCulled = false;

  // ---- Movement: lift is back, side is left and right, twist turns the hem ----
  const lift = spring(46, 7), side = spring(38, 6), twist = spring(52, 7);
  const now = new THREE.Vector3(), was = new THREE.Vector3(), front = new THREE.Vector3(), scale = new THREE.Vector3(), q = new THREE.Quaternion();
  let yaw = 0, last = -1, fresh = true;

  function shape(t: number) {
    let x = 0, y = 0, z = BACK;
    for (let j = 0; j <= ROWS; j++) {
      const s = j / ROWS, wind = Math.sin(t * 0.55) * 0.5 + 0.5;
      // The wave runs from the shoulders to the hem and gets bigger on the way.
      const a = Math.max(0.03, 0.1 + lift.at * (0.55 + 0.45 * s) + Math.sin(t * 2.1 - s * 3.4) * (0.05 + 0.05 * wind) * s + Math.sin(t * 3.7 - s * 6) * 0.022 * s);
      const turn = twist.at * s + Math.sin(t * 1.4 - s * 2) * 0.035 * s, cy = Math.cos(a), sy = Math.sin(a), ax = Math.cos(turn), az = Math.sin(turn), h = WIDE / 2;
      if (j) { x += side.at * s * (LENGTH / ROWS); y -= cy * (LENGTH / ROWS); z -= sy * (LENGTH / ROWS); }
      const ny = sy, nz = -cy, ox = x, oy = y + ny * THICK, oz = z + nz * THICK;
      const put = (k: number, px: number, py: number, pz: number, nx: number, nny: number, nnz: number) => { k *= 3; pos[k] = px; pos[k + 1] = py; pos[k + 2] = pz; nor[k] = nx; nor[k + 1] = nny; nor[k + 2] = nnz; };
      const row = ROWS + 1, dx = ax * h, dz = az * h;
      put(j * 2, ox + dx, oy, oz + dz, az, ny, nz); put(j * 2 + 1, ox - dx, oy, oz - dz, az, ny, nz);
      put((row + j) * 2, x + dx, y, z + dz, 0, -ny, -nz); put((row + j) * 2 + 1, x - dx, y, z - dz, 0, -ny, -nz);
      put((row * 2 + j) * 2, x + dx, y, z + dz, 1, 0, 0); put((row * 2 + j) * 2 + 1, ox + dx, oy, oz + dz, 1, 0, 0);
      put((row * 3 + j) * 2, ox - dx, oy, oz - dz, -1, 0, 0); put((row * 3 + j) * 2 + 1, x - dx, y, z - dz, -1, 0, 0);
      if (j === 0 || j === ROWS) { const k = caps + (j ? 4 : 0), n = j ? -1 : 1; put(k, x + dx, y, z + dz, 0, n, 0); put(k + 1, x - dx, y, z - dz, 0, n, 0); put(k + 2, ox + dx, oy, oz + dz, 0, n, 0); put(k + 3, ox - dx, oy, oz - dz, 0, n, 0); }
    }
    pa.needsUpdate = na.needsUpdate = true;
  }

  return {
    obj,
    wear(next, glow) { mat.map = next; u.shine.value = glow ? 1 : 0; },
    tick(t, show, walk = 0) {
      u.t.value = t; u.show.value = show;
      if (t === last) return; // the same moment again, for example when animations are off
      obj.updateWorldMatrix(true, false); obj.matrixWorld.decompose(now, q, scale);
      const dt = Math.min(Math.max(t - last, 0.001), 0.05), jump = last < 0 || t - last > 0.5 || t < last; front.set(0, 0, 1).applyQuaternion(q);
      const next = Math.atan2(front.x, front.z);
      if (jump || fresh) { was.copy(now); yaw = next; fresh = false; }
      // Turning swings it out to the side, moving pushes it back.
      const turned = THREE.MathUtils.clamp(Math.atan2(Math.sin(next - yaw), Math.cos(next - yaw)) / dt, -9, 9), up = THREE.MathUtils.clamp((now.y - was.y) / dt / (scale.y || 1), -40, 40);
      for (let left = dt; left > 0; left -= 0.012) { const h = Math.min(left, 0.012); lift.run(Math.min(1.1, walk * 0.62 + Math.abs(turned) * 0.075 + Math.max(0, -up) * 0.03), h); side.run(-turned * 0.05, h); twist.run(-turned * 0.05, h); }
      was.copy(now); yaw = next; last = t; shape(t);
    },
    dispose() { plain.dispose(); g.dispose(); mat.dispose(); },
  };
}
