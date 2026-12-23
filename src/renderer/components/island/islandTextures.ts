import * as THREE from "three";
import { TILES, seededRandom, type Tile } from "./islandWorld";

// All textures are drawn in code, so the hero needs no image files and works offline.

type Color = [number, number, number];
const PX = 16;

const BASE: Record<Tile, Color> = {
  grassTop: [104, 140, 84], grassSide: [112, 88, 68], dirt: [112, 88, 68],
  stone: [128, 132, 138], cobble: [118, 122, 128], deep: [82, 86, 94],
  logSide: [92, 72, 54], logTop: [146, 118, 84], leaves: [84, 124, 74],
  brick: [138, 142, 148], plank: [124, 92, 62], path: [150, 152, 154],
  blossom: [214, 160, 184], snowTop: [226, 232, 240], snowSide: [112, 88, 68], sand: [206, 190, 150],
};

function drawTile(tile: Tile, out: Uint8Array, offset: number) {
  const rng = seededRandom(977 + TILES.indexOf(tile) * 131);
  const base = BASE[tile];
  // Blotches on a 4px grid keep the noise from looking like TV static.
  const blotch = Array.from({ length: 16 }, () => rng());
  const fringe = Array.from({ length: PX }, () => 3 + Math.floor(rng() * 3));
  for (let y = 0; y < PX; y += 1) {
    for (let x = 0; x < PX; x += 1) {
      let color = base;
      let shade = 0.84 + rng() * 0.2 + blotch[(x >> 2) + (y >> 2) * 4] * 0.14;
      let alpha = 255;
      const fromTop = PX - 1 - y;
      if (tile === "grassSide" && fromTop < fringe[x]) color = BASE.grassTop;
      if (tile === "snowSide" && fromTop < fringe[x] + 1) color = BASE.snowTop;
      if (tile === "cobble") {
        const row = y >> 2;
        const seam = y % 4 === 0 || (x + (row % 2) * 3) % 6 === 0;
        shade *= seam ? 0.66 : 1.04;
      }
      if (tile === "brick") {
        const row = y >> 3;
        const seam = y % 8 === 0 || (x + row * 8) % 16 === 0;
        const lit = y % 8 === 7;
        shade *= seam ? 0.58 : lit ? 1.16 : 1;
      }
      if (tile === "deep") shade *= y % 5 === 0 ? 0.84 : 1;
      if (tile === "logSide") shade *= [0.78, 1, 1.12, 0.9][(x + (rng() < 0.12 ? 1 : 0)) % 4];
      if (tile === "logTop") {
        const ring = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)) | 0;
        shade *= ring === 7 ? 0.6 : ring % 2 ? 0.86 : 1.06;
      }
      if (tile === "plank") shade *= y % 4 === 0 ? 0.68 : 1;
      if (tile === "path") shade *= x % 15 === 0 || y % 15 === 0 ? 0.74 : 1;
      if (tile === "leaves" || tile === "blossom") {
        const r = rng();
        if (r < 0.17) alpha = 0;
        shade = 0.62 + r * 0.62;
      }
      const i = offset + (y * PX + x) * 4;
      out[i] = Math.min(255, color[0] * shade);
      out[i + 1] = Math.min(255, color[1] * shade);
      out[i + 2] = Math.min(255, color[2] * shade);
      out[i + 3] = alpha;
    }
  }
}

/** One layer per tile. A texture array avoids the bleeding you get from an atlas. */
export function makeTileTexture(): THREE.DataArrayTexture {
  const layer = PX * PX * 4;
  const data = new Uint8Array(layer * TILES.length);
  TILES.forEach((tile, i) => drawTile(tile, data, i * layer));
  const texture = new THREE.DataArrayTexture(data, PX, PX, TILES.length);
  texture.format = THREE.RGBAFormat;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

function canvasTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
  pixelated = false
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (ctx) draw(ctx);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  if (pixelated) texture.magFilter = THREE.NearestFilter;
  return texture;
}

