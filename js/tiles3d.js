/* The game's tiles as solid 3D tiles, in Mahjong Setup's material and light (?3d, on trial).
   The page still lays out, moves and animates every tile, and takes every tap: this only paints. Each frame, every tile
   on the table, in a hand or in the air is drawn as a solid tile exactly over the page's own (which is made see-through),
   seen from a little in front so its near side shows, with a real shadow. Your own tiles are drawn last, on top of the
   other players' (memory: your tiles always above opponents'). The start screen, the coach's panels and cards keep the
   page's drawn tiles. If 3D can't start, or the phone takes it away, the page's own tiles simply come back. */
import { faceSvg } from "./tiles.js";
import { PICK, tileMaterial, artMaterial, shadowOf } from "./tile-look3d.js";

const K = 100;                    // px to one of the scene's units
const TW = 0.3, TL = 0.45, TT = 0.235;   // a tile's size, as in Mahjong Setup
const TILT = 32 * Math.PI / 180;  // how far from straight down we look: enough to see each tile's near side
const DEPTH = 0.35;               // how thick a tile looks, as a share of its width (the page's --depth)
const COLS = 7, ROWS = 6, FS = 4, MAX = 220;
// the tiles drawn here: on the table, in hands and in the air; not in the coach's panels, cards, buttons or words
const TILES = ":is(.table, #sheet, .deal-layer) .tile";
const SKIP = ".modal-card, .pane, .coach, .nux, .btn, .say, .landing-intro";
const MINE = "#sheet, .me, #hand, #meExposed, .deal-layer.flying";
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const image = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });

