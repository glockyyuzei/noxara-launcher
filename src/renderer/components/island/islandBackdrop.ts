import * as THREE from "three";
import { seededRandom } from "./islandWorld";

// The world behind the hero island: snowy block mountains with pine trees, waterfalls,
// small camps with a light on, and far floating islands, under a square moon.
// One draw call for the land, one for the sky, and no image files.

// ---- Easy settings ---------------------------------------------------------
const THEMES = {
  dark: { top: "#1b1f25", mist: "#727b86", low: "#15171b", rock: "#14161a", light: "#a3adb8", snow: "#ccd5df", pine: "#1a201f", moon: "#eef3f8", stars: 1 },
  light: { top: "#c3cad2", mist: "#f3f5f7", low: "#d9dde2", rock: "#98a1ab", light: "#ffffff", snow: "#ffffff", pine: "#77837f", moon: "#ffffff", stars: 0 },
};
/** Size of one mountain block. */
const STEP = 4;
/** How tall the mountains get. */
const HEIGHT = 37;
/** Snow lies on everything above this height. */
const SNOW_LINE = -9;
/** 0 to 1: how many of the lower slopes have trees. */
const TREES = 0.34;
/** Moon: left to right, bottom to top (0 to 1), and size. */
const MOON = { x: 0.475, y: 0.86, size: 0.046 };
/** Far floating islands: [left to right, distance, height, size]. */
const FAR_ISLANDS = [[-0.5, 104, -1, 0.95], [-0.2, 138, 1, 1.25], [0.2, 126, 2, 1.1], [0.36, 98, 0, 0.8]];
// ----------------------------------------------------------------------------

// The sky and the mountains read the mist colour from the same screen position, so
// mountains melt into the sky with no visible edge.
const MIST = /* glsl */ `
uniform vec3 uTop;
uniform vec3 uMist;
uniform vec3 uLow;
uniform vec2 uSize;
vec3 mistColor() {
  float y = gl_FragCoord.y / uSize.y;
  vec3 color = mix(uLow, uMist, smoothstep(0.0, 0.62, y));
  color = mix(color, uTop, smoothstep(0.66, 1.08, y));
  // A little grain stops the gradient from showing bands.
  float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  return color + (grain - 0.5) / 160.0;
}
`;

// What a block is made of. The shader reads this number.
const ROCK = 0;
const PINE = 1;
const WATER = 2;
const LAMP = 3;

const SKY = /* glsl */ `
uniform vec3 uMoon;
uniform float uStars;
uniform float uTime;
uniform vec3 uMoonPlace;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float smoothNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
// Flat square clouds like the ones in the game. cell = size of one square in pixels.
float blockClouds(vec2 pixel, float cell, float speed, float seed) {
  vec2 square = floor(vec2(pixel.x + uTime * speed, pixel.y) / vec2(cell, cell * 0.5));
  return smoothstep(0.56, 0.6, smoothNoise(square * vec2(0.09, 0.3) + seed) * 0.72 + smoothNoise(square * vec2(0.27, 0.7) + seed) * 0.28);
}
void main() {
  vec3 color = mistColor();
  vec2 uv = gl_FragCoord.xy / uSize;
  float unit = uSize.y / 430.0; // everything keeps its size when the window changes
  float high = smoothstep(0.55, 0.95, uv.y);

  // Stars: one square dot in some of the cells, a few of them blink.
  vec2 grid = gl_FragCoord.xy / (13.0 * unit);
  vec2 cell = floor(grid);
  float pick = hash(cell);
  vec2 spot = abs(fract(grid) - vec2(0.2 + hash(cell + 3.0) * 0.6, 0.2 + hash(cell + 7.0) * 0.6));
  float star = step(max(spot.x, spot.y), 0.05 + pick * 0.03) * step(0.8, pick);
  color += uMoon * star * high * uStars * (0.3 + 0.35 * sin(uTime * 1.3 + pick * 90.0) * step(0.93, pick) + pick * 0.25);

  // The moon: a square with darker pixels, and a glow around it.
  vec2 toMoon = (gl_FragCoord.xy - uMoonPlace.xy * uSize) / uSize.y;
  float glow = exp(-length(toMoon) * 5.5);
  color += uMoon * glow * mix(0.06, 0.4, uStars);
  vec2 face = toMoon / uMoonPlace.z;
  float inside = step(max(abs(face.x), abs(face.y)), 1.0);
  vec2 dot8 = floor((face + 1.0) * 4.0);
  float crater = uStars * (step(0.72, hash(dot8 + 11.0)) * 0.09 + step(0.88, hash(dot8 + 29.0)) * 0.1);
  color = mix(color, uMoon * (1.0 - crater), inside * mix(0.7, 0.96, uStars));

  // Two layers of clouds, the nearer one is bigger and faster.
  float band = smoothstep(0.5, 0.72, uv.y) * (1.0 - smoothstep(0.93, 1.02, uv.y) * 0.4);
  color = mix(color, uMist * 1.16, blockClouds(gl_FragCoord.xy, 7.0 * unit, 2.2 * unit, 4.0) * band * 0.2);
  color = mix(color, uMist * 1.28, blockClouds(gl_FragCoord.xy, 12.0 * unit, 4.5 * unit, 19.0) * band * 0.24);
  gl_FragColor = vec4(color, 1.0);
}`;