export function makeTuftTexture(): THREE.CanvasTexture {
  return canvasTexture(16, 16, (ctx) => {
    const rng = seededRandom(41);
    for (let x = 1; x < 15; x += 1) {
      const height = 4 + Math.floor(rng() * 11);
      for (let y = 0; y < height; y += 1) {
        if (y > 3 && rng() < 0.12) continue;
        const s = 0.55 + (y / 15) * 0.55 + rng() * 0.1;
        ctx.fillStyle = `rgb(${116 * s},${156 * s},${92 * s})`;
        ctx.fillRect(x, 15 - y, 1, 1);
      }
    }
  }, true);
}

export function makeVineTexture(): THREE.CanvasTexture {
  return canvasTexture(16, 48, (ctx) => {
    const rng = seededRandom(73);
    for (let y = 0; y < 48; y += 1) {
      for (let x = 0; x < 16; x += 1) {
        const strand = Math.abs(((x + Math.round(Math.sin(y * 0.4 + x))) % 6) - 2) < 1.5;
        if (!strand || rng() < 0.2 + (y / 48) * 0.45) continue;
        const s = 0.6 + rng() * 0.5;
        ctx.fillStyle = `rgb(${88 * s},${128 * s},${76 * s})`;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }, true);
}

export function makeWaterTexture(): THREE.CanvasTexture {
  const texture = canvasTexture(32, 64, (ctx) => {
    const rng = seededRandom(11);
    ctx.fillStyle = "rgb(150,176,196)";
    ctx.fillRect(0, 0, 32, 64);
    for (let i = 0; i < 90; i += 1) {
      const light = rng() < 0.55;
      ctx.fillStyle = light ? `rgba(255,255,255,${0.15 + rng() * 0.5})` : `rgba(74,104,130,${0.15 + rng() * 0.3})`;
      const y = Math.floor(rng() * 64);
      const h = 4 + Math.floor(rng() * 18);
      const x = Math.floor(rng() * 32);
      ctx.fillRect(x, y, 1 + Math.floor(rng() * 2), h);
      ctx.fillRect(x, y - 64, 1, h); // wrap, so the scroll has no seam
    }
  }, true);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

export function makeGlowTexture(): THREE.CanvasTexture {
  return canvasTexture(128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "rgba(255,255,255,0.85)");
    g.addColorStop(0.2, "rgba(255,255,255,0.4)");
    g.addColorStop(0.5, "rgba(255,255,255,0.1)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  });
}

export function makeMistTexture(): THREE.CanvasTexture {
  return canvasTexture(256, 128, (ctx) => {
    const rng = seededRandom(8931);
    for (let i = 0; i < 26; i += 1) {
      const radius = 18 + rng() * 34;
      const x = 52 + rng() * 152;
      const y = 50 + rng() * 34;
      const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
      g.addColorStop(0, "rgba(255,255,255,0.16)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }
  });
}

/** The Noxara mark on a soft glow, for the arch. */
export function makeGateTexture(): THREE.CanvasTexture {
  const shapes = [
    [138, 115, 325, 285, 325, 150, 304, 130, 304, 85, 366, 145, 366, 320, 345, 342, 182, 195, 182, 300, 204, 322, 204, 368, 138, 300],
    [168, 85, 282, 182, 282, 218, 150, 103],
    [216, 248, 332, 352, 316, 368, 216, 278],
  ];
  return canvasTexture(128, 256, (ctx) => {
    const g = ctx.createRadialGradient(64, 128, 6, 64, 128, 130);
    g.addColorStop(0, "rgb(120,138,152)");
    g.addColorStop(0.6, "rgb(52,62,72)");
    g.addColorStop(1, "rgb(20,24,30)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 256);
    ctx.translate(64, 128);
    ctx.scale(0.3, 0.3);
    ctx.translate(-252, -227);
    ctx.fillStyle = "#fff";
    ctx.shadowColor = "#fff";
    ctx.shadowBlur = 22;
    for (const points of shapes) {
      ctx.beginPath();
      for (let i = 0; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
      ctx.fill();
    }
  });
}
