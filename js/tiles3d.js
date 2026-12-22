/* The game's tiles as solid 3D tiles, in Mahjong Setup's material and light (?3d, on trial).
   The page still lays out, moves and animates every tile, and takes every tap: this only paints. Each frame, every tile
   on the table, in a hand or in the air is drawn as a solid tile exactly over the page's own (which is made see-through),
   seen from a little in front so its near side shows, with a real shadow. Your own tiles are drawn last, on top of the
   other players' (memory: your tiles always above opponents'). The start screen, the coach's panels and cards keep the
   page's drawn tiles. If 3D can't start, or the phone takes it away, the page's own tiles simply come back. */
import { faceSvg } from "./tiles.js";
import { PICK, LOOKS, tileMaterial, artMaterial, shadowOf } from "./tile-look3d.js";

const K = 100;                    // px to one of the scene's units
const TW = 0.3, TL = 0.45, TT = 0.235;   // a tile's size, as in Mahjong Setup
let TILT = 30 * Math.PI / 180;  // how far from straight down we look: almost a bird's-eye view, the same everywhere, with a sliver of each tile's near side
const SIDE = 32 * Math.PI / 180;  // (how thick a tile is: as thick as shows DEPTH of its width seen from 32°, so a little of it shows from here)
const COACH_FACE = 10 * Math.PI / 180;
const COACH_TURN = 3 * Math.PI / 180;   // and turned this far about her long side (a little of her right side shows)   // on the start screen, out of the pile, she is turned this far towards face-on (of the view's 30°)
const COACH_TIP = 0;   // (no longer tipped: at the table's 30° she already shows as much of her side as the rest; was 16° more)  // the Coach tile is tipped towards you by this much more than the table's tiles, so she reads as seen from a slightly different angle
let DEPTH = 0.9 * Math.sin(SIDE);               // how thick a tile looks, as a share of its width (the page's --depth)
const COLS = 7, ROWS = 6, FS = 4, MAX = 220;
// the tiles drawn here: on the table, in hands and in the air; not in the coach's panels, cards, buttons or words
const TILES = ":is(.table, #sheet, .deal-layer) .tile";
const SKIP = ".modal-card, .pane, .coach, .nux, .btn, .say, .landing-intro";
// the walkthrough's tiles (js/learn.js: a page of its own over the table): solid too, following the page exactly as it
// moves them. While it's open the game's tiles under it aren't drawn (they're kept track of, so nothing flies in after)
const NUX = ".nux:not(.in-pane) .tile";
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
  // the view: the game's (VIEW, 30°), or straight down from above while the tiles are mixed for a new hand
  // (body.mixing: js/deal-anim.js), easing from one to the other
  let VIEW = TILT;
  function aim(t) { TILT = t; LOOK.set(0, -Math.cos(TILT), -Math.sin(TILT)); camera.rotation.set(-(Math.PI / 2 - TILT), 0, 0); size = ""; }
  function birdsEye(ms) {
    const b = document.body.classList, want = b.contains("mixing") && b.contains("dealing") ? 0 : VIEW;   // (a deal cut short ends "dealing")
    if (TILT === want) return;
    const t = want + (TILT - want) * Math.exp(-ms / 160);
    aim(Math.abs(t - want) < 1e-3 ? want : t);
  }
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
  function set(mat = art, fw = TW * 0.86, fl = fw * 4 / 3) {
    const body = new RoundedBoxGeometry(TW, TT, TL, 3, 0.022); body.setAttribute("tone", new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1));
    // (each tile's own pattern in the material, its clouds and grain: kept by the tile, not by its place in the list,
    // which changes with every move)
    const seeds = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1); body.setAttribute("seed", seeds);
    const bodies = new THREE.InstancedMesh(body, stuff.mat, MAX); bodies.castShadow = true; bodies.frustumCulled = false;
    const face = new THREE.PlaneGeometry(fw, fl); face.rotateX(-Math.PI / 2); face.translate(0, TT / 2 + 0.0015, 0);
    const cells = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 2), 2); face.setAttribute("cell", cells);
    const faces = new THREE.InstancedMesh(face, mat, MAX); faces.instanceMatrix = bodies.instanceMatrix; faces.frustumCulled = false; faces.renderOrder = 2;
    scene.add(bodies, faces);
    return { bodies, faces, cells, seeds, show(v) { bodies.visible = faces.visible = v; } };
  }
  // each layer twice: tiles on the table (they cast the sun's shadow) and tiles in the air (they don't: a soft
  // shadow of their own lies under them instead, fainter, wider and blurrier the higher they are)
  const sets = [[set(), set()], [set(), set()]];
  sets.forEach((l) => { l[1].bodies.castShadow = false; });
  const blobs = (() => {
    const c = Object.assign(document.createElement("canvas"), { width: 128, height: 128 }), g = c.getContext("2d");
    // (a tile's footprint, blurred: drawn off the canvas, so only its blur lands on it)
    g.shadowColor = "#fff"; g.shadowBlur = 16; g.shadowOffsetX = 1000; g.fillStyle = "#fff";
    g.beginPath(); g.roundRect(32 - 1000, 32, 64, 64, 8); g.fill();
    const t = new THREE.CanvasTexture(c);
    const geo = new THREE.PlaneGeometry(1, 1); geo.rotateX(-Math.PI / 2);
    const shade = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 2), 1); geo.setAttribute("shade", shade);
    const sh = shadowOf(THREE, PICK);
    const mat = new THREE.MeshBasicMaterial({ map: t, color: sh.color, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    mat.onBeforeCompile = (sh2) => {
      sh2.vertexShader = sh2.vertexShader.replace("void main() {", "attribute float shade;\nvarying float vShade;\nvoid main() {\nvShade = shade;");
      sh2.fragmentShader = sh2.fragmentShader.replace("void main() {", "varying float vShade;\nvoid main() {").replace("#include <map_fragment>", "#include <map_fragment>\ndiffuseColor.a *= vShade;");
    };
    const mesh = new THREE.InstancedMesh(geo, mat, MAX * 2); mesh.frustumCulled = false; mesh.renderOrder = 1; scene.add(mesh);
    return { mesh, shade, strength: sh.opacity };
  })();
  // the Coach tile: her drawing is painted into the tile as the other tiles' art is (carved in, lit with the tile),
  // from the page's own pictures of her, piece by piece as the page has them posed (so she still moves); a little
  // smaller than the tile's top and fading out towards its edges, like ink on it and not a sticker. Drawn with yours.
  const cc = Object.assign(document.createElement("canvas"), { width: 256, height: 384 }), cg = cc.getContext("2d");
  cg.fillStyle = "#fff"; cg.fillRect(0, 0, cc.width, cc.height);
  const coachTex = new THREE.CanvasTexture(cc); coachTex.colorSpace = THREE.SRGBColorSpace; coachTex.anisotropy = 4;
  const coachArt = artMaterial(THREE, { tex: coachTex, COLS: 1, ROWS: 1, U: stuff.U });
  coachArt.customProgramCacheKey = () => "coach-art";   // (its own program: the sheet's is built for 7 x 6 pictures)
  const coachSet = set(coachArt, TW, TL);
  let coachKey = "";
  function paintCoach(face) {
    const parts = []; let key = `${face.offsetWidth}`;
    for (const im of face.querySelectorAll("img")) {
      if (!im.complete || !im.naturalWidth) return;
      const chain = []; let a = 1;
      for (let e = im; e !== face; e = e.parentElement) { const cs = getComputedStyle(e); a *= +cs.opacity; chain.unshift([e, cs.transform, cs.transformOrigin]); }
      key += `|${im.src.slice(-24)},${a.toFixed(2)},${chain.map((c) => c[1]).join(";")}`;
      parts.push({ im, a, chain });
    }
    if (!parts.length || key === coachKey) return;
    coachKey = key;
    const IN = 0.88, k = cc.width / face.offsetWidth * IN, w = cc.width, h = cc.height;
    cg.setTransform(1, 0, 0, 1, 0, 0); cg.globalAlpha = 1; cg.fillStyle = "#fff"; cg.fillRect(0, 0, w, h);
    for (const p of parts) {
      if (p.a < .01) continue;
      cg.setTransform(k, 0, 0, k, w * (1 - IN) / 2, h * (1 - IN) / 2); cg.globalAlpha = p.a;
      for (const [e, t, o] of p.chain) {
        const [ox, oy] = o.split(" ").map(parseFloat);
        cg.translate(e.offsetLeft + ox, e.offsetTop + oy);
        if (t !== "none") { const m = new DOMMatrix(t); cg.transform(m.a, m.b, m.c, m.d, m.e, m.f); }
        cg.translate(-ox, -oy);
      }
      cg.drawImage(p.im, 0, 0, p.im.offsetWidth, p.im.offsetHeight);
    }
    // (fading to bare tile before each edge)
    cg.setTransform(1, 0, 0, 1, 0, 0); cg.globalAlpha = 1;
    const fade = (x0, y0, x1, y1) => { const g = cg.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, "#fff"); g.addColorStop(.3, "#fff"); g.addColorStop(1, "rgba(255,255,255,0)"); cg.fillStyle = g; cg.fillRect(0, 0, w, h); };
    const m = w * .15; fade(0, 0, m, 0); fade(w, 0, w - m, 0); fade(0, 0, 0, m); fade(0, h, 0, h - m);
    coachTex.needsUpdate = true;
  }
  tex.needsUpdate = true;
  // ?style: a panel for trying other looks on the table (js/tile-style.js). tall: a tile's height as a share of its
  // width; tilt: how far from straight down we look, in degrees
  if (new URLSearchParams(location.search).has("style")) import("./tile-style.js").then((m) => m.panel({ LOOKS, now: { ...PICK, tall: +(DEPTH / Math.sin(SIDE)).toFixed(2), tilt: Math.round(TILT * 180 / Math.PI) },
    apply(o) {
      stuff.set(o); const sh = shadowOf(THREE, o); ground.material.opacity = sh.opacity; ground.material.color.copy(sh.color); blobs.mesh.material.color.copy(sh.color); blobs.strength = sh.opacity;
      DEPTH = o.tall * Math.sin(SIDE); VIEW = o.tilt * Math.PI / 180; aim(VIEW);
    } }));
  await renderer.compileAsync(scene, camera);

  /* ── each frame: where the page has put every tile, and how each solid tile gets there ──
     The page's own little tricks for movement (a tile slid up the screen to look lifted, squeezed thin to look turned)
     are left out: each element's resting place is read instead (rest), and the solid tile makes the move for real.
     A tile that's new on the page comes from the one that just left it: the same kind (your discard, from the white
     box to the pile), or else a face-down tile that left (another player's throw or call, turned over on the way),
     or else the wall (a tile drawn). It rises off the table in an arc that's higher the further it goes, turns a
     little in the air, turns over if it lands the other way up, and lands with a small bounce. Its shadow moves with it. */
  const M = new THREE.Matrix4(), Q1 = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), clips = new Map();
  const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
  function clipOf(el) {   // the box a tile's cut off at (a scrolling column), if any
    // (remembered for every box on the way up, not only the ones that cut: otherwise each tile looked up every box
    // above it again, every frame)
    const p = el.parentElement;
    if (!p || p === document.body) return null;
    if (clips.has(p)) return clips.get(p);
    const r = getComputedStyle(p).overflow !== "visible" ? p.getBoundingClientRect() : clipOf(p);
    clips.set(p, r);
    return r;
  }
  const seen = (el) => !el.checkVisibility || el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  // a discard the page holds back while its own (flat) throw plays: it's there for the solid tile
  const held = (el) => el.style.visibility === "hidden" && !!el.closest("#discards");
  // where an element rests: without the moves the page plays on it by script (a throw's arc, the hand's turn-over),
  // but with its own state (a tile you've lifted stays lifted)
  function rest(el) {
    const r = el.getBoundingClientRect();
    const scripted = el.getAnimations().some((a) => a.playState === "running" && !(a instanceof CSSTransition) && !(a instanceof CSSAnimation));
    if (!scripted) return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, w: r.width, h: r.height };
    const m = new DOMMatrix(getComputedStyle(el).transform === "none" ? undefined : getComputedStyle(el).transform);
    const w = el.offsetWidth, h = el.offsetHeight;
    return { cx: r.left + r.width / 2 - m.e, cy: r.top + r.height / 2 - m.f, w, h };
  }
  // a loose tile: placed by a transform (translate, turn, scale), and squeezed or tipped while the page turns it over
  // flat; its height (unsqueezed) gives its size and the turn its angle, so the solid one keeps its shape throughout
  function loose(el) {
    const r = el.getBoundingClientRect(), t = getComputedStyle(el).transform;
    const m = new DOMMatrix(t === "none" ? undefined : t), sc = Math.hypot(m.c, m.d) || 1;
    return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, w: el.offsetWidth * sc, h: el.offsetHeight * sc, rot: Math.atan2(-m.c, m.d) * 180 / Math.PI };
  }
  // a pose: where a tile is, which way it's turned, and its size (so it fills the page's tile exactly)
  const pose = () => ({ p: new THREE.Vector3(), q: new THREE.Quaternion(), s: new THREE.Vector3(1, 1, 1) });
  function poseOf(el, b, out, down) {
    const sideways = !!el.closest(".seat-left, .seat-right");
    const narrow = sideways ? b.h : b.w, thick = narrow * DEPTH / K / (TT * Math.sin(SIDE));
    const tilt = b.rot ?? (parseFloat(getComputedStyle(el).rotate) || 0);   // (a discard lies a little crooked; a loose tile, at any angle)
    if (sideways) { out.q.setFromAxisAngle(UP, el.closest(".seat-left") ? -Math.PI / 2 : Math.PI / 2); out.s.set(b.h / K / (TW * Math.cos(TILT)), thick, b.w / K / TL); }
    else { out.q.setFromAxisAngle(UP, -tilt * Math.PI / 180); out.s.set(b.w / K / TW, thick, b.h / K / (TL * Math.cos(TILT))); }
    if (down) out.q.multiply(FLIP);
    at(b.cx, b.cy, TT * thick, out.p); out.p.y -= TT * thick / 2;
    return out;
  }
  const px = (a, b) => Math.hypot(a.p.x - b.p.x, (a.p.z - b.p.z) * Math.cos(TILT)) * K;   // how far apart, in px on the screen

  let objs = new Map(), gone3 = [], badgeKey = "", still = 0;
  // a move from where the tile is now to its place (re-aimed every frame, as the page's place can still move)
  function fly(o, from, dist, flip) {
    if (REDUCED) return;
    // a tile that lands face up travels face up the whole way: it's turned over as it leaves, never in the air
    const q = from.q.clone();
    if (flip && !o.down) q.multiply(FLIP);
    const d = dist;
    // (every tile of one move takes the same time and rises the same height, so a set travels as one)
    o.fly = { from: { p: from.p.clone(), q, s: from.s.clone() }, t: 0,
      dur: Math.min(640, 300 + d * 0.5),
      // (a short move, like a tile making room in your hand, barely leaves the table: it slides)
      lift: d < 90 ? d / K * 0.08 : Math.min(1.1, 0.12 + d / K * 0.22),
      spin: (6 + Math.random() * 8) * (Math.random() < .5 ? -1 : 1) * Math.PI / 180 };
  }
  const SETTLE = 170;   // ms of bouncing after touching down
  function step(o, ms) {
    const f = o.fly, cur = o.cur;
    if (!f) { cur.p.copy(o.to.p); cur.q.copy(o.to.q); cur.s.copy(o.to.s); return false; }
    f.t += ms;
    const u = Math.min(1, f.t / f.dur), e = 1 - Math.pow(1 - u, 2.2), h = 4 * u * (1 - u);
    cur.p.lerpVectors(f.from.p, o.to.p, e); cur.s.lerpVectors(f.from.s, o.to.s, e);
    // turning: the shortest way from how it was to how it lands, plus a little turn in the air that unwinds
    Q1.copy(f.from.q); if (Q1.dot(o.to.q) < 0) Q1.set(-Q1.x, -Q1.y, -Q1.z, -Q1.w);
    cur.q.slerpQuaternions(Q1, o.to.q, e).premultiply(Q2.setFromAxisAngle(UP, f.spin * Math.sin(Math.PI * u) * (1 - .3 * u)));
    cur.p.y += f.lift * h;
    if (u >= 1) {   // touched down: a small bounce, dying away
      const b = (f.t - f.dur) / SETTLE;
      if (b >= 1) { o.fly = null; cur.p.copy(o.to.p); cur.q.copy(o.to.q); return false; }
      cur.p.y += f.lift * 0.07 * Math.abs(Math.sin(b * Math.PI * 2)) * (1 - b);
    }
    return true;
  }

  /* A tile you drag along your hand is really lifted (the page slides it 12px up the screen to look lifted: here it
     rises off the table that much instead, so its shadow falls away from it), held by its top as if between your
     fingers: it leans into the way it's going, more the faster you move, and swings back level, with a little
     wobble, when you stop or let go, as it settles back down onto the table. */
  const CARRY_LIFT = 12 / K / Math.sin(TILT), LEAN = 0.035, MAX_LEAN = 0.22;
  function carry(o, ms, now) {
    const c = o.c || (o.c = { lift: 0, lv: 0, ax: 0, aav: 0, az: 0, azv: 0, vx: 0, vz: 0, x: o.cur.p.x, z: o.cur.p.z });
    const dt = ms / 1000, live = o.drag || now - (o.carried ?? -1e9) < 1500;
    if (!live && !c.lift && !c.ax && !c.az) { c.x = o.cur.p.x; c.z = o.cur.p.z; return false; }
    // (how fast it's going, smoothed a little)
    const k = 1 - Math.exp(-ms / 45);
    c.vx += ((o.cur.p.x - c.x) / Math.max(dt, 1e-3) - c.vx) * k; c.vz += ((o.cur.p.z - c.z) / Math.max(dt, 1e-3) - c.vz) * k;
    c.x = o.cur.p.x; c.z = o.cur.p.z;
    const lim = (v) => Math.max(-MAX_LEAN, Math.min(MAX_LEAN, v));
    const ax = live ? lim(c.vz * LEAN) : 0, az = live ? lim(-c.vx * LEAN) : 0;
    // (springs: the lean and the height each chase where they should be, overshooting a touch, as a held tile swings)
    for (let t = 0; t < ms; t += 4) {
      const h = Math.min(4, ms - t) / 1000;
      c.aav += (260 * (ax - c.ax) - 14 * c.aav) * h; c.ax += c.aav * h;
      c.azv += (260 * (az - c.az) - 14 * c.azv) * h; c.az += c.azv * h;
      c.lv += (420 * ((o.drag ? CARRY_LIFT : 0) - c.lift) - 34 * c.lv) * h; c.lift += c.lv * h;
    }
    if (!live && Math.abs(c.lift) < 1e-4 && Math.abs(c.lv) < 1e-3 && Math.abs(c.ax) + Math.abs(c.az) < 1e-4 && Math.abs(c.aav) + Math.abs(c.azv) < 1e-3) {
      c.lift = c.lv = c.ax = c.aav = c.az = c.azv = 0; return false;
    }
    return true;
  }
  // the pose a tile is drawn at: where it is, lifted and leaning if it's being carried (turned about the middle of
  // its top, where it's held)
  const shown = pose(), E = new THREE.Euler(), HALF = new THREE.Vector3();
  function drawn(o) {
    const c = o.c;
    shown.p.copy(o.cur.p); shown.q.copy(o.cur.q); shown.s.copy(o.cur.s);
    if (!c || (!c.lift && !c.ax && !c.az)) return shown;
    Q2.setFromEuler(E.set(c.ax, 0, c.az));
    const hh = TT * o.cur.s.y / 2;
    shown.q.premultiply(Q2);
    shown.p.y += hh + Math.max(0, c.lift); shown.p.add(HALF.set(0, -hh, 0).applyQuaternion(Q2));
    return shown;
  }

  // which part of the table a tile is in
  const regionOf = (el) => el.closest(".nux") ? "nux" : el.closest("#hand") ? "hand" : el.closest("#meExposed") ? "mine" : el.closest(".wall") ? "wall"
    : el.closest("#discards") ? "pile" : el.closest("#bar") ? "box" : el.closest(".seat") ? `seat${el.closest(".seat").dataset.p}` : el.closest(".deal-layer") ? "deal" : "other";
  // a tile that comes from nowhere in particular: it's set down from just above its place
  function drop(o) {
    const from = { p: o.to.p.clone(), q: o.to.q.clone(), s: o.to.s.clone() };
    from.p.y += o.to.s.x * TW * 1.2; from.p.z -= o.to.s.x * TW * .5;
    o.cur = { p: from.p.clone(), q: from.q.clone(), s: from.s.clone() };
    fly(o, from, 0, false); if (o.fly) { o.fly.lift = 0; o.fly.dur = 260; o.fly.spin *= .3; }
  }
  let lastT = 0, last = "", dealtAt = -1e9;
  const laidDown = new Map();   // each opponent: how many tiles they've laid down in sets, and when that last changed
  function frame(now) {
    if (gone) return;
    requestAnimationFrame(frame);
    const ms = lastT ? Math.min(100, now - lastT) : 16; lastT = now;
    root.classList.add("t3");
    birdsEye(ms);
    const moved = layout();
    clips.clear();

    // every tile on the page now, and where it rests
    const els = [], fresh = [];
    const veil = !!document.querySelector("body > .nux:not(.in-pane)");
    for (const el of $$(TILES + ", " + NUX)) {
      const nux = !!el.closest(".nux");
      // (your own tiles, once known, are kept track of while they're out of sight: slid down past the bottom of the
      // screen, or your called sets faded out while your tiles are slid down. Dropped, they'd fly in again as new
      // tiles when they came back)
      const keep = objs.has(el) && !!el.closest("#hand, #meExposed");
      const shown = seen(el) || held(el);
      if ((!nux && el.closest(SKIP)) || !(shown || (keep && root.classList.contains("pm-can-slide")))) continue;
      const b = rest(el);
      const dragging = el.classList.contains("dragging");
      if (dragging) b.cy += 12;   // (the page's lift: the solid tile really rises instead, carry())
      if (b.w < 2 || (!keep && (b.cy + b.h / 2 < 0 || b.cy - b.h / 2 > H))) continue;
      // (a tile cut off by its box, as a side player's column scrolls or is cut shorter, is kept track of but not drawn:
      // when more of the column shows it simply appears, instead of flying in from the wall as if just drawn)
      const c = clipOf(el), cut = !!c && (b.cx < c.left || b.cx > c.right || b.cy < c.top || b.cy > c.bottom);
      let o = objs.get(el);
      // (edge-on, halfway through the page's flat turn-over, a loose tile is still the way up it was: the solid one turns)
      const down = el.classList.contains("flip-side") && o ? o.down : el.classList.contains("back") || el.classList.contains("face-down");
      const k = el.dataset.k === undefined ? -1 : +el.dataset.k;
      const follow = nux || !!el.closest(".deal-layer");   // (loose tiles: the start screen's pile and the deal, followed as they move)
      const to = poseOf(el, follow ? loose(el) : b, pose(), down);
      // a tile you've picked from your hand: the page leaves it there, faded, and puts it in the white box too. The solid
      // tile goes to the box (its place in your hand stays open, to tap and put it back), and comes back down if you do
      const away = el.matches("#hand .tile:is(.sel, .picked)");
      const region = regionOf(el);
      if (!o) {
        o = { el, k, down, to, cur: pose(), fly: null, mine: !!el.closest(MINE), follow, away, region, byId: el.dataset.id !== undefined, seed: el.dataset.id !== undefined ? 1 + (+el.dataset.id * 37.13) % 90 : 1 + Math.random() * 90 };   // (a tile the game numbers keeps its own pattern for good; others carry theirs over as the page redraws them)
        if (nux) o.cur = { p: to.p.clone(), q: to.q.clone(), s: to.s.clone() };   // (the walkthrough's: simply there, as the page has it)
        else if (!cut) fresh.push(o);
      }
      else {
        // (the same tile moving on the page, as a column scrolls or the hand spreads, is simply followed; turned over, it turns)
        if (o.down !== down) fly(o, o.cur, px(o.cur, to), true);
        if (o.away && !away) { o.done = false; o.back = true; fresh.push(o); }
        o.to = to; o.down = down; o.k = k; o.away = away; o.region = region;
      }
      o.hidden = !shown || cut || (veil && !nux);
      o.drag = dragging; if (dragging) o.carried = now;
      els.push(o);
    }
    // the ones that just left: each new tile takes over the nearest of them (the same kind first, then a face-down one)
    const live = new Set(els.map((o) => o.el));
    for (const [el, o] of objs) if (!live.has(el) && !o.away && o.region !== "nux") gone3.push({ ...o, left: now });
    gone3 = gone3.filter((g) => now - g.left < 900);
    const take = (o, ok) => {
      let best = null, bd = Infinity;
      for (const g of gone3) { if (!ok(g)) continue; const d = px(g.cur, o.to); if (d < bd) { bd = d; best = g; } }
      if (best) gone3.splice(gone3.indexOf(best), 1);
      return best && { g: best, d: bd };
    };
    const wall = els.find((o) => o.el.closest(".wall")), picked = els.filter((o) => o.away);
    // where a new tile comes from, if not from one that just left: the tile you picked (to the white box), or the
    // side of the player who threw it (data-from: their row, turned face up on the way)
    // (a tile reaching the pile from the white box comes from there: a thrower's side is only for one that skipped the box)
    const source = (o, late) => {
      if (o.away || o.back) return null;
      const mine = picked.find((a) => a.k === o.k && !a.used);
      if (mine && o.el.closest("#bar")) { mine.used = true; return { p: mine.to, mine: true, seed: mine.seed }; }
      // (a set another player calls is turned up out of their own row; the discard they called stays in the white box)
      const p = o.el.closest(".seat .meld") && !o.down ? +o.el.closest(".seat").dataset.p : +o.el.dataset.from;
      if (p >= 1 && p <= 3 && (late || !o.el.closest("#discards"))) {
        const row = els.filter((x) => x.el.closest(`.seat[data-p="${p}"] .backs`));   // (any one of their face-down tiles)
        const t = row[Math.floor(Math.random() * row.length)] || els.find((x) => x.el.closest(`.seat[data-p="${p}"]`));
        if (t) return { p: t.to, mine: false };
      }
      return null;
    };
    fresh.forEach((o) => { o.fresh = true; });
    // in turn: the same kind that just left the same place (the page redrew it); from your hand or the thrower's
    // side; the same kind from elsewhere; any tile that left; the wall (a draw). Tiles never leave your hand for
    // anywhere but your own sets (the box gets yours through the tile you picked), and the box takes nothing from
    // elsewhere: a called set's copies there simply drop in.
    const allowed = (g, o) => g.region === o.region || (o.region !== "box" && (g.region !== "hand" || o.region === "mine"));
    const sameKind = (g, o) => g.k === o.k && g.down === o.down;
    // the end of the deal: the page swaps each dealt stand-in for the real tile in the same place. The solid tile may
    // still be on its way there, so the real tile takes over the stand-in that was headed for its own spot (not
    // whichever is nearest in the air) and simply finishes that flight: no second scramble once the rows are laid
    const dealt = (o) => {
      let best = null, bd = 8;
      for (const g of gone3) { if (g.region !== "deal" || g.down !== o.down) continue; const d = px(g.to, o.to); if (d < bd) { bd = d; best = g; } }
      if (best) gone3.splice(gone3.indexOf(best), 1);
      return best;
    };
    for (const pass of [-2, -1, 0, 1, 2, 3]) {
      for (const o of fresh) {
        if (o.done) continue;
        if (pass === -2) {
          const g = dealt(o);
          if (g) { o.done = true; o.cur = g.cur; o.fly = g.fly || null; o.from = g.mine; if (g.seed && !o.byId) o.seed = g.seed; }
          continue;
        }
        if (pass === -1) {
          const m = take(o, (g) => g.region === o.region && sameKind(g, o));
          if (!m) continue;
          o.done = true; o.cur = m.g.cur; if (m.g.fly) o.fly = m.g.fly; if (m.g.seed && !o.byId) o.seed = m.g.seed;
          o.c = m.g.c; o.carried = m.g.carried;   // (a tile you were carrying, redrawn as you let go: it settles from where it was)
          if (m.d > 6) fly(o, m.g.cur, m.d, false);
          o.from = m.g.mine;
          continue;
        }
        if (pass === 0 || (pass === 2 && o.el.closest("#discards"))) {   // (first: from your hand, or from the side of the player who threw it)
          const s = source(o, pass === 2);
          if (s) {
            o.done = true; o.cur = pose(); o.cur.p.copy(s.p.p); o.cur.q.copy(s.p.q); o.cur.s.copy(s.p.s);
            fly(o, s.p, px(s.p, o.to), s.p.q.dot(o.to.q) ** 2 < .5); o.from = s.mine; if (s.seed && !o.byId) o.seed = s.seed;
            continue;
          }
          if (pass === 0) continue;
        }
        const m = pass === 1 ? take(o, (g) => allowed(g, o) && sameKind(g, o))
          : pass === 2 ? take(o, (g) => allowed(g, o) && (g.k === o.k || g.k === -1 || o.k === -1)) : null;
        if (pass < 3 && !m) continue;
        o.done = true;
        if (m) { o.cur = m.g.cur; if (m.g.seed && !o.byId) o.seed = m.g.seed; o.c = m.g.c; o.carried = m.g.carried; if (m.g.fly) { o.fly = m.g.fly; } if (m.d > 6 || m.g.down !== o.down) fly(o, m.g.cur, m.d, m.g.down !== o.down); o.from = m.g.mine; }
        else if (o.region === "box" && objs.size) drop(o);   // (a called set's copy in the white box)
        else if (o.region === "hand" && !o.back && !o.away && wall && objs.size) fly(o, wall.to, px(wall.to, o.to), wall.down !== o.down);   // (drawn from the wall: only your own draws are shown, never an opponent's)
      }
    }
    // RULES.md 9: an opponent's face-down tiles never move unless that player has just laid down a set or a kong
    // (or it's a new deal). The page rebuilds their row on every draw and discard; whatever that looks like to the
    // matching above (a tile "drawn from the wall", one sliding into a neighbour's place), it isn't shown.
    if (document.body.classList.contains("dealing") || els.some((o) => o.region === "deal") || gone3.some((g) => g.region === "deal")) dealtAt = now;
    for (const seat of $$(".seat[data-p]")) {
      const laid = seat.querySelectorAll(".meld .tile").length, was = laidDown.get(seat.dataset.p);
      if (!was || was.n !== laid) laidDown.set(seat.dataset.p, { n: laid, at: was ? now : -1e9 });
    }
    for (const o of fresh) {
      if (!o.down || !o.region.startsWith("seat") || !o.el.closest(".backs")) continue;
      if (now - dealtAt < 1200 || now - (laidDown.get(o.region.slice(4))?.at ?? -1e9) < 1200) continue;
      o.fly = null; o.cur = { p: o.to.p.clone(), q: o.to.q.clone(), s: o.to.s.clone() };
    }
    fresh.forEach((o) => { o.fresh = false; o.back = false; });
    picked.forEach((a) => { a.used = false; });
    objs = new Map(els.map((o) => [o.el, o]));
    window.tiles3d = { carried: () => els.filter((o) => o.c && (o.c.lift || o.drag)).map((o) => ({ k: o.k, p: o.cur.p.toArray().map((v) => +v.toFixed(3)), s: o.cur.s.toArray().map((v) => +v.toFixed(3)), lift: +o.c.lift.toFixed(3), ax: +o.c.ax.toFixed(3), az: +o.c.az.toFixed(3) })), coachBox: () => { if (!coachSet.bodies.count) return null; const g = coachSet.bodies.geometry; g.computeBoundingBox(); const b = g.boundingBox, M2 = new THREE.Matrix4(); coachSet.bodies.getMatrixAt(0, M2); const cr = renderer.domElement.getBoundingClientRect(), xs = [], ys = []; for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) { const v = new THREE.Vector3(x, y, z).applyMatrix4(M2).project(camera); xs.push(cr.left + (v.x + 1) / 2 * cr.width); ys.push(cr.top + (1 - v.y) / 2 * cr.height); } return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) }; }, hand: () => els.filter((o) => o.region === 'hand').map((o) => [o.k, +o.cur.p.x.toFixed(2), +o.cur.p.z.toFixed(2), +o.cur.p.y.toFixed(3)]), yours: () => els.filter((o) => o.mine || (o.fly && o.from)).map((o) => o.region), flying: () => els.filter((o) => o.fly).map((o) => ({ k: o.k, region: o.region, h: +(o.cur.p.y - o.to.p.y).toFixed(3), left: Math.round(px(o.cur, o.to)), turned: o.down, from: [Math.round(o.fly.from.p.x * K), Math.round(o.fly.from.p.z * Math.cos(TILT) * K)], to: [Math.round(o.to.p.x * K), Math.round(o.to.p.z * Math.cos(TILT) * K)] })) };   // (for checking)

    // draw: your tiles (and any tile on its way from or to you) over the others'
    const n = [[0, 0], [0, 0]], key = [];
    let busy = false, nb = 0;
    // (a tile lifted a little, as you carry it, keeps the sun's shadow, which falls on its neighbours; one flying
    // higher than AIR swaps it for its own soft one, the two crossing over in the last 0.1 below)
    const AIR = 0.35, SUN_X = 3.2 / 9, SUN_Z = -0.6 / 9;   // (where the sun throws a shadow, per unit of height: layout())
    for (const o of els) {
      busy = step(o, ms) || busy;
      busy = carry(o, ms, now) || busy;
      if (o.away || o.hidden) continue;
      const P = drawn(o), up = Math.max(0, P.p.y - TT * P.s.y / 2), air = up > AIR ? 1 : 0;
      // (yours: in your hand or your sets, or on its way from you. A tile only borrows that while it flies, never keeps
      // it: the deal's stand-ins are yours, and the wall tile, pile tiles and opponents' rows once kept it, drawn over
      // their neighbours with their shadows painted on them)
      const layer = o.mine || (o.fly && o.from) ? 1 : 0, s = sets[layer][air], i = n[layer][air]++;
      if (i >= MAX) continue;
      s.bodies.setMatrixAt(i, M.compose(P.p, P.q, P.s));
      s.seeds.setX(i, o.seed);
      // (its own soft shadow, once it's off the table: under it, thrown away from the sun, and fading in as it rises
      // so it takes over from the sun's shadow smoothly)
      if (up > AIR - 0.1 && nb < MAX * 2) {
        const hc = P.p.y, grow = 1 + up * 0.9;
        E.setFromQuaternion(P.q, "YXZ"); Q1.setFromAxisAngle(UP, E.y);
        V.set(P.p.x + hc * SUN_X, 0.002, P.p.z + hc * SUN_Z);
        blobs.mesh.setMatrixAt(nb, M.compose(V, Q1, HALF.set(TW * P.s.x * 2 * grow, 1, TL * P.s.z * 2 * grow)));
        const fade = Math.min(1, (up - AIR + 0.1) / 0.1);
        blobs.shade.setX(nb++, blobs.strength * 0.9 * fade * fade * (3 - 2 * fade) / (1 + up * 1.4));
      }
      const k = Math.max(0, o.k);
      s.cells.setXY(i, k % COLS, ROWS - 1 - Math.floor(k / COLS));
      if (!busy) key.push(`${layer}${k}${o.down ? "d" : ""}:${o.cur.p.x.toFixed(3)},${o.cur.p.z.toFixed(3)},${o.cur.s.x.toFixed(3)},${o.cur.q.y.toFixed(3)}`);
    }
    placeBadges();
    // the Coach tile(s): hovering over the table, leaning and bobbing as the page has her (so her shadow lies away
    // from her and moves as she bobs), and on the start screen turning with her as she turns over
    let nc = 0;
    for (const face of $$(veil ? ".nux-coach .ct-face" : ".coach .ct-face, .landing-coach .lc-front .ct-face")) {
      const r = face.getBoundingClientRect();
      // (edge-on as she turns over, the page's drawing has no width, but she's still there)
      if (r.height < 2 || (r.width < 2 && !face.closest(".lc-spin, .coach.cheer .coach-tile")) || !seen(face.closest(".coach-tile"))) continue;
      // (she turns over on the start screen, and spins round once when you win: .coach.cheer, js/ui.js coachCheer)
      const spin = face.closest(".lc-spin, .coach.cheer .coach-tile"), sm = spin && getComputedStyle(spin).transform !== "none" ? new DOMMatrix(getComputedStyle(spin).transform) : null;
      // (a turn flat on the table, as she spins out of the start screen's pile, is added to her lean below; anything
      // else is her turning over)
      const flat = sm && Math.abs(sm.m33 - 1) < 1e-6 && Math.abs(sm.m13) < 1e-6 ? Math.atan2(sm.b, sm.a) : 0;
      // (with no second side of her own on the page, she really turns over: her green back shows, and her drawing is
      // part of the tile, so it turns with it)
      const real = !!sm && !flat && !spin.querySelector(".lc-back");
      const turn = sm && !flat && !real ? Math.acos(Math.max(-1, Math.min(1, sm.m11))) : 0, backSide = turn > Math.PI / 2;
      const side = backSide ? face.closest(".lc-spin").querySelector(".lc-back .ct-face") || face : face;
      const body = side.closest(".ct-body"), bt = getComputedStyle(body).transform, m = new DOMMatrix(bt === "none" ? undefined : bt);
      // (her size on the screen: whatever grows or shrinks her, her own tile or the whole of her as she flies to her corner)
      // (the start screen: while she lies in the pile she's turned as her tile there is, flat on the table like the
      // rest, with no hover or tip; --lc-lift goes from 0 to 1 as she comes out of it: deal-anim.js)
      const lc = face.closest(".landing-coach"), ls = lc && getComputedStyle(lc), lm = ls && ls.transform !== "none" ? new DOMMatrix(ls.transform) : null;
      const lv = ls ? parseFloat(ls.getPropertyValue("--lc-lift")) : 1, lift = lv >= 0 && lv <= 1 ? lv : 1;
      // (out of the start screen's pile she turns to face you, like a tile held face up: --lc-face, deal-anim.js)
      const fv = ls ? parseFloat(ls.getPropertyValue("--lc-face")) : 0, fm = ls ? parseFloat(ls.getPropertyValue("--lc-face-max")) : NaN;
      // (in the game: --coach-tip and --coach-turn, degrees, on the page: ?tune, js/coach-tuner.js)
      const rs = getComputedStyle(document.documentElement), gt = parseFloat(rs.getPropertyValue("--coach-tip")), gr = parseFloat(rs.getPropertyValue("--coach-turn"));
      const tip = (isNaN(gt) ? COACH_TIP : gt * Math.PI / 180) * lift - (isNaN(fm) ? COACH_FACE : fm * Math.PI / 180) * (fv >= 0 && fv <= 1 ? fv : 0);   // (--lc-face-max: ?tune, js/coach-tuner.js)
      const ang = Math.atan2(-m.c, m.d) + flat + (lm ? Math.atan2(lm.b, lm.a) : 0), rot = ang * 180 / Math.PI, ow = face.offsetWidth, oh = face.offsetHeight;
      const sc = r.height / (oh * Math.abs(Math.cos(ang)) + ow * Math.abs(Math.sin(ang))) || 1, w = ow * sc, h = oh * sc;
      const thick = w * DEPTH / K / (TT * Math.sin(SIDE)), hover = lift * (w / K * 0.3 + Math.max(0, -m.f) / K / Math.sin(SIDE));
      const sx = w / K / TW, sz = h / K / (TL * Math.cos(TILT + tip));   // (tipped, her top still fills her drawing)
      // (turning over: the page's own picture is narrower, so the tile turns about its long side by as much; past
      // edge-on it shows her other side, face up again)
      const tilt = real ? Math.atan2(sm.m31, sm.m11) : backSide ? Math.PI - turn : turn;
      // (?tune: the start screen's Coach turned about her long side by --lc-turn degrees once she's out of the pile, back
      // to none on her way to her corner, as --lc-face is: js/coach-tuner.js)
      const tv = ls ? parseFloat(ls.getPropertyValue("--lc-turn")) : NaN, fc = fv >= 0 && fv <= 1 ? fv : 0,
        turned = tilt + (isNaN(tv) ? COACH_TURN : tv * Math.PI / 180) * fc + (isNaN(gr) ? 0 : gr * Math.PI / 180) * lift * (1 - fc);
      Q1.setFromAxisAngle(UP, -rot * Math.PI / 180).multiply(Q2.setFromAxisAngle(new THREE.Vector3(0, 0, 1), turned));
      Q1.premultiply(Q2.setFromAxisAngle(new THREE.Vector3(1, 0, 0), -tip));   // (tipped towards you: more of her near side shows)
      // (the middle of her top is where her drawing's middle is; the tile's own middle is half its thickness under that, along its own tipped axis)
      const P = new THREE.Vector3(); at(r.left + r.width / 2, r.top + r.height / 2, TT * thick + hover, P);
      if (!nc) paintCoach(face);
      P.addScaledVector(V.set(0, 1, 0).applyQuaternion(Q1), -TT * thick / 2);
      coachSet.bodies.setMatrixAt(nc++, M.compose(P, Q1, new THREE.Vector3(sx * (backSide || turn ? 1 : 1), thick, sz)));
    }
    if (nc) busy = true;   // (she's always bobbing)
    const sig = busy ? "" : key.join("|");
    if (!busy && sig === last && !moved) return;
    last = sig;
    sets.forEach((l, j) => l.forEach((s, a) => { s.bodies.count = s.faces.count = Math.min(n[j][a], MAX); s.bodies.instanceMatrix.needsUpdate = true; s.cells.needsUpdate = true; s.seeds.needsUpdate = true; }));
    blobs.mesh.count = nb; blobs.mesh.instanceMatrix.needsUpdate = true; blobs.shade.needsUpdate = true;
    coachSet.bodies.count = coachSet.faces.count = nc; coachSet.bodies.instanceMatrix.needsUpdate = true;
    renderer.clear();
    const show = (j, v) => sets[j].forEach((s) => s.show(v));
    show(0, true); show(1, false); blobs.mesh.visible = true; coachSet.show(false); renderer.render(scene, camera);
    renderer.clearDepth();
    show(0, false); show(1, true); blobs.mesh.visible = false; renderer.render(scene, camera);
    // (the Coach tile last of all, over every tile: one flying high, or one of yours beside her, never covers her)
    renderer.clearDepth();
    show(1, false); coachSet.show(true); renderer.render(scene, camera);
    root.classList.add("t3ok");
  }
  // the discards' count badges sat on the page's tiles: copies of them ride on top of the solid ones
  // (a copy is kept while there's a badge showing the same number at the same size, and only moved as the pile
  // moves: the page draws the pile afresh often, and dressing a copy reads and sets every one of its styles, too slow
  // to do for them all each time)
  let copies = new Map();   // "number@size" → the copies wearing it
  function placeBadges() {
    // (one the page holds back until its tile lands is left out; its number changing redraws it)
    // RULES.md: a badge is only ever seen on its tile. While the solid tile is on its way to its place (sliding, flying,
    // settling), the badge rides with it, moved by as much as the tile still is from where the page has it; a tile
    // that isn't drawn takes its badge with it
    const ride = (b) => {
      const o = objs.get(b.parentElement.querySelector(".tile"));
      if (!o) return [0, 0];
      if (o.hidden || o.away) return null;
      if (!o.fly) return [0, 0];
      V.copy(o.cur.p).project(camera); const x = (V.x + 1) / 2 * W, y = (1 - V.y) / 2 * H;
      V.copy(o.to.p).project(camera);
      return [x - (V.x + 1) / 2 * W, y - (1 - V.y) / 2 * H];
    };
    const all = $$(".dcount").filter((b) => b.closest(".table, #sheet") && b.style.visibility !== "hidden" && seen(b.parentElement) && b.textContent.trim());
    const offs = all.map(ride), els = all.filter((b, i) => offs[i]), off = offs.filter(Boolean);
    const rects = els.map((b) => b.getBoundingClientRect());
    const key = els.map((b, i) => `${b.innerHTML}@${(rects[i].left + off[i][0]).toFixed(1)},${(rects[i].top + off[i][1]).toFixed(1)}`).join("|");
    if (key === badgeKey) return;
    badgeKey = key;
    // each a copy wearing exactly the styles the page gives the real one where it is (the phone layout's plain
    // number low on the tile, the computer's ×2), since outside the pile its own rules no longer reach it
    const dress = (from, to) => {
      const cs = getComputedStyle(from);
      for (let i = 0; i < cs.length; i++) to.style.setProperty(cs[i], cs.getPropertyValue(cs[i]));
      [...from.children].forEach((ch, i) => to.children[i] && dress(ch, to.children[i]));
    };
    const next = new Map();
    const list = els.map((b, i) => {
      const r = rects[i], look = `${b.className}|${b.innerHTML}@${Math.round(r.width * 2)},${Math.round(r.height * 2)}`;
      let c = copies.get(look)?.pop();
      if (!c) {
        c = b.cloneNode(true);
        dress(b, c);
        Object.assign(c.style, { position: "fixed", right: "auto", bottom: "auto", margin: "0", width: `${r.width}px`, height: `${r.height}px`, visibility: "visible", transform: "none" });
        [c, ...c.querySelectorAll("*")].forEach((x) => x.style.setProperty("visibility", "visible"));   // (the real one's hidden under the solid tile)
      }
      c.style.left = `${r.left + off[i][0]}px`; c.style.top = `${r.top + off[i][1]}px`;
      if (!next.has(look)) next.set(look, []);
      next.get(look).push(c);
      return c;
    });
    copies = next;
    if (list.length !== badges.children.length || list.some((c, i) => badges.children[i] !== c)) badges.replaceChildren(...list);
  }
  requestAnimationFrame(frame);
}

