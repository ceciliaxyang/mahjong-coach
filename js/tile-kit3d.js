/* What the game's solid tiles share with the start screen's pretend table (js/start-table3d.js): the sheet of every
   tile's picture, and the soft room the tiles reflect. Moved here from js/tiles3d.js, unchanged. */
import { faceSvg } from "./tiles.js";

export const COLS = 7, ROWS = 6;
const FS = 4;
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const image = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });

/* every kind of tile on one sheet, art on pure white (it's multiplied onto the tile, so only the ink shows) */
export async function faceSheet() {
  await Promise.race([document.fonts.load("700 42px 'LXGW WenKai TC'", "一二三四五六七八九萬東南西北中發梅蘭菊竹春夏秋冬东发兰"), wait(2500)]).catch(() => {});
  const c = document.createElement("canvas"); c.width = COLS * 60 * FS; c.height = ROWS * 80 * FS;
  const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
  await Promise.all(Array.from({ length: 42 }, async (_, k) => {
    const el = new DOMParser().parseFromString(faceSvg(k).replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" '), "image/svg+xml").documentElement;
    const ox = (k % COLS) * 60 * FS, oy = Math.floor(k / COLS) * 80 * FS;
    // the characters are drawn by the canvas, which can use the page's fonts (an svg drawn as a picture can't)
    const texts = $$("text", el).map((t) => {
      const a = (n, d) => t.getAttribute(n) || d;
      t.remove();
      return { x: +a("x", 0), y: +a("y", 0), size: +a("font-size", 12), weight: a("font-weight", 400), fam: a("font-family", "serif").replace(/-apple-system,?/g, ""), fill: a("fill", "#111"), anchor: a("text-anchor", "start"), halo: +a("stroke-width", 0), s: t.textContent };
    });
    el.setAttribute("width", 60 * FS); el.setAttribute("height", 80 * FS);
    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(el)], { type: "image/svg+xml" }));
    const img = await image(url); URL.revokeObjectURL(url);
    g.drawImage(img, ox, oy);
    for (const t of texts) {
      g.font = `${t.weight} ${t.size * FS}px ${t.fam}`; g.textAlign = t.anchor === "middle" ? "center" : t.anchor === "end" ? "right" : "left";
      if (t.halo) { g.lineWidth = t.halo * FS; g.strokeStyle = "#fff"; g.lineJoin = "round"; g.strokeText(t.s, ox + t.x * FS, oy + t.y * FS); }
      g.fillStyle = t.fill; g.fillText(t.s, ox + t.x * FS, oy + t.y * FS);
    }
  }));
  return c;
}

/* a soft room to reflect, worked out beforehand (js/lib/README.md) */
export function roomLight(THREE, room) {
  const c = Object.assign(document.createElement("canvas"), { width: room.width, height: room.height }), g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(room, 0, 0);
  const from = g.getImageData(0, 0, c.width, c.height).data, half = Uint16Array.from({ length: 256 }, (_, v) => THREE.DataUtils.toHalfFloat((2 ** (v / 255 * 9.8162) - 1) / 16)), to = new Uint16Array(from.length), one = THREE.DataUtils.toHalfFloat(1);
  for (let i = 0; i < from.length; i++) to[i] = i % 4 === 3 ? one : half[from[i]];
  const t = new THREE.DataTexture(to, c.width, c.height, THREE.RGBAFormat, THREE.HalfFloatType, THREE.CubeUVReflectionMapping);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