/* every kind of tile on one sheet, art on pure white (it's multiplied onto the tile, so only the ink shows) */
async function faceSheet() {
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

async function start() {
  const [THREE, { RoundedBoxGeometry }, sheet, room] = await Promise.all([
    import("three"), import("three/addons/geometries/RoundedBoxGeometry.js"), faceSheet(), image("js/lib/room.png")]);
  const root = document.documentElement;

  /* ── the picture: one see-through canvas over the table, under the panels and buttons ── */
  const canvas = document.createElement("canvas");
  canvas.className = "t3d"; canvas.setAttribute("aria-hidden", "true");
  const badges = document.createElement("div"); badges.className = "t3d-badges"; badges.setAttribute("aria-hidden", "true");
  document.body.append(canvas, badges);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setClearColor(0, 0); renderer.toneMapping = THREE.NeutralToneMapping; renderer.autoClear = false;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.VSMShadowMap;
  let gone = false;
  canvas.addEventListener("webglcontextlost", () => { gone = true; root.classList.remove("t3"); canvas.remove(); badges.remove(); });

  const scene = new THREE.Scene();
  {   // a soft room to reflect, worked out beforehand (js/lib/README.md)
    const c = Object.assign(document.createElement("canvas"), { width: room.width, height: room.height }), g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(room, 0, 0);
    const from = g.getImageData(0, 0, c.width, c.height).data, half = Uint16Array.from({ length: 256 }, (_, v) => THREE.DataUtils.toHalfFloat((2 ** (v / 255 * 9.8162) - 1) / 16)), to = new Uint16Array(from.length), one = THREE.DataUtils.toHalfFloat(1);
    for (let i = 0; i < from.length; i++) to[i] = i % 4 === 3 ? one : half[from[i]];
    const t = new THREE.DataTexture(to, c.width, c.height, THREE.RGBAFormat, THREE.HalfFloatType, THREE.CubeUVReflectionMapping);
    t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; scene.environment = t;
  }
  scene.environmentIntensity = 0.38;
  scene.add(new THREE.HemisphereLight("#ffffff", "#b5b0a4", 1.35));
  const sun = new THREE.DirectionalLight("#ffffff", 2.1);   // from the top left, as in Setup
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 2.6; sun.shadow.blurSamples = 8; sun.shadow.bias = -0.0004;
  scene.add(sun, sun.target);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.ShadowMaterial({ ...shadowOf(THREE, PICK), depthWrite: false }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

  // looking down, tipped back by TILT; one px on the screen is 1/K across, and 1/K/cos(TILT) deep, on the table
  const camera = new THREE.OrthographicCamera(), LOOK = new THREE.Vector3(0, -Math.cos(TILT), -Math.sin(TILT));
  camera.rotation.set(-(Math.PI / 2 - TILT), 0, 0);
  let W = 0, H = 0, size = "";
  const V = new THREE.Vector3();
  // the point at height y on the table that shows at (px, py) on the screen
  const at = (px, py, y, out) => { out.set(px / W * 2 - 1, 1 - py / H * 2, -1).unproject(camera); return out.addScaledVector(LOOK, (out.y - y) / Math.cos(TILT)); };
  function layout() {
    W = document.documentElement.clientWidth; H = innerHeight;
    const dpr = Math.min(devicePixelRatio, 3, Math.max(1, Math.sqrt(8e6 / (W * H))));
    if (size === (size = [W, H, dpr].join())) return false;
    renderer.setPixelRatio(dpr); renderer.setSize(W, H, false);
    Object.assign(canvas.style, { width: `${W}px`, height: `${H}px` });
    const w = W / K / 2, h = H / K / 2;
    Object.assign(camera, { left: -w, right: w, top: h, bottom: -h, near: 0.1, far: 200 });
    camera.position.set(w, 0, h / Math.cos(TILT)).addScaledVector(LOOK, -60);
    camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
    const a = at(0, 0, 0, new THREE.Vector3()), b = at(W, H, 0, new THREE.Vector3()), c = a.clone().add(b).multiplyScalar(.5), r = a.distanceTo(b) / 2 + 1;
    sun.target.position.copy(c); sun.position.set(c.x - 3.2, 9, c.z + .6);
    Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: .5, far: 30 }); sun.shadow.camera.updateProjectionMatrix();
    return true;
  }

  /* ── the tiles: two sets, the table's and yours (drawn second, over the first) ── */
  const UP = new THREE.Vector3(0, 1, 0), FLIP = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI);
  const stuff = tileMaterial(THREE, { TW, TT, TL, sun: new THREE.Vector3(0, 1, 0) }); stuff.set(PICK);
  const tex = new THREE.CanvasTexture(sheet); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const art = artMaterial(THREE, { tex, COLS, ROWS, U: stuff.U });
  function set() {
    const body = new RoundedBoxGeometry(TW, TT, TL, 3, 0.022); body.setAttribute("tone", new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1));
    const bodies = new THREE.InstancedMesh(body, stuff.mat, MAX); bodies.castShadow = true; bodies.frustumCulled = false;
    const face = new THREE.PlaneGeometry(TW * 0.86, TW * 0.86 * 4 / 3); face.rotateX(-Math.PI / 2); face.translate(0, TT / 2 + 0.0015, 0);
    const cells = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 2), 2); face.setAttribute("cell", cells);
    const faces = new THREE.InstancedMesh(face, art, MAX); faces.instanceMatrix = bodies.instanceMatrix; faces.frustumCulled = false; faces.renderOrder = 2;
    scene.add(bodies, faces);
    return { bodies, faces, cells, show(v) { bodies.visible = faces.visible = v; } };
  }
  const sets = [set(), set()];
  tex.needsUpdate = true;
  await renderer.compileAsync(scene, camera);

  /* ── each frame: where the page has put every tile ── */
  const M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), clips = new Map();
  function clipOf(el) {   // the box a tile's cut off at (a scrolling column), if any
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      if (clips.has(p)) return clips.get(p);
      const o = getComputedStyle(p).overflow;
      if (o !== "visible") { const r = p.getBoundingClientRect(); clips.set(p, r); return r; }
    }
    return null;
  }
  const seen = (el) => !el.checkVisibility || el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  let last = "", badgeKey = "";
  function frame() {
    if (gone) return;
    requestAnimationFrame(frame);
    const on = !document.body.classList.contains("landing");
    root.classList.toggle("t3", on);
    canvas.style.visibility = badges.style.visibility = on ? "" : "hidden";
    if (!on) return;
    const moved = layout();
    clips.clear();
    const n = [0, 0], key = [];
    for (const el of $$(TILES)) {
      if (el.closest(SKIP) || !seen(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.bottom < 0 || r.top > H) continue;
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2, c = clipOf(el);
      if (c && (cx < c.left || cx > c.right || cy < c.top || cy > c.bottom)) continue;
      const mine = !!el.closest(MINE), s = sets[+mine], i = n[+mine]++;
      if (i >= MAX) continue;
      const sideways = !!el.closest(".seat-left, .seat-right"), down = el.classList.contains("back") || el.classList.contains("face-down");
      const narrow = sideways ? r.height : r.width, thick = narrow * DEPTH / K / (TT * Math.sin(TILT));
      if (sideways) { Q.setFromAxisAngle(UP, el.closest(".seat-left") ? -Math.PI / 2 : Math.PI / 2); S.set(r.height / K / (TW * Math.cos(TILT)), thick, r.width / K / TL); }
      else { Q.identity(); S.set(r.width / K / TW, thick, r.height / K / (TL * Math.cos(TILT))); }
      if (down) Q.multiply(FLIP);
      at(cx, cy, TT * thick, P); P.y -= TT * thick / 2;
      s.bodies.setMatrixAt(i, M.compose(P, Q, S));
      const k = +el.dataset.k || 0;
      s.cells.setXY(i, k % COLS, ROWS - 1 - Math.floor(k / COLS));
      key.push(`${+mine}${k}${down ? "d" : ""}${sideways ? "s" : ""}:${r.left.toFixed(1)},${r.top.toFixed(1)},${r.width.toFixed(1)},${r.height.toFixed(1)}`);
    }
    placeBadges();
    const now = key.join("|");
    if (now === last && !moved) return;
    last = now;
    sets.forEach((s, j) => { s.bodies.count = s.faces.count = Math.min(n[j], MAX); s.bodies.instanceMatrix.needsUpdate = true; s.cells.needsUpdate = true; });
    renderer.clear();
    sets[0].show(true); sets[1].show(false); renderer.render(scene, camera);
    renderer.clearDepth();
    sets[0].show(false); sets[1].show(true); renderer.render(scene, camera);
  }
  // the discards' count badges sat on the page's tiles: copies of them ride on top of the solid ones
  function placeBadges() {
    const els = $$(".dcount").filter((b) => b.closest(".table, #sheet") && seen(b.parentElement) && b.textContent.trim()), key = els.map((b) => { const r = b.getBoundingClientRect(); return `${b.textContent}@${r.left.toFixed(1)},${r.top.toFixed(1)}`; }).join("|");
    if (key === badgeKey) return;
    badgeKey = key;
    badges.replaceChildren(...els.map((b) => {
      const r = b.getBoundingClientRect(), c = b.cloneNode(true);
      Object.assign(c.style, { position: "fixed", left: `${r.left}px`, top: `${r.top}px`, right: "auto", bottom: "auto", margin: "0", width: `${r.width}px` });
      return c;
    }));
  }
  frame();
}

const style = document.createElement("style");
style.textContent = `
  .t3d { position: fixed; left: 0; top: 0; z-index: 18; pointer-events: none; }
  .t3d-badges { position: fixed; inset: 0; z-index: 18; pointer-events: none; }
  /* the page's own tiles stay where they are (they take the taps) but aren't seen: the solid ones are drawn over them */
  html.t3 ${TILES}:not(:is(${SKIP}) .tile) { background: none !important; box-shadow: none !important; }
  html.t3 ${TILES}:not(:is(${SKIP}) .tile) svg { visibility: hidden !important; }
  html.t3 :is(.table, #sheet) .dcount { visibility: hidden; }
`;
document.head.append(style);
start().catch((e) => { console.error("3D tiles couldn't start; the page's own tiles carry on", e); document.documentElement.classList.remove("t3"); });