const style = document.createElement("style");
style.textContent = `
  .t3d { position: fixed; left: 0; top: 0; z-index: 18; pointer-events: none; }
  .t3d-badges { position: fixed; inset: 0; z-index: 18; pointer-events: none; transition: opacity .25s ease; }
  /* (the walkthrough, a page of its own over the table: its solid tiles are drawn over it) */
  body:has(> .nux:not(.in-pane)) .t3d { z-index: 91; }
  /* (a new game fades the page's own badges away with the buttons and labels: their copies go with them) */
  body.dealing .t3d-badges { opacity: 0; }
  /* (except the wall's count, which shows as soon as the table is set: css/style.css) */
  body.dealing:not(.dealing-hide):not(.landing) .t3d-badges { opacity: 1; }
  /* (as on phones: an opponent's row doesn't change when they draw, so the solid tiles don't slide half a tile and
     back on every turn; the tile they just drew, their 14th, or 11th, 8th… after calls, isn't shown) */
  html.t3 .seat .backs .tile.back:last-child:nth-child(3n + 2) { display: none; }
  /* (and the tile before it ends the column, as the last one does, so the side columns keep their length) */
  html.t3 :is(.seat-left, .seat-right) .backs > .tile:has(+ .tile.back:last-child:nth-child(3n + 2)) { margin-bottom: calc(var(--dd) + 1px); }
`;   // (the page's own tiles are made see-through by index.html, from the first paint: html.t3)
document.head.append(style);
start().catch((e) => { console.error("3D tiles couldn't start; the page's own tiles carry on", e); document.documentElement.classList.remove("t3"); });
