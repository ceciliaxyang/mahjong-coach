/* Mahjong Coach's tiles in 3D (Three.js + Rapier): the same material, light and shadows as Mahjong Setup's, and the same motion.
   The page still works out where every tile goes, draws the words and takes the taps; its own tiles are hidden, and 144 solid
   ones go where it says. Each is one particular tile of the game all hand long: the one you draw from the wall is the one you
   throw away. After the game redraws (drawn), every tile finds its spot on the page (read); one whose spot has moved is slid,
   carried or thrown there, and one at rest simply stays on it, so it follows the page as the sheet or the window moves.
   There are two layers, so tiles on the table go under the phone's sheet and the ones in your hand lie on it. */
import { TW, TL, TT, scatter, landings, makeHeap } from "./heap.js";
import { faceSvg, tileName } from "../tiles.js";
import { kindOf } from "../engine.js";
import { getLang } from "../lang.js";
import { clack, shuffleRattle } from "../sound.js";
import { haptic } from "../native.js";

const K = 100;          // px to one of the scene's units, on the table (a tile at size 1 is 30px wide)
const SIDE = 0.45;      // how much of a tile's thickness shows below it, seen from above
const COLS = 7, ROWS = 6, FS = 4, TILES = 136, COPIES = 4, N = 144 + COPIES;
const Q = new URLSearchParams(location.search);
const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
const $ = (s) => document.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const shuffled = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, t) => a + (b - a) * t;
const smooth = (x) => x * x * x * (x * (x * 6 - 15) + 10), ease = (k) => (k < .5 ? 4 * k * k * k : 1 - ((-2 * k + 2) ** 3) / 2);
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

