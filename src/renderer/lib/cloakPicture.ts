// The same as components/cloakPicture on the website, but without blob: addresses, which this window refuses.
// Turns any picture into a cloak picture. The result has Minecraft's cape layout (64 x 32 units),
// so the website and the game can use the same file. Everything happens in the browser.

export type Kind = "picture" | "template";
export interface Made { base64: string; url: string; kind: Kind; note: string }

const text = (blob: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = no; r.readAsDataURL(blob); });
const load = async (file: Blob) => {
  try { const img = new Image(); img.src = await text(file); await img.decode(); return img; } catch { throw new Error("This file is not a picture. Use PNG, JPG or WebP"); }
};
export const guess = (w: number, h: number): Kind => (Math.abs(w / h - 2) < 0.02 ? "template" : "picture");

export async function makeCloak(file: File, force?: Kind): Promise<Made> {
  if (file.size > 25_000_000) throw new Error("This picture is too big. 25 MB is the most");
  const img = await load(file), w = img.naturalWidth, h = img.naturalHeight, kind = force ?? guess(w, h);
  if (w < 10 || h < 10) throw new Error("This picture is too small");
  // s is how many pixels one Minecraft pixel gets. Small pixel art keeps its own size, so it stays sharp.
  const s = kind === "template" ? Math.max(1, Math.min(32, Math.round(w / 64))) : 32;
  const c = document.createElement("canvas"); c.width = 64 * s; c.height = 32 * s;
  const g = c.getContext("2d")!; g.imageSmoothingEnabled = !(kind === "template" && w <= 256) && w > 128; g.imageSmoothingQuality = "high";
  let note = "";
  g.fillStyle = "#0e0f12"; g.fillRect(0, 0, 22 * s, 17 * s); // holes in the picture become dark cloth
  if (kind === "template") g.drawImage(img, 0, 0, 64 * s, 32 * s);
  else {
    // The outside is 10 wide and 16 high. The picture fills it, and what is too much is cut off evenly.
    const k = Math.max((10 * s) / w, (16 * s) / h), pw = (10 * s) / k, ph = (16 * s) / k;
    if (Math.abs(w / h - 0.625) > 0.02) note = w / h > 0.625 ? "The sides were cut off, because a cloak is 10 wide and 16 high." : "The top and bottom were cut off, because a cloak is 10 wide and 16 high.";
    g.drawImage(img, (w - pw) / 2, (h - ph) / 2, pw, ph, s, s, 10 * s, 16 * s);
    // The inside is a dark lining in the average color of the picture.
    const one = document.createElement("canvas"); one.width = one.height = 1; const o = one.getContext("2d", { willReadFrequently: true })!; o.imageSmoothingQuality = "high"; o.drawImage(c, s, s, 10 * s, 16 * s, 0, 0, 1, 1);
    const [r, gr, b] = o.getImageData(0, 0, 1, 1).data, dark = (f: number) => `rgb(${r * f + 8},${gr * f + 9},${b * f + 12})`;
    const lining = g.createLinearGradient(0, s, 0, 17 * s); lining.addColorStop(0, dark(0.5)); lining.addColorStop(1, dark(0.24)); g.fillStyle = lining; g.fillRect(12 * s, s, 10 * s, 16 * s);
    // The thin edges repeat the border of the picture.
    g.drawImage(c, s, s, 1, 16 * s, 0, s, s, 16 * s); g.drawImage(c, 11 * s - 1, s, 1, 16 * s, 11 * s, s, s, 16 * s); g.drawImage(c, s, s, 10 * s, 1, s, 0, 10 * s, s); g.drawImage(c, s, 17 * s - 1, 10 * s, 1, 11 * s, 0, 10 * s, s);
  }
  // One more row under the hem, so nothing empty shines through at the edge.
  g.drawImage(c, 0, 17 * s - 1, 22 * s, 1, 0, 17 * s, 22 * s, s);
  const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/png")); if (!blob) throw new Error("The picture could not be made");
  if (blob.size > 2_000_000) throw new Error("This picture has too much detail. Try a smaller one, for example 640 x 1024");
  const url = await text(blob);
  return { base64: url.slice(url.indexOf(",") + 1), url, kind, note };
}
