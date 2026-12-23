/* ("ask" start screen: js/start-table.js) The pretend game drawn with the game's own solid tiles: the same shape,
   the same milky jade material, the same pictures and the same room light as js/tiles3d.js. Only the view is its own:
   from a chair at the table, in perspective, with the walls two high and everyone's hand standing up, so it still
   looks unlike the real game (seen from above) that follows. It plays the same 21-second loop as the page's bubble,
   dot and tap (it reads its time from them), and the Coach's tile is drawn the same way, where the page holds her
   place. Resolves to { stop } once it's drawing; throws if 3D can't start (the page then keeps its own drawn table). */
import { PICK, tileMaterial, artMaterial, shadowOf } from "./tile-look3d.js";
import { COLS, ROWS, image, faceSheet, roomLight } from "./tile-kit3d.js";

const T = 21;
const TW = 0.3, TL = 0.45, TT = 0.235;   // a tile, as in the game
const MAX = 160, RAD = Math.PI / 180;

export async function table3d({ stage, coach, clock, fig }) {
  const [THREE, { RoundedBoxGeometry }, sheet, room, figImg] = await Promise.all([
    import("three"), import("three/addons/geometries/RoundedBoxGeometry.js"), faceSheet(), image("js/lib/room.png"), image(fig)]);
  const canvas = document.createElement("canvas");
  canvas.className = "st-gl"; canvas.setAttribute("aria-hidden", "true");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setClearColor(0, 0); renderer.toneMapping = THREE.NeutralToneMapping; renderer.autoClear = false;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.VSMShadowMap;
  const env = roomLight(THREE, room);

  /* ── the table ── */
  const scene = new THREE.Scene();
  scene.environment = env; scene.environmentIntensity = 0.38;
  scene.add(new THREE.HemisphereLight("#ffffff", "#b5b0a4", 1.35));
  const sun = new THREE.DirectionalLight("#ffffff", 2.1);   // from the top left, as in the game
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 2.6; sun.shadow.blurSamples = 8; sun.shadow.bias = -0.0004;
  sun.position.set(-3.2, 9, 0.6);
  Object.assign(sun.shadow.camera, { left: -4.5, right: 4.5, top: 4.5, bottom: -4.5, near: 0.5, far: 30 });
  scene.add(sun, sun.target);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ ...shadowOf(THREE, PICK), depthWrite: false }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);

  const stuff = tileMaterial(THREE, { TW, TT, TL, sun: new THREE.Vector3(0, 1, 0) }); stuff.set(PICK);
  const tex = new THREE.CanvasTexture(sheet); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const art = artMaterial(THREE, { tex, COLS, ROWS, U: stuff.U });
  function set(into, mat, max, fw = TW * 0.86, fl = fw * 4 / 3) {
    const body = new RoundedBoxGeometry(TW, TT, TL, 3, 0.022);
    body.setAttribute("tone", new THREE.InstancedBufferAttribute(new Float32Array(max), 1));
    const seeds = new THREE.InstancedBufferAttribute(new Float32Array(max), 1); body.setAttribute("seed", seeds);
    const bodies = new THREE.InstancedMesh(body, stuff.mat, max); bodies.castShadow = true; bodies.frustumCulled = false;
    const face = new THREE.PlaneGeometry(fw, fl); face.rotateX(-Math.PI / 2); face.translate(0, TT / 2 + 0.0015, 0);
    const cells = new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2); face.setAttribute("cell", cells);
    const faces = new THREE.InstancedMesh(face, mat, max); faces.instanceMatrix = bodies.instanceMatrix; faces.frustumCulled = false; faces.renderOrder = 2;
    into.add(bodies, faces);
    return { bodies, faces, cells, seeds };
  }
  const tiles = set(scene, art, MAX);

  /* ── where everything is, and when ── */
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const Qx = (d) => new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), d * RAD);
  const Qy = (d) => new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), d * RAD);
  const FLIP = new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), Math.PI);
  // lying on the table (yaw: which way its top points; level 1 is on top of another), or standing up, leaning back
  const lie = (x, z, yaw = 0, level = 0, down = false) => ({ p: V(x, TT / 2 + level * (TT + 0.003), z), q: down ? Qy(yaw).multiply(FLIP) : Qy(yaw) });
  const stand = (x, z, yaw, lean = 90, up = 0) => ({ p: V(x, TL / 2 * Math.sin(lean * RAD) + TT / 2 * Math.cos(lean * RAD) + up, z), q: Qy(yaw).multiply(Qx(lean)) });
  const list = [];
  // a tile: its picture, and where it is: [time it gets there, place, shown, how long the move takes, how high it arcs]
  const track = (k, steps) => list.push({ k, seed: Math.random(), steps: steps.map(([t, pl, show = true, d = 0.6, arc = 0]) => ({ t, ...pl, show, d, arc })) });

  const G = TW + 0.012, HAND = 2.75, WALL = 1.5;
  const along = (i, n) => (i - (n - 1) / 2) * G;
  // the others' hands, standing with their faces to them (you see their backs); across, left, right
  const SIDE = 2.4, seats = [[0, -HAND, 180], [-SIDE, 0, -90], [SIDE, 0, 90]];   // (the side seats a little in: on a phone their near ends would be off the page)
  for (const [sx, sz, yaw] of seats) for (let i = 0; i < 13; i++) {
    const a = along(i, 13);
    track(1, [[0, stand(sx ? sx : a, sx ? a : sz, yaw)]]);
  }
  // the walls, two high, face down, as they are once the hands have been dealt: going round the table (left wall from
  // your end to the far end, then the far wall left to right, then the right wall), the deal took a run of stacks from
  // the break in the left wall, so the left wall is cut short and the far wall is mostly gone. Every draw in the loop
  // comes from the end of that gap, top tile first, so it eats on into the far wall and round the corner
  const DEALT = new Set(["2:5", "2:6", "2:7", "1:0", "1:1", "1:2", "1:3", "1:4", "1:5"]);
  const NEXT = [[1, 6, 1], [1, 6, 0], [1, 7, 1], [1, 7, 0], [3, 0, 1], [3, 0, 0], [3, 1, 1], [3, 1, 0]];   // (side, stack, level), in turn
  const drawn = new Set(NEXT.map((n) => n.join(":")));
  const wallAt = (side, j, level) => {
    const a = (j - 3.5) * (TW + 0.006);
    return side === 0 ? lie(a, WALL, 0, level, true) : side === 1 ? lie(a, -WALL, 0, level, true) : side === 2 ? lie(-WALL, -a, 90, level, true) : lie(WALL, a, 90, level, true);
  };
  for (let side = 0; side < 4; side++) for (let j = 0; j < 8; j++) for (const level of [0, 1]) {
    if (DEALT.has(`${side}:${j}`) || drawn.has(`${side}:${j}:${level}`)) continue;
    track(0, [[0, wallAt(side, j, level)]]);
  }
  // your hand: 13 standing, leaning back towards you, and a gap for the tile you draw
  const ME = 2.95, LEAN = 74, slot = (s) => along(s, 14) + (s === 13 ? 0.08 : 0);
  const mine = (s, up = 0) => stand(slot(s), ME, 0, LEAN, up);
  const HANDK = [1, 2, 3, 10, 11, 12, 13, 13, 24, 25, 31, 31, 30];
  const LIFT = 0.1;
  HANDK.forEach((k, i) => {
    if (i <= 8) return track(k, [[0, mine(i)]]);
    // the 8 Bamboo: you think about it
    if (i === 9) return track(k, [[0, mine(9)], [6.9, mine(9, LIFT), true, 0.3], [7.6, mine(9), true, 0.3]]);
    // the Red dragons: move along when the North wind goes
    if (i === 10 || i === 11) return track(k, [[0, mine(i)], [12.9, mine(i + 1), true, 0.5]]);
    // the North wind: you think about it too, then (once you've asked her) you pick it and throw it
    track(k, [[0, mine(12)], [8.0, mine(12, LIFT), true, 0.3], [8.7, mine(12), true, 0.3], [11.2, mine(12, LIFT * 1.3), true, 0.4], [12.3, lie(-0.45, 0.62), true, 0.6, 0.35]]);
  });
  // your draws, from the wall: the 9 Bamboo at 5.6 (it slots in when the North wind goes); the 1 Character at 17.5, thrown at 18.3
  const fromWall = (n) => wallAt(...NEXT[n]);
  track(26, [[0, fromWall(3)], [5.6, mine(13), true, 0.6, 0.3], [12.9, mine(10), true, 0.5, 0.12]]);
  track(0, [[0, fromWall(7)], [17.5, mine(13), true, 0.6, 0.3], [18.3, lie(-0.05, 0.62), true, 0.6, 0.35]]);
  // their throws: each comes out of their hand and lands in front of them, face up, the right way up for them
  const from = (s) => { const [x, z, yaw] = seats[s]; return { ...stand(x * 0.92, z * 0.92, yaw, 90, 0.2) }; };
  // (each takes a tile from the wall first: it flies to the end of their hand and goes in among the others)
  const end = (s) => { const [x, z, yaw] = seats[s], a = along(13.4, 13); return stand(x ? x : a * (s ? 1 : -1), x ? a * (s === 1 ? 1 : -1) : z, yaw); };
  // (w: which of the wall's next tiles they take; yours are the 4th and 8th, above)
  const thrown = (k, s, x, z, t, w) => {
    track(1, [[0, fromWall(w)], [t - 0.75, end(s), false, 0.6, 0.3]]);
    track(k, [[0, from(s), false], [t, lie(x, z, seats[s][2]), true, 0.7, 0.45]]);
  };
  thrown(27, 2, 0.92, -0.45, 1.4, 0);    // right: East wind
  thrown(31, 0, -0.3, -0.9, 2.8, 1);     // across: Red dragon
  thrown(9, 1, -0.92, -0.1, 4.2, 2);     // left: 1 Circle
  thrown(16, 2, 0.92, 0.0, 13.6, 4);     // right: 8 Circles
  thrown(28, 0, 0.12, -0.9, 14.8, 5);    // across: South wind
  thrown(20, 1, -0.92, 0.3, 16.0, 6);    // left: 3 Bamboo

  const P = new THREE.Vector3(), Q = new THREE.Quaternion(), M = new THREE.Matrix4(), ONE = new THREE.Vector3(1, 1, 1);
  const ease = (u) => u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2;
  function poseAt(steps, t) {
    let a = steps[0];
    for (let i = 1; i < steps.length; i++) {
      const b = steps[i], t0 = b.t - b.d;
      if (t < t0) break;
      if (t < b.t) {
        const u = ease((t - t0) / b.d);
        P.lerpVectors(a.p, b.p, u); P.y += Math.sin(Math.PI * u) * b.arc; Q.slerpQuaternions(a.q, b.q, u);
        return a.show || b.show;
      }
      a = b;
    }
    P.copy(a.p); Q.copy(a.q);
    return a.show;
  }
  function placeTiles(t) {
    let n = 0;
    for (const o of list) {
      if (!poseAt(o.steps, t) || n >= MAX) continue;
      tiles.bodies.setMatrixAt(n, M.compose(P, Q, ONE));
      tiles.seeds.setX(n, o.seed);
      tiles.cells.setXY(n, o.k % COLS, ROWS - 1 - Math.floor(o.k / COLS));
      n++;
    }
    tiles.bodies.count = tiles.faces.count = n;
    tiles.bodies.instanceMatrix.needsUpdate = true; tiles.cells.needsUpdate = true; tiles.seeds.needsUpdate = true;
  }

  /* ── the Coach's tile: her picture painted into a tile as the game paints her, a little in from its edges and fading
     out towards them ── */
  const herScene = new THREE.Scene();
  herScene.environment = env; herScene.environmentIntensity = 0.38;
  herScene.add(new THREE.HemisphereLight("#ffffff", "#b5b0a4", 1.35));
  const herSun = new THREE.DirectionalLight("#ffffff", 2.1); herSun.position.set(-3.2, 9, 3); herScene.add(herSun);
  const cc = Object.assign(document.createElement("canvas"), { width: 256, height: 384 }), cg = cc.getContext("2d");
  {
    const w = cc.width, h = cc.height, IN = 0.88;
    cg.fillStyle = "#fff"; cg.fillRect(0, 0, w, h);
    // (cropped to her as her tile shows her in the game: the picture 1.7 times the tile's width, centred, from a little above)
    const iw = w * IN * 1.7, ih = iw * figImg.naturalHeight / figImg.naturalWidth;
    cg.drawImage(figImg, w * (1 - IN) / 2 - w * IN * 0.35, h * (1 - IN) / 2 - h * IN * 0.2333, iw, ih);
    const fade = (x0, y0, x1, y1) => { const g = cg.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, "#fff"); g.addColorStop(.3, "#fff"); g.addColorStop(1, "rgba(255,255,255,0)"); cg.fillStyle = g; cg.fillRect(0, 0, w, h); };
    const m = w * .15; fade(0, 0, m, 0); fade(w, 0, w - m, 0); fade(0, 0, 0, m); fade(0, h, 0, h - m);
  }
  const coachTex = new THREE.CanvasTexture(cc); coachTex.colorSpace = THREE.SRGBColorSpace; coachTex.anisotropy = 4;
  const coachArt = artMaterial(THREE, { tex: coachTex, COLS: 1, ROWS: 1, U: stuff.U });
  coachArt.customProgramCacheKey = () => "st-coach-art";
  const herTile = set(herScene, coachArt, 1, TW, TL);
  herTile.bodies.setMatrixAt(0, M.compose(V(0, 0, 0), Qy(-20).multiply(Qx(78)), ONE));
  herTile.seeds.setX(0, 0.37); herTile.cells.setXY(0, 0, 0);
  herTile.bodies.count = herTile.faces.count = 1;
  const MARGIN = 0.35, herCam = new THREE.PerspectiveCamera(18, 1, 0.1, 100);
  herCam.position.set(0, 0, TL * (1 + 2 * MARGIN) / 2 / Math.tan(9 * RAD)); herCam.lookAt(0, 0, 0);

  await renderer.compileAsync(scene, camera);
  await renderer.compileAsync(herScene, herCam);
  stage.before(canvas);

  /* ── each frame ── */
  let raf = 0, size = "";
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  function frame() {
    raf = requestAnimationFrame(frame);
    draw();
  }
  function draw() {
    const W = innerWidth, H = innerHeight, dpr = Math.min(devicePixelRatio, 2);
    if (size !== (size = `${W},${H},${dpr}`)) { renderer.setPixelRatio(dpr); renderer.setSize(W, H, false); Object.assign(canvas.style, { width: `${W}px`, height: `${H}px` }); }
    const ms = clock();
    const t = reduced || ms == null ? 10 : (ms / 1000) % T;
    // (the loop starts again behind a quick fade)
    const loop = t > T - 0.6 ? (T - t) / 0.6 : t < 0.4 ? t / 0.4 : 1;
    canvas.style.opacity = String(loop * +getComputedStyle(stage).opacity);
    placeTiles(t);
    renderer.setScissorTest(false); renderer.setViewport(0, 0, W, H); renderer.clear();
    renderer.setScissorTest(true);
    const view = (r, cam, sc, grow = 0) => {
      const x = r.left - r.width * grow, y = r.top - r.height * grow, w = r.width * (1 + 2 * grow), h = r.height * (1 + 2 * grow);
      if (w < 2 || h < 2) return;
      renderer.setViewport(x, H - y - h, w, h); renderer.setScissor(x, H - y - h, w, h);
      cam.aspect = w / h; cam.updateProjectionMatrix();
      renderer.render(sc, cam);
    };
    // the table, seen from your chair, framed to the page's box for it but drawn on the whole page (so nothing at the
    // box's edges is cut off)
    const r = stage.getBoundingClientRect();
    if (r.width > 2 && r.height > 2) {
      camera.position.set(0, 5.4, 6.9); camera.lookAt(0, 0, 0.5);
      camera.fov = 2 * Math.atan(Math.tan(17 * RAD) * Math.max(1, (W >= 761 ? 1.18 : 1.36) / (r.width / r.height))   /* (wider on phones, to fit the side hands) */) / RAD;
      camera.aspect = r.width / r.height; camera.setViewOffset(r.width, r.height, -r.left, -r.top, W, H);
      renderer.setViewport(0, 0, W, H); renderer.setScissor(0, 0, W, H); renderer.render(scene, camera);
    }
    if (coach.isConnected) view(coach.getBoundingClientRect(), herCam, herScene, MARGIN);
  }
  if (reduced) draw(); else frame();
  return {
    draw,
    stop() { cancelAnimationFrame(raf); canvas.remove(); renderer.dispose(); },
  };
}