export async function makeTable({ game, lost }) {
  const physics = import("rapier").then(async ({ default: R }) => { await R.init(); return R; }), sheetReady = faceSheet();
  for (const p of [physics, sheetReady]) p.catch(() => {});   // (a failure's dealt with where they're waited for)
  const [THREE, { RoundedBoxGeometry }, { PICK, tileMaterial, artMaterial, shadowOf }, room] = await Promise.all([
    import("three"), import("three/addons/geometries/RoundedBoxGeometry.js"), import("./material.js"), image("js/lib/room.png")]);

  /* ── the picture ── */
  const under = document.createElement("canvas"), over = document.createElement("canvas");
  under.className = "t3d under"; over.className = "t3d over";
  for (const c of [under, over]) { c.setAttribute("aria-hidden", "true"); document.body.append(c); }
  const flatten = under.getContext("2d");
  const renderer = new THREE.WebGLRenderer({ canvas: over, antialias: true, alpha: true });   // see-through: the page is the table
  let gone = false;
  function stop() {
    if (gone) return;
    gone = true; under.remove(); over.remove(); watch.abort(); cancelAnimationFrame(raf); renderer.dispose(); lost();
  }
  const watch = new AbortController();
  over.addEventListener("webglcontextlost", stop);
  renderer.setClearColor(0, 0); renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.VSMShadowMap;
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
  const sun = new THREE.DirectionalLight("#ffffff", 2.1);
  sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.radius = 2.6; sun.shadow.blurSamples = 8; sun.shadow.bias = -0.0004;
  scene.add(sun, sun.target);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), new THREE.ShadowMaterial({ ...shadowOf(THREE, PICK), depthWrite: false }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

  /* The camera. In play it looks straight down from far off, standing back towards you, so every tile's top keeps the shape and
     place the page gives it and its near side shows below. On the starting screen (lean 1) it's closer and tipped, as in Setup.
     pivot: the spot on the table that stays put on the screen between the two */
  const camera = new THREE.PerspectiveCamera(), TIP = 0.86, V = new THREE.Vector3(), V2 = new THREE.Vector3();
  let W = 0, H = 0, D = 30, lean = 0, pivot = [0, 0], shape = "", size = "", fine = 1, top = 0;
  const tangent = (p) => { V.copy(p).applyMatrix4(camera.matrixWorldInverse); return [V.x / -V.z, V.y / -V.z, -V.z]; };
  const onScreen = (x, y, z) => { V.set(x, y, z).project(camera); return [(V.x + 1) / 2 * W, (1 - V.y) / 2 * H]; };
  const onGround = (px, py) => { V.set(px / W * 2 - 1, 1 - py / H * 2, .5).unproject(camera).sub(camera.position); const d = -camera.position.y / Math.min(-.02, V.y); return [camera.position.x + V.x * d, camera.position.z + V.z * d]; };
  function layout() {
    W = document.documentElement.clientWidth; H = innerHeight; top = scrollY;
    if (size !== (size = [W, H, fine].join())) {
      const sharp = Math.max(Math.min(devicePixelRatio, 1.4), Math.min(devicePixelRatio, 2, Math.sqrt(3e6 / (W * H))) * fine);
      renderer.setPixelRatio(sharp); renderer.setSize(W, H, false);
      under.width = over.width; under.height = over.height;
      for (const c of [under, over]) Object.assign(c.style, { width: `${W}px`, height: `${H}px` });
      shape = "";
    }
    const now = [W, H, lean, ...pivot].join();
    if (under.style.top !== `${top}px`) under.style.top = over.style.top = `${top}px`;
    if (shape === now) return;
    shape = now; seen[0] = seen[1] = null;
    D = 6 * Math.max(W, H) / K;
    const P = V2.set(pivot[0], 0, pivot[1]).clone(), far = 1.5 * Math.max(W, H) / K;
    camera.position.set(0, D, SIDE * D).lerp(V.set(P.x, far * Math.sin(TIP), P.z + far * Math.cos(TIP)), lean);
    camera.rotation.set(-mix(Math.PI / 2, TIP, lean), 0, 0); camera.updateMatrixWorld(true); camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    const A = tangent(P), f = K * A[2], ax = W / 2 + P.x * K, ay = H / 2 + P.z * K, n = 1;
    camera.projectionMatrix.makePerspective((A[0] - ax / f) * n, (A[0] + (W - ax) / f) * n, (A[1] + ay / f) * n, (A[1] - (H - ay) / f) * n, n, 140);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    const [x0, z0] = onGround(0, 0), [x1] = onGround(W, 0), [, z1] = onGround(W, H), r = Math.min(9, Math.hypot(x1 - x0, z1 - z0) / 2 + .6), sc = sun.shadow.camera, cx = (x0 + x1) / 2, cz = lean > 0 ? Math.max((z0 + z1) / 2, z1 - r) : (z0 + z1) / 2;
    sun.target.position.set(cx, 0, cz); sun.position.set(cx - mix(3.2, 3.6, lean), 9, cz + mix(.6, 3, lean));
    Object.assign(sc, { left: -r, right: r, top: r, bottom: -r, near: .5, far: 24 }); sc.updateProjectionMatrix();
  }

  /* ── the tiles ── milky resin, as in Setup (js/3d/material.js) */
  const UP = new THREE.Vector3(0, 1, 0), LONG = new THREE.Vector3(0, 0, 1), FLIP = new THREE.Quaternion().setFromAxisAngle(LONG, Math.PI), HALF = new THREE.Quaternion().setFromAxisAngle(UP, Math.PI);
  const stuff = tileMaterial(THREE, { TW, TT, TL, sun: new THREE.Vector3(0, 1, 0) }); stuff.set(PICK);
  const bodyGeo = new RoundedBoxGeometry(TW, TT, TL, 3, 0.022); bodyGeo.setAttribute("tone", new THREE.InstancedBufferAttribute(new Float32Array(N), 1));
  const bodies = new THREE.InstancedMesh(bodyGeo, stuff.mat, N); bodies.castShadow = true; bodies.frustumCulled = false;
  // (a tile high up has no shadow yet: it grows in as the tile comes down)
  bodies.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  bodies.customDepthMaterial.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\ntransformed *= 1.0 - smoothstep(2.2, 4.5, instanceMatrix[3].y);"); };
  const tex = new THREE.CanvasTexture(document.createElement("canvas")); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const faceGeo = new THREE.PlaneGeometry(TW * 0.86, TW * 0.86 * 4 / 3); faceGeo.rotateX(-Math.PI / 2); faceGeo.translate(0, TT / 2 + 0.0015, 0);
  const cells = new THREE.InstancedBufferAttribute(new Float32Array(N * 2), 2); faceGeo.setAttribute("cell", cells);
  const faces = new THREE.InstancedMesh(faceGeo, artMaterial(THREE, { tex, COLS, ROWS, U: stuff.U }), N); faces.instanceMatrix = bodies.instanceMatrix; faces.frustumCulled = false; faces.renderOrder = 2;
  // a soft dark patch right under each tile, so it sits on the table (fades as it lifts)
  const patch = document.createElement("canvas"); patch.width = patch.height = 96;
  { const g = patch.getContext("2d"), im = g.createImageData(96, 96);
    for (let y = 0; y < 96; y++) for (let x = 0; x < 96; x++) {
      const u = Math.abs((x + .5) / 48 - 1), v = Math.abs((y + .5) / 48 - 1), d = (u ** 5 + v ** 5) ** .2, t = clamp((d - .72) / .28);
      im.data.set([255, 255, 255, 150 * (1 - t * t * (3 - 2 * t))], (y * 96 + x) * 4);
    }
    g.putImageData(im, 0, 0); }
  const contactGeo = new THREE.PlaneGeometry(TW * 1.24, TL * 1.18); contactGeo.rotateX(-Math.PI / 2);
  const contacts = new THREE.InstancedMesh(contactGeo, new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(patch), color: "#2a2216", transparent: true, depthWrite: false, toneMapped: false }), N);
  contacts.frustumCulled = false; contacts.renderOrder = -1;
  scene.add(bodies, faces, contacts);

  const seen = [null, null];   // (what each layer last showed)
  let raf = 0, byHand = false;
  layout();
  const [RAPIER, sheet] = await Promise.all([physics, sheetReady, renderer.compileAsync(scene, camera)]);
  tex.image = sheet; tex.needsUpdate = true;
  // (one picture drawn now, with a tile in it: a graphics chip does its last getting ready on the first one)
  V2.set(1, 1, 1); bodies.setMatrixAt(0, new THREE.Matrix4().compose(new THREE.Vector3(), new THREE.Quaternion(), V2)); contacts.setMatrixAt(0, new THREE.Matrix4());
  renderer.render(scene, camera); renderer.getContext().finish(); renderer.clear();
  let lang = getLang();
  const drops = landings(THREE, RAPIER);
  let spread = null;
  const loose = () => { const wide = clamp((W / H) ** 1.1 * 1.4, .6, 2.6); if (!spread || Math.abs(spread.wide / wide - 1) > .08) spread = scatter(TILES, wide); return spread; }; loose();   // (the heap's as wide, for its depth, as the table)

  /* id: which of the game's tiles it is now (the last few are spare copies, for the winning tile shown twice) */
  const tiles = Array.from({ length: N }, (_, i) => ({ i, id: i < 144 ? i : `copy${i - 144}`, pos: new THREE.Vector3(), rot: new THREE.Quaternion(), size: 1, shown: false, spot: null, fly: null, heap: null, over: false, sway: 0,
    T: { pos: new THREE.Vector3(), rot: new THREE.Quaternion(), size: 1, ok: false } }));
  let byId = new Map();
  const setKind = (t, k) => { if (t.kind === k) return; t.kind = k; cells.setXY(t.i, k % COLS, ROWS - 1 - Math.floor(k / COLS)); cells.needsUpdate = true; seen[0] = seen[1] = null; };
  const setId = (t, id) => { t.id = id; byId.set(id, t); if (typeof id === "number") setKind(t, kindOf(id)); };
  tiles.forEach((t) => setId(t, t.id));

  /* ── where every tile belongs on the page: id → spot ── */
  let calling = null, told = null;   // (another player's just called: their set's on its way to their side, and the message waits: drawn)
  const rows = [[], [], [], []], byName = new Map(Array.from({ length: 42 }, (_, k) => [tileName(k), k]));
  function read() {
    const g = game(); if (!g) return null;
    const { state: s, announce } = g, M = new Map(), r = s.phase === "over" ? s.result : null;
    const put = (id, el, o) => { if (id !== undefined && id !== null && !Number.isNaN(id) && !M.has(id)) M.set(id, { el, up: true, turn: 0, order: M.size, ...o }); };
    // the latest move, first: a tile that's there isn't anywhere else. (The tile that won is in the winning hand: this is a copy)
    $$("#bar .inplay .tile").forEach((el, i) => {
      const own = el.dataset.flyId ?? el.closest("[data-unpick]")?.dataset.unpick, o = { region: "box", over: true };
      if (announce) { const c = tiles[144 + i], id = s.players[announce.q].melds.at(-1)?.tiles[i]; if (!calling && c && id !== undefined) { setKind(c, kindOf(id)); put(c.id, el, { ...o, grow: i * 50 }); } }   // (the set itself is at that player's side: these are copies)
      else if (own !== undefined) put(+own, el, o);
      else if (r) { const k = r.tile ?? null; if (k !== null) { const c = tiles[144]; setKind(c, kindOf(k)); put(c.id, el, { ...o, from: k }); } }
      else put(s.phase === "act" ? s.drawn : s.lastDiscard?.id, el, o);
    });
    for (let p = 0; p < 4; p++) {
      const pl = s.players[p], seat = p ? $(`.seat[data-p="${p}"]`) : $("#meExposed"), turn = p === 1 ? -90 : p === 3 ? 90 : 0, o = { region: `set${p}`, turn, over: !p };
      $$(".meld", seat).forEach((m, i) => $$(".tile", m).forEach((el, j) => put(pl.melds[i]?.tiles[j], el, { ...o, up: !el.classList.contains("face-down") })));
      $$(".flowers .tile", seat).forEach((el, j) => put(pl.flowers[j], el, o));
      // a hand: an opponent's keeps its tiles in the order they came (nobody can see which is which)
      const won = r && r.type !== "draw" && r.winner === p, els = p ? $$(".backs .tile", seat) : $$("#hand .tile"), h = { region: `hand${p}`, turn, over: !p, hand: !p && !won };
      if (won) {
        const left = [...pl.hand], put1 = (el) => { const k = byName.get(el.title); let i = el.classList.contains("won-tile") ? left.indexOf(r.tile) : left.findIndex((id) => id !== r.tile && kindOf(id) === k); if (i < 0) i = left.findIndex((id) => kindOf(id) === k); if (i >= 0) put(left.splice(i, 1)[0], el, { ...h, raised: el.classList.contains("won-tile") }); };
        els.filter((el) => el.classList.contains("won-tile")).forEach(put1); els.filter((el) => !el.classList.contains("won-tile")).forEach(put1);
      } else if (!p) els.forEach((el) => put(+el.dataset.id, el, h));
      else { const keep = rows[p].filter((id) => pl.hand.includes(id)); rows[p] = [...keep, ...pl.hand.filter((id) => !keep.includes(id))]; els.forEach((el, i) => put(rows[p][i], el, { ...h, up: false })); }
    }
    for (const el of $$("#discards > *")) {
      if (el.classList.contains("wall")) continue;
      const ids = el.dataset.tileId.split(" ").map(Number), face = el.matches(".tile") ? el : el.querySelector(".tile");
      for (const id of ids) put(id, face, { region: "pile", stack: ids, badge: el.querySelector(".dcount"), tilt: parseFloat(el.style.rotate) || 0 });
    }
    // the rest are in the wall: one tile on the table stands for all of it
    const wall = $("#discards .wall .tile"), last = s.wall.at(-1);
    if (wall) for (let id = 0; id < 144; id++) put(id, wall, { region: "wall", up: false, hidden: id !== last });
    return M;
  }

  /* where that is on the table, just now: straight under its spot on the screen, at its size */
  let rowBottom = 0, away = null, rects = new Map();
  const rectOf = (el) => { let r = rects.get(el); if (!r) rects.set(el, r = el.getBoundingClientRect()); return r; };
  function aim(t) {
    const s = t.spot, T = t.T, r = rectOf(s.el); if (!(T.ok = r.width > 0)) return T;
    const a = Math.abs(s.tilt || 0) * Math.PI / 180, w = s.turn % 180 ? r.height : s.tilt ? r.width / (Math.cos(a) + 1.5 * Math.sin(a)) : r.width;
    const lifted = s.hand ? clamp(rowBottom - r.bottom, 0, 60) : 0, px = r.left + r.width / 2, py = r.top + r.height / 2 - (away && s.over ? away() : 0);
    const size = w * D / (K * D * TW + w * TT), high = lifted / (K * SIDE), y = size * TT + high, k = (D - y) / (K * D);
    T.size = size; T.lifted = high > .01;
    T.pos.set((px - W / 2) * k, y - size * TT / 2, SIDE * D + (py - H / 2 - K * SIDE * D) * k);
    if (s.raised) T.pos.y += .5 * size;   // (the tile that won stands out of its row)
    T.rot.setFromAxisAngle(UP, -(s.turn + (s.tilt || 0)) * Math.PI / 180);
    if (!s.up || t.facedown) T.rot.multiply(FLIP);
    return T;
  }
  const nearerBack = (t, q) => { if (Math.abs(q.dot(t.rot)) < Math.abs(Q1.copy(q).multiply(HALF).dot(t.rot))) q.multiply(HALF); return q; }, Q1 = new THREE.Quaternion(), Q2 = new THREE.Quaternion();

  /* ── on their way ── */
  // how a tile is picked up and carried: up first, over, then dropped the last bit, with its weight
  const carry = (from, hop, dur, delay = 0, o = {}) => ({ how: "carry", t: -delay, dur, hop, p0: from.pos.clone(), q0: from.rot.clone(), s0: from.size, e: 0, ...o });
  const appear = (t, delay) => { t.pos.copy(t.T.pos); t.rot.copy(t.T.rot); t.size = .001; t.fly = carry(t, 0, 300, delay, { how: "arrive", to: t.spot.region, over: t.spot.over }); };
  function send(t, was, fresh) {
    const T = t.T, s = t.spot, from = was?.region;
    const d = Math.hypot(T.pos.x - t.pos.x, T.pos.z - t.pos.z) * K, same = Math.abs(T.rot.dot(t.rot)) > .9995 || (!s.up && Math.abs(Q1.copy(T.rot).multiply(HALF).dot(t.rot)) > .9995);
    if (REDUCED || !t.shown || (t.hidden && s.hidden)) { t.fly = null; return; }
    if (t.fly) {   // already on its way there: it finishes the one flight, steered if its spot has moved
      const f = t.fly; if (f.to === s.region) { const part = f.e / Math.max(.02, 1 - f.e); f.p0.x -= (T.pos.x - f.last.x) * Math.min(part, 8); f.p0.z -= (T.pos.z - f.last.z) * Math.min(part, 8); return; }
    } else if ((d < 1.5 || s.el.style.translate) && same && Math.abs(T.size - t.size) < .01) return;
    // drawn from the wall: it just appears in its place, growing into the gap made for it (and Undo puts it straight back). The wall only counts down
    if (s.region === "wall") { t.fly = null; return; }
    if (from === "wall") return appear(t, s.hand ? 90 : 0);
    const lane = t.i % 3, set = /^set|box/.test(s.region) && /^box|^hand|^pile/.test(from) ? s.order % 4 : 0, moved = from === s.region, to = { to: s.region, over: s.over || was?.over || s.region === "pile" || from === "pile" };
    if (moved && same && (Math.abs(T.pos.z - t.pos.z) * K < 3 || Math.abs(T.pos.x - t.pos.x) * K < 3)) t.fly = carry(t, 0, 300, 0, { how: "slide", to: s.region, over: was.over, stays: true });
    else if (moved) t.fly = carry(t, .34 + lane * .27, 440, 0, { ...to, over: s.over, stays: true });
    else if (s.region === "pile" || (s.region === "box" && from !== "hand0" && from !== "set0")) t.fly = toss(t, d, to, fresh);
    else t.fly = carry(t, .36 + set * .28, from === "box" ? 520 : clamp(300 + d * .42, 340, 620), 0, to);   // (a called set moves together, each tile clear of the next)
  }
  /* thrown: swung across and slapped down. The last part is a real landing (heap.js landings): on an edge, then flat */
  function toss(t, d, to, fresh) {
    const drop = drops[Math.floor(Math.random() * drops.length)], rise = clamp(150 + d * .28, 170, 330), badge = fresh && t.spot.badge;
    const f = carry(t, 0, rise + drop.rec.length * 1000 / 120, 0, { how: "toss", drop, rise, loud: Math.min(.7, .3 + d / 900), mine: fresh?.from === 0, ...to });
    if (badge) {   // another of a kind already out: the count goes up as it lands
      const now = badge.textContent, n = t.spot.stack.length - 1; f.landed = () => { if (!badge.isConnected) return; badge.textContent = now; badge.style.visibility = ""; badge.classList.remove("bump"); void badge.offsetWidth; badge.classList.add("bump"); };
      badge.classList.remove("bump"); if (n > 1) badge.textContent = `×${n}`; else badge.style.visibility = "hidden";
    }
    return f;
  }
  function fly(t, ms) {
    const f = t.fly, T = t.T; f.t += ms; (f.last ||= new THREE.Vector3()).copy(T.pos);
    if (f.t <= 0) return true;
    const k = Math.min(1, f.t / f.dur), to = t.spot && (!t.spot.up || t.facedown) ? nearerBack(t, Q2.copy(T.rot)) : Q2.copy(T.rot);
    if (f.how === "toss") {
      const n = f.drop.rec.length, i = (f.t - f.rise) / 1000 * 120, clear = f.drop.rec.findIndex((r) => r.y < TT * 1.62), land = f.rise + clear * 1000 / 120;
      const e = f.e = smoothOut(clamp((f.t - f.rise * .18) / (land - f.rise * .18))), g = f.drop.rec[clamp(Math.floor(i), 0, n - 1)], size = mix(f.s0, T.size, e);
      t.pos.lerpVectors(f.p0, T.pos, e);
      const high = T.pos.y - T.size * TT / 2, y = g.y * T.size + high;
      Q2.copy(T.rot).multiply(g.q);
      if (i < 0) { const u = f.t / f.rise; t.pos.y = mix(f.p0.y, y, 1 - (1 - u) * (1 - u)); t.rot.slerpQuaternions(f.q0, Q2, ease(clamp((u - .25) / .75))); } else { t.pos.y = y; t.rot.copy(Q2); }
      t.size = size * swell(t, high); f.near = i > clear;
      if (!f.hit && i >= f.drop.hit) { f.hit = true; clack(0, f.loud); if (f.mine) haptic(); f.landed?.(); }
    } else if (f.how === "arrive") { const e = f.e = smoothOut(k); t.size = Math.max(.001, T.size * e); t.pos.copy(T.pos); t.pos.y -= (T.size - t.size) * TT / 2; t.rot.copy(to); }
    else if (f.how === "slide") { const e = f.e = ease(k); t.pos.lerpVectors(f.p0, T.pos, e); t.rot.slerpQuaternions(f.q0, to, e); t.size = mix(f.s0, T.size, e); }
    else {
      const e = f.e = smooth(clamp(f.roll ? (k - .28) / .5 : (k - .2) / .6)), d = 1 - Math.min(1, (1 - k) / .22), s = mix(f.s0, T.size, e);
      t.pos.lerpVectors(f.p0, T.pos, e); t.pos.y += f.hop * Math.max(f.s0, T.size) * smooth(Math.min(1, k / .42)) * (1 - d * d);
      t.rot.copy(f.q0);
      // (turned over about its long side)
      if (f.roll) t.rot.slerp(Q1.copy(to).multiply(FLIP), e).multiply(Q1.setFromAxisAngle(LONG, Math.PI * e)); else t.rot.slerp(to, e);
      t.size = s * (f.hop ? swell(t, 0) : 1);
      if (f.sound && !f.hit && k > .94) { f.hit = true; clack(0, f.sound); }
    }
    if (k >= 1) { t.fly = null; f.landed && !f.hit && f.landed(); rest(t, ms); return true; }
    return true;
  }
  const smoothOut = (x) => 1 - (1 - x) ** 3, swell = (t, high) => 1 + .1 * Math.max(0, t.pos.y - high - t.T.size * TT / 2);   // (nearer your eye, so a little bigger)
  // at rest on its spot. One held up by a finger leans into the way it's going
  function rest(t, ms) {
    const T = t.T, vx = ms ? (T.pos.x - t.pos.x) / ms * 1000 : 0;
    t.sway = T.lifted ? mix(t.sway, clamp(vx * .05, -.4, .4), Math.min(1, ms / 70)) : Math.abs(t.sway) < .004 ? 0 : t.sway * Math.exp(-ms / 60);
    t.pos.copy(T.pos); t.rot.copy(T.rot); t.size = T.size;
    if (t.spot && !t.spot.up) t.rot.copy(T.rot);
    if (t.sway) t.rot.premultiply(Q1.setFromAxisAngle(LONG, -t.sway));
  }

  /* ── drawing: only while something moves ── */
  let mode = "live", dirty = false, first = true, fresh = [], heap = null, map = { k: 1, x: 0, z: 0 }, tweens = [], last = 0, idle = 0;
  function sync() {
    dirty = false;
    const M = read(); if (!M) return;
    if (lang !== getLang()) { lang = getLang(); faceSheet().then((c) => { tex.dispose(); tex.image = c; tex.needsUpdate = true; seen[0] = seen[1] = null; wake(); }); }
    // another player's hand is turned up where it lies: nobody's seen which tile is which, so they needn't change places first
    for (let p = 1; p < 4; p++) {
      const up = [...M].filter(([, s]) => s.region === `hand${p}` && s.up).map(([id]) => byId.get(id)); if (first || !up.length) continue;
      const hid = up.filter((t) => t.spot?.region === `hand${p}` && !t.spot.up), ids = hid.map((t) => t.id), along = (t) => (p === 2 ? t.pos.x : t.pos.z);
      hid.sort((a, b) => along(a) - along(b)).forEach((t, i) => setId(t, ids[i]));
    }
    for (const t of tiles) {
      const s = M.get(t.id), was = t.spot;
      if (!s) { t.spot = t.fly = null; t.shown = false; continue; }
      if (s.from !== undefined && !t.shown) { const o = byId.get(s.from); t.pos.copy(o.pos); t.rot.copy(o.rot); t.size = o.size; }
      t.spot = s; aim(t);
      if (first || !was || !t.T.ok) { t.fly = null; t.shown = true; if (s.grow !== undefined && !was && !first && !REDUCED) appear(t, s.grow); } else send(t, was, fresh.find((f) => f.id === t.id));
      t.shown = true;
    }
    first = false; fresh = [];
  }
  const M4 = new THREE.Matrix4(), sc = new THREE.Vector3(), ax = new THREE.Vector3();
  const layers = [0, 1].map(() => ({ tile: new Float32Array(N * 16), dark: new Float32Array(N * 16) }));
  function place() {
    // of several of a kind lying in one place, only the last to land shows
    const tops = new Map();
    for (const t of tiles) { const s = t.spot; if (s?.stack?.length > 1 && (!t.fly || t.fly.near || t.fly.stays)) { const i = s.stack.indexOf(t.id); if (i >= (tops.get(s.el) ?? -1)) tops.set(s.el, i); } }
    for (const t of tiles) {
      const s = t.spot, f = t.fly;
      let show = t.shown && (t.heap !== null || !!f || !!s && t.T.ok);
      t.hidden = (!f || f.stays) && t.heap === null && !!s && (!!s.hidden || (s.stack?.length > 1 && s.stack.indexOf(t.id) !== tops.get(s.el)));
      if (t.hidden) show = false;
      const on = t.heap !== null || (f ? f.over ?? s?.over : s?.over) ? 1 : 0;
      M4.compose(t.pos, t.rot, sc.setScalar(show ? t.size : 0)); M4.toArray(layers[on].tile, t.i * 16);
      ax.copy(LONG).applyQuaternion(t.rot);
      const lies = Math.abs(1 - 2 * (t.rot.x * t.rot.x + t.rot.z * t.rot.z)), c = show && lies > .9 ? clamp(1 - (t.pos.y / t.size - TT / 2) / .16) * t.size : 0;
      M4.compose(V.set(t.pos.x, .002, t.pos.z), Q1.setFromAxisAngle(UP, Math.atan2(ax.x, ax.z)), sc.set(c, 1, c)); M4.toArray(layers[on].dark, t.i * 16);
      layers[1 - on].tile.fill(0, t.i * 16, t.i * 16 + 16); layers[1 - on].dark.fill(0, t.i * 16, t.i * 16 + 16);
    }
  }
  const alike = (a, b) => { for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 2e-4) return false; return true; };
  function show(n) {
    bodies.instanceMatrix.array.set(layers[n].tile); contacts.instanceMatrix.array.set(layers[n].dark);
    bodies.instanceMatrix.needsUpdate = contacts.instanceMatrix.needsUpdate = true;
    stuff.U.uSun.value.copy(sun.position).sub(sun.target.position).normalize();
    renderer.render(scene, camera); seen[n] = layers[n].tile.slice();
  }
  const meter = Q.has("fps") && document.body.appendChild(Object.assign(document.createElement("div"), { style: "position:fixed;top:60px;left:8px;z-index:99;padding:4px 8px;border-radius:10px;background:#222c;color:#fff;font:600 12px system-ui" }));
  const marks = [];
  function step(ms) {
    rects = new Map(); layout();
    for (const w of tweens) { w.t += ms; w.f(ease(Math.min(1, w.t / w.ms))); } if (tweens.length) { tweens = tweens.filter((w) => w.t < w.ms); layout(); }
    if (mode === "live" && dirty) sync();
    rowBottom = Math.max(0, ...$$("#hand .tile").map((el) => rectOf(el).bottom));
    heap?.step(Math.min(.05, ms / 1000));
    for (const t of tiles) {
      if (t.heap !== null) {
        const b = heap.tiles[t.heap].body, p = b.translation(), q = b.rotation();
        t.T.pos.set(map.x + p.x * map.k, p.y * map.k, map.z + p.z * map.k); t.T.rot.set(q.x, q.y, q.z, q.w); t.T.size = map.k; t.T.ok = true;
        if (t.fly) fly(t, ms); else { t.pos.copy(t.T.pos); t.rot.copy(t.T.rot); t.size = map.k; t.shown = heap.tiles[t.heap].shown; }
      } else if (t.spot && mode !== "hold") { aim(t); if (t.fly) fly(t, ms); else if (t.T.ok) rest(t, ms); }
    }
    place();
  }
  function frame(now) {
    raf = 0; if (gone || byHand) return;
    try {
      const ms = last ? Math.min(1000, now - last) : 16, t0 = performance.now(); last = now;
      step(ms);
      const a = !seen[0] || !alike(seen[0], layers[0].tile), b = a || !seen[1] || !alike(seen[1], layers[1].tile);
      if (a) { show(0); flatten.clearRect(0, 0, under.width, under.height); flatten.drawImage(over, 0, 0); }
      if (b) show(1);
      const busy = b || tweens.length || tiles.some((t) => t.fly) || (heap && heap.phase !== "still");
      pace(ms, busy);
      if (meter) { marks.push([now, performance.now() - t0]); while (now - marks[0][0] > 1000) marks.shift(); meter.textContent = busy ? `${marks.length} fps · ${(marks.reduce((x, m) => x + m[1], 0) / marks.length).toFixed(1)} ms` : "at rest"; }
      idle = busy ? 0 : idle + ms;
      if (idle < 450) next.port2.postMessage(0); else { last = 0; if (fine < 1) { fine = 1; layout(); show(0); flatten.clearRect(0, 0, under.width, under.height); flatten.drawImage(over, 0, 0); show(1); } }
    } catch (e) { console.error(e); stop(); }
  }
  // (asked for after everything else has had its turn, so the page's own moves are already made when the tiles follow them)
  const next = new MessageChannel(); next.port1.onmessage = () => { if (!raf && !gone) raf = requestAnimationFrame(frame); };
  // frames coming slowly, for a while: fewer dots while things move (sharp again at rest)
  let slow = 0, coarse = 1;
  function pace(ms, busy) { if (!busy || ms > 250 || document.hidden) return; slow = Math.max(0, slow + (ms > 28 ? 1 : -1)); if (slow > 24 && fine === 1) { slow = 0; fine = coarse = .7; } }
  function wake() { idle = 0; if (!raf && !gone) { if (!last) fine = coarse; raf = requestAnimationFrame(frame); } }
  for (const e of ["pointerdown", "pointermove", "pointerup", "transitionrun", "scroll", "resize", "keydown", "visibilitychange"]) addEventListener(e, wake, { capture: true, passive: true, signal: watch.signal });

  /* ── the shuffle and the deal ── */
  const tween = (ms, f) => new Promise((ok) => { tweens.push({ t: 0, ms, f: (e) => { f(e); if (e >= 1) ok(); } }); wake(); setTimeout(ok, ms + 1500); });
  const until = async (yes, most) => { for (const t0 = performance.now(); !yes() && performance.now() - t0 < most;) { if (gone) throw new Error("3D stopped"); wake(); await wait(30); } if (gone) throw new Error("3D stopped"); };
  const landed = () => until(() => !tiles.some((t) => t.fly), 6000);
  // the heap in the middle of the screen, as big as fits
  const middle = ({ X, Z }) => { const k = Math.min(W * (W < 760 ? .53 : .42) / X, H * (W < 760 ? .38 : .25) / Z) / K; return { k, x: 0, z: -.065 * H / K }; };
  const view = () => { const [x0, z0] = onGround(0, 0), [x1] = onGround(W, 0), [, z1] = onGround(W, H); return { x0: (x0 - map.x) / map.k, x1: (x1 - map.x) / map.k, z0: (z0 - map.z) / map.k, z1: (z1 - map.z) / map.k }; };

  /* dealt as at a table: four at a time to each player in turn, three times round, then the last ones; the rest go to the wall */
  async function dealOut(startNew, hooks) {
    startNew(); $("#bubble").hidden = true;   // (anything the coach was still saying is about the last game)
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    away = hooks.sheetShift || null; rects = new Map(); layout();
    const M = read(), { state: s } = game(), lists = [0, 1, 2, 3].map((p) => [...M].filter(([, o]) => o.region === `hand${p}` || o.region === `set${p}`).map(([id]) => id));
    const groups = [];
    for (let round = 0; round < 3; round++) for (let i = 0; i < 4; i++) groups.push(lists[(s.dealer + i) % 4].splice(0, 4));
    for (let i = 0; i < 4; i++) groups.push(lists[(s.dealer + i) % 4].splice(0));
    const pool = new Set(tiles.filter((t) => t.heap !== null)), spare = tiles.filter((t) => t.heap === null && t.i < 144), took = new Map();
    const far = (t, x, z) => Math.hypot(t.pos.x - x, t.pos.z - z);
    groups.forEach((ids, n) => {
      if (!ids.length) return;
      const o = M.get(ids[0]), r = rectOf(o.el), x = (r.left - W / 2) / K, z = (r.top - H / 2) / K;
      let at = null;
      for (const id of ids) {   // (a handful lying together, on that player's side)
        const t = [...pool].reduce((b, c) => { const d = at ? far(c, at.pos.x, at.pos.z) : far(c, x, z); return d < b[1] ? [c, d] : b; }, [null, 1e9])[0];
        at ||= t; pool.delete(t); took.set(t, [id, n]);
      }
    });
    const rest = [...Array(144).keys()].filter((id) => ![...took.values()].some(([x]) => x === id)), others = [...pool, ...spare];
    byId = new Map(); for (const [t, [id]] of took) setId(t, id); others.forEach((t, i) => setId(t, rest[i])); tiles.slice(144).forEach((t) => setId(t, t.id));
    const queue = others.filter((t) => t.heap !== null), wall = M.get(s.wall.at(-1)), wr = wall ? rectOf(wall.el) : { left: 0, top: 0 };
    queue.sort((a, b) => far(a, (wr.left - W / 2) / K, (wr.top - H / 2) / K) - far(b, (wr.left - W / 2) / K, (wr.top - H / 2) / K));
    for (const t of tiles.slice(0, 144)) {
      const g = took.get(t), inHeap = t.heap !== null; t.heap = null; t.spot = M.get(t.id); t.facedown = !!g; t.shown = inHeap; aim(t);
      if (!inHeap) continue;
      const d = Math.hypot(t.T.pos.x - t.pos.x, t.T.pos.z - t.pos.z) * K;
      t.fly = g ? carry(t, .4 + (t.i % 3) * .3, clamp(420 + d * .2, 440, 600), g[1] * 115 + (t.i % 4) * 12, { to: t.spot.region, over: true, sound: .22 })
        : carry(t, .12 + (t.i % 3) * .24, 420, 1250 + queue.indexOf(t) * 10, { to: "wall", over: true });   // (swept up into the wall, the nearest first)
    }
    first = true; mode = "deal"; wake();
    await landed();
    if (hooks.afterLand) await hooks.afterLand();   // (phones: the sheet comes up under your tiles)
    // your tiles are turned up, one after another
    let n = 0;
    for (const t of tiles.filter((t) => t.facedown && t.spot?.over && t.spot.up).sort((a, b) => a.pos.x - b.pos.x)) { t.facedown = false; aim(t); t.fly = carry(t, .3 + (n % 2) * .42, 500, n * 28, { to: t.spot.region, over: true, sound: .26, roll: true }); n++; }
    for (const t of tiles) t.facedown = false;
    await landed();
  }
  async function play(startNew, hooks, before) {
    let started = false; const begin = () => { started = true; startNew(); };
    const body = document.body;
    try { await before(); await dealOut(begin, hooks); }
    catch (e) {   // (3D went away in the middle: the game goes on without it)
      console.error(e); if (!gone) stop();
      if (!started) begin();
      $("#sheet")?.classList.contains("away") && hooks.afterLand && await hooks.afterLand();
    }
    heap?.free(); heap = null; away = null; mode = "live"; dirty = true; tiles.forEach((t) => { t.heap = null; t.facedown = false; });
    body.classList.remove("landing", "dealing-hide", "table-ready"); body.classList.add("undealing"); body.classList.remove("dealing");
    setTimeout(() => body.classList.remove("undealing"), 450); wake();
  }

  /* New game: the buttons and labels fade, every tile is gathered into a heap face down, and hands mix it */
  function deal(startNew, hooks = {}) {
    if (REDUCED) { startNew(); return Promise.resolve(); }
    return play(startNew, hooks, async () => {
      if (dirty) { layout(); sync(); }
      mode = "hold"; document.body.classList.add("dealing"); for (const t of tiles.slice(144)) { t.shown = false; t.spot = t.fly = null; }
      const tucked = hooks.beforePile?.(); await wait(140);
      lean = 0; layout(); const { L, X, Z } = loose(); map = middle(spread);
      heap = makeHeap(THREE, RAPIER, { L, X, Z, view, quick: true });
      const free = new Set(L.keys()), out = tiles.slice(0, 144).filter((t) => t.shown && !t.hidden), inWall = tiles.slice(0, 144).filter((t) => !out.includes(t));
      const send1 = (t, i) => { free.delete(i); t.heap = i; };
      for (const t of shuffled(out)) {
        let b = -1, bd = 1e9; for (const i of free) { const d = Math.hypot(map.x + L[i].x * map.k - t.pos.x, map.z + L[i].z * map.k - t.pos.z); if (d < bd) { bd = d; b = i; } }
        if (b < 0) { t.shown = false; continue; }
        send1(t, b); t.fly = carry(t, .3 + (t.i % 4) * .27, 620, Math.random() * 260, { over: true });
      }
      // the wall's tiles are pushed in from past the edges of the screen
      for (const i of [...free]) {
        const t = inWall.pop(); if (!t) break; send1(t, i);
        const x = L[i].x * map.k, z = L[i].z * map.k, a = Math.atan2(z, x), r = Math.hypot(W, H) / 2 / K + .8; t.shown = true; t.size = map.k;
        t.pos.set(Math.cos(a) * r, map.k * TT / 2, Math.sin(a) * r); t.rot.setFromAxisAngle(UP, L[i].yaw).multiply(FLIP);
        t.fly = carry(t, .3 + (t.i % 4) * .27, 700, 120 + Math.random() * 320, { over: true });
      }
      shuffleRattle(1.05, 50); wake();
      await Promise.all([landed(), tucked]);
      heap.startMixing(); shuffleRattle(1.3, 40);
      await wait(1500); heap.stop();
    });
  }

  /* The starting screen: the tiles are spilled from overhead, turned over and mixed, until you press Start new game */
  function intro(startNew, hooks = {}) {
    const body = document.body; body.classList.add("dealing", "landing");
    const page = document.createElement("div"); page.className = "deal-layer"; page.style.zIndex = 30;
    page.innerHTML = '<h1 class="landing-title">Mahjong Coach</h1><button type="button" class="btn deal-start">Start new game</button>';
    body.append(page);
    const title = page.firstChild, btn = page.lastChild, pressed = new Promise((ok) => btn.addEventListener("click", ok, { once: true }));
    return play(startNew, hooks, async () => {
      mode = "hold"; hooks.beforePile?.();
      await Promise.race([document.fonts.load('200px "Instrument Serif"'), wait(1500)]).catch(() => {});
      layout(); const { L, X, Z } = loose(), edge = () => title.getBoundingClientRect().top;
      const set = () => { pivot = [0, (edge() - H / 2) / K]; map = { k: W < 760 ? 1.62 : clamp(W / 1440, .62, 1.2) * 1.95, x: 0, z: 0 }; map.z = pivot[1] - Z * map.k; };
      layout(); lean = 1; set(); layout();
      const onS = (x, z, y = 0) => onScreen(map.x + x * map.k, y * map.k, map.z + z * map.k);
      heap = makeHeap(THREE, RAPIER, { L, X, Z, thrown: !REDUCED, view,
        seen: (x, z) => { const [px, py] = onS(x, z); return px > -90 && px < W + 90 && py > -140; },
        high: (x, z) => { const top = .88 * camera.position.y / map.k; let y = 1.5; while (y < top && onS(x, z, y)[1] > -130) y += .25; return y; } });
      const mixed = shuffled([...Array(TILES).keys()]);   // (a fair mix, the first ones down near you)
      mixed.forEach((id, i) => { setId(tiles[i], id); tiles[i].heap = i; });
      wake();
      const resize = () => { if (lean === 1) { W = document.documentElement.clientWidth; H = innerHeight; set(); wake(); } }; addEventListener("resize", resize);
      await Promise.race([pressed, (async () => { while (!gone) await wait(200); })()]); removeEventListener("resize", resize);
      if (gone) { page.remove(); throw new Error("3D stopped"); }
      for (const el of [btn, title]) el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, fill: "forwards" });
      heap.hurry(); body.classList.remove("landing");
      const from = { ...map }, to = middle(spread);
      await Promise.all([tween(1100, (e) => { lean = 1 - e; map = { k: mix(from.k, to.k, e), x: mix(from.x, to.x, e), z: mix(from.z, to.z, e) }; }), REDUCED ? null : until(() => heap.phase === "mix", 3000)]);
      page.remove(); heap.stop();
    });
  }

  if (Q.has("debug")) window.__t3d = { tiles, read, renderer, get heap() { return heap; }, get mode() { return mode; }, get map() { return map; }, camera, stop, drops, THREE,
    // (time stepped by hand, to look at the motion frame by frame)
    tick(ms) { byHand = true; step(ms); show(0); flatten.clearRect(0, 0, under.width, under.height); flatten.drawImage(over, 0, 0); show(1); }, run() { byHand = false; last = 0; wake(); } };
  /* the page has been drawn again. When another player calls a set, you see it laid down at their side first; then the message says so */
  function drawn(list = []) {
    const a = game()?.announce || null;
    if (a !== told) {
      told = a; clearTimeout(calling); calling = a && !REDUCED ? setTimeout(() => { calling = null; document.body.classList.remove("calling"); dirty = true; wake(); }, 1100) : null;
      document.body.classList.toggle("calling", !!calling);
    }
    fresh.push(...list); dirty = true; wake();
  }
  return { deal, intro, drawn };
}