function makeNoise(seed: number) {
  const rng = seededRandom(seed);
  const table = Float32Array.from({ length: 4096 }, () => rng());
  const at = (x: number, z: number) => table[((x & 63) + (z & 63) * 64)];
  const ease = (t: number) => t * t * (3 - 2 * t);
  return (x: number, z: number) => {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const fx = ease(x - ix);
    const fz = ease(z - iz);
    const near = at(ix, iz) * (1 - fx) + at(ix + 1, iz) * fx;
    const far = at(ix, iz + 1) * (1 - fx) + at(ix + 1, iz + 1) * fx;
    return near * (1 - fz) + far * fz;
  };
}

export interface IslandBackdrop {
  group: THREE.Group;
  setTheme(light: boolean): void;
  setSize(width: number, height: number): void;
  setTime(time: number): void;
}

/** facing is the resting camera angle, so only the side that can be seen is built. */
export function createIslandBackdrop(facing: number): IslandBackdrop {
  const uniforms = {
    uTop: { value: new THREE.Color() },
    uMist: { value: new THREE.Color() },
    uLow: { value: new THREE.Color() },
    uRock: { value: new THREE.Color() },
    uLight: { value: new THREE.Color() },
    uSnow: { value: new THREE.Color() },
    uPine: { value: new THREE.Color() },
    uMoon: { value: new THREE.Color() },
    uStars: { value: 1 },
    uMoonPlace: { value: new THREE.Vector3(MOON.x, MOON.y, MOON.size) },
    uSize: { value: new THREE.Vector2(1, 1) },
    uTime: { value: 0 },
  };
  const group = new THREE.Group();

  // Drawn first and ignoring depth: always exactly behind everything else.
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms,
    depthTest: false,
    depthWrite: false,
    vertexShader: "void main() { gl_Position = vec4(position.xy, 1.0, 1.0); }",
    fragmentShader: `${MIST}\n${SKY}`,
  }));
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  group.add(sky);

  const noise = makeNoise(4107);
  const rng = seededRandom(812);
  const blocks: Array<{ matrix: THREE.Matrix4; kind: number; sway: number }> = [];
  /** y is the bottom of the block. sway > 0 makes it float up and down. */
  const add = (kind: number, x: number, y: number, z: number, w: number, h: number, d = w, sway = 0) => {
    blocks.push({ matrix: new THREE.Matrix4().makeScale(w, h, d).setPosition(x, y + h / 2, z), kind, sway });
  };
  const addPine = (x: number, y: number, z: number, size: number) => {
    add(PINE, x, y + 0.5 * size, z, 2.6 * size, 1.3 * size);
    add(PINE, x, y + 1.8 * size, z, 1.8 * size, 1.2 * size);
    add(PINE, x, y + 3 * size, z, 0.9 * size, 1.4 * size);
  };

  const backX = -Math.sin(facing);
  const backZ = -Math.cos(facing);
  const tops = new Map<string, number>();
  const spots: Array<{ x: number; z: number; top: number; distance: number }> = [];
  for (let x = -168; x <= 168; x += STEP) {
    for (let z = -168; z <= 168; z += STEP) {
      const distance = Math.hypot(x, z);
      if (distance < 38 || distance > 168) continue;
      if ((x * backX + z * backZ) / distance < -0.1) continue;
      // Sharp ridges from folded noise, plus smaller bumps on top.
      const ridge = 1 - Math.abs(noise(x / 42 + 9, z / 42 + 3) * 2 - 1);
      const bumps = noise(x / 13 + 31, z / 13 + 17);
      const grow = THREE.MathUtils.smoothstep(distance, 45, 125);
      const top = -25 + Math.round((ridge ** 3.2 * 0.85 + bumps * 0.24) * HEIGHT * grow / 2) * 2;
      if (top < -21) continue; // under the clouds, nobody sees it
      add(ROCK, x, top - 30, z, STEP, 30);
      tops.set(`${x},${z}`, top);
      spots.push({ x, z, top, distance });
    }
  }

  for (const { x, z, top, distance } of spots) {
    // Trees stand on the lower slopes. Far away they would only be noise.
    if (top > -18 && top < SNOW_LINE + 6 && distance < 128 && rng() < TREES) {
      addPine(x + (rng() - 0.5) * 1.6, top, z + (rng() - 0.5) * 1.6, 0.75 + rng() * 0.55);
      if (rng() < 0.4) addPine(x + (rng() - 0.5) * 3, top, z + (rng() - 0.5) * 3, 0.5 + rng() * 0.3);
    }
    // A waterfall where the ground drops a lot toward the camera.
    const below = tops.get(`${x},${z + STEP}`) ?? -25;
    if (top - below >= 8 && top < 6 && distance < 125 && rng() < 0.08) {
      add(WATER, x, Math.max(below, -25), z + STEP / 2 + 0.15, 0.9, top - Math.max(below, -25) + 0.1, 0.3);
    } else if (top > -19 && top < -6 && distance > 50 && distance < 112 && rng() < 0.1) {
      // A small hut with a light in the window.
      add(ROCK, x, top, z, 2.2, 1.8);
      add(PINE, x, top + 1.8, z, 2.8, 0.7);
      add(LAMP, x, top + 0.5, z + 1.12, 0.9, 0.9, 0.1);
    }
  }

  // Far floating islands: wide on top, narrow below.
  for (const [side, distance, height, size] of FAR_ISLANDS) {
    const angle = facing + Math.PI - side;
    const cx = Math.sin(angle) * distance;
    const cz = Math.cos(angle) * distance;
    const sway = 1 + rng() * 6;
    add(ROCK, cx, height, cz, 7 * size, 1.6 * size, 6 * size, sway);
    add(ROCK, cx + 0.5 * size, height - 1.7 * size, cz, 5 * size, 1.7 * size, 4.4 * size, sway);
    add(ROCK, cx - 0.4 * size, height - 3.6 * size, cz, 2.8 * size, 1.9 * size, 2.6 * size, sway);
    add(ROCK, cx, height - 5 * size, cz, 1.2 * size, 1.4 * size, 1.2 * size, sway);
    for (let i = 0; i < 3; i++) {
      const px = cx + (i - 1) * 2.1 * size;
      const pz = cz + (rng() - 0.5) * 3 * size;
      const s = size * (0.55 + rng() * 0.35);
      add(PINE, px, height + 1.7 * size, pz, 2.3 * s, 1.3 * s, 2.3 * s, sway);
      add(PINE, px, height + 1.7 * size + 1.3 * s, pz, 1.4 * s, 1.5 * s, 1.4 * s, sway);
    }
  }

  const box = new THREE.BoxGeometry(1, 1, 1);
  box.setAttribute("aKind", new THREE.InstancedBufferAttribute(Float32Array.from(blocks, (b) => b.kind), 1));
  box.setAttribute("aSway", new THREE.InstancedBufferAttribute(Float32Array.from(blocks, (b) => b.sway), 1));
  const mountains = new THREE.InstancedMesh(box, new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      attribute float aKind;
      attribute float aSway;
      uniform float uTime;
      varying vec3 vWorld;
      varying vec3 vNormalW;
      varying float vFar;
      varying float vKind;
      varying float vFromTop;
      void main() {
        vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
        if (aSway > 0.0) world.y += sin(uTime * 0.35 + aSway) * 0.7;
        vWorld = world.xyz;
        vNormalW = normal;
        vKind = aKind;
        vFromTop = (0.5 - position.y) * length(instanceMatrix[1].xyz);
        vec4 view = viewMatrix * world;
        vFar = -view.z;
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: /* glsl */ `
      ${MIST}
      uniform vec3 uRock;
      uniform vec3 uLight;
      uniform vec3 uSnow;
      uniform vec3 uPine;
      uniform vec3 uMoon;
      uniform float uTime;
      varying vec3 vWorld;
      varying vec3 vNormalW;
      varying float vFar;
      varying float vKind;
      varying float vFromTop;
      float dice(vec3 p) { return fract(sin(dot(p, vec3(12.99, 78.23, 37.72))) * 43758.5); }
      void main() {
        // Light from the upper left, same as the island. Each block gets its own tone,
        // and close blocks also show smaller pixels.
        vec3 inner = vWorld - vNormalW * 0.1;
        float tone = dice(floor(inner / 2.0));
        float near = 1.0 - smoothstep(55.0, 130.0, vFar);
        float pixels = dice(floor(inner * 2.0)) - 0.5;
        float top = step(0.5, vNormalW.y);
        float lit = top > 0.5 ? 0.62 : max(0.0, dot(vNormalW, vec3(-0.5, 0.0, 0.42)));
        float air = smoothstep(60.0, 215.0, vFar);
        float glow = 0.0;
        vec3 color;
        if (vKind < 0.5) {
          // Rock with darker layers in it.
          float layer = step(0.62, fract(sin(floor(vWorld.y / 2.0) * 5.37) * 91.7));
          color = mix(uRock, uLight, lit * 0.85 + (tone - 0.5) * 0.1 - layer * 0.07 * (1.0 - top) + pixels * 0.12 * near);
          // Snow on top, hanging over the edge by an uneven amount.
          float hang = 0.5 + floor(dice(floor(vec3(inner.x, 1.0, inner.z) * 1.0)) * 4.0) * 0.5;
          float snow = smoothstep(${SNOW_LINE.toFixed(1)} - 2.0, ${SNOW_LINE.toFixed(1)} + 4.0, vWorld.y) * max(top, step(vFromTop, hang));
          color = mix(color, uSnow * (0.6 + lit * 0.62 + pixels * 0.06), snow * 0.8);
        } else if (vKind < 1.5) {
          // Pine, with a little snow on every tier.
          color = mix(uPine, uLight, lit * 0.3 + (tone - 0.5) * 0.08 + pixels * 0.1 * near);
          color = mix(color, uSnow, top * 0.4);
        } else if (vKind < 2.5) {
          float run = dice(vec3(floor(vWorld.x * 3.0), floor(vWorld.y * 1.2 + uTime * 5.0), 2.0));
          color = mix(uLight, uSnow, 0.15 + run * 0.55);
        } else {
          color = uMoon;
          glow = 0.75;
        }
        // Clouds fill the valleys and drift slowly.
        float drift = sin(vWorld.x * 0.05 + uTime * 0.12) * 2.4 + sin(vWorld.z * 0.07 - uTime * 0.09) * 2.0;
        float clouds = 1.0 - smoothstep(-22.0, -3.0, vWorld.y + drift);
        float fog = max(clouds, 0.12 + air * 0.78) * (1.0 - glow);
        gl_FragColor = vec4(mix(color, mistColor(), fog), 1.0);
      }`,
  }), blocks.length);
  blocks.forEach((block, i) => mountains.setMatrixAt(i, block.matrix));
  mountains.frustumCulled = false;
  group.add(mountains);

  return {
    group,
    setTheme(light) {
      const theme = THEMES[light ? "light" : "dark"];
      // These shaders write screen colours directly, so skip three's colour conversion.
      const set = (color: THREE.Color, hex: string) => color.setStyle(hex, THREE.LinearSRGBColorSpace);
      set(uniforms.uTop.value, theme.top);
      set(uniforms.uMist.value, theme.mist);
      set(uniforms.uLow.value, theme.low);
      set(uniforms.uRock.value, theme.rock);
      set(uniforms.uLight.value, theme.light);
      set(uniforms.uSnow.value, theme.snow);
      set(uniforms.uPine.value, theme.pine);
      set(uniforms.uMoon.value, theme.moon);
      uniforms.uStars.value = theme.stars;
    },
    setSize(width, height) { uniforms.uSize.value.set(width, height); },
    setTime(time) { uniforms.uTime.value = time; },
  };
}
