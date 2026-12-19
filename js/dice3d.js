/* Three dice thrown across the table in 3D, for the start screen that rolls for who deals first (?start=dice).
   As in Mahjong Setup (its js/table3d.js): each throw is a real physics throw (Rapier), worked out ahead a few times
   over so the dice end up lying flat in the middle of the screen, then played back with Three.js, a knock heard each
   time a die hits the table or another die. The numbers they show are the ones they land on.
   The table is the page itself: the canvas is see-through, with only the dice and their shadows drawn on it. */
import { die as dieSound } from "./sound.js";

const DS = 0.5;   // a die's size (the table's units)
const PX = 88;    // screen px to the table's unit: a die about 44px across (it was 110, the user wanted them .8x)
// each number's side of a die, as a direction in the die's own frame (the order of the faces RoundedBoxGeometry draws)
const AX6 = { 1: [1, 0, 0], 6: [-1, 0, 0], 2: [0, 1, 0], 5: [0, -1, 0], 3: [0, 0, 1], 4: [0, 0, -1] };
const G = 62;     // gravity, strong for the dice's size, so they fall and settle like real ones on a table

/* Sets up the canvas in `parent` and loads Three.js and Rapier. Resolves to { throwFrom(seat), clear(), dispose() },
   or null if 3D can't run here (the start screen then rolls without showing the dice). */
export async function createDice(parent, spot = () => ({ x: innerWidth / 2, y: innerHeight / 2 })) {   // spot: where on the screen the dice land
  let THREE, RoundedBoxGeometry, RAPIER;
  try {
    [THREE, { RoundedBoxGeometry }, { default: RAPIER }] = await Promise.all([
      import("three"), import("three/addons/geometries/RoundedBoxGeometry.js"), import("rapier")]);
    await RAPIER.init();
  } catch { return null; }

  const canvas = document.createElement("canvas");
  canvas.className = "dice-canvas";
  parent.append(canvas);
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }); } catch { canvas.remove(); return null; }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight("#ffffff", "#b5b0a4", 1.5));
  const sun = new THREE.DirectionalLight("#ffffff", 2.2);
  sun.position.set(-2.5, 8, 3.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 20 });
  sun.shadow.radius = 4;
  scene.add(sun);
  // the table: only the dice's shadows show on it
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.16 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  // looking down on the table, tipped a little so the dice show their sides; far enough back that the middle of the
  // screen holds the dice wherever they land (on phones, the width; on wider screens, the height)
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  // the canvas covers the screen (a die in the air is never cut off); the table is seen at a fixed scale (a die about
  // 44px across), shifted so the dice land on `spot`
  function fit() {
    const w = innerWidth, h = innerHeight, at = spot();
    renderer.setSize(w, h);   // (its box is the window's size, like the 3D tiles': stretched to the screen's very edges, iPhone Safari would take it for the colour under its bars)
    camera.aspect = w / h;
    const tan = Math.tan((camera.fov * Math.PI) / 360);
    const dist = h / PX / 2 / tan;   // (PX to the table's unit; a die is half a unit)
    const tilt = 0.32;   // radians from straight down
    camera.position.set(0, dist * Math.cos(tilt), dist * Math.sin(tilt));
    camera.lookAt(0, 0, 0);
    camera.setViewOffset(w, h, w / 2 - at.x, h / 2 - at.y, w, h);
    camera.updateProjectionMatrix();
  }
  // (follows the spot while the dice roll: the box around it can still be settling into place)
  function aim() {
    const w = innerWidth, h = innerHeight, at = spot();
    camera.setViewOffset(w, h, w / 2 - at.x, h / 2 - at.y, w, h);
    camera.updateProjectionMatrix();
  }
  // (at rest, they stay on the spot as the page around them changes, until they're picked up)
  const follow = () => { aim(); renderer.render(scene, camera); raf = requestAnimationFrame(follow); };
  fit();
  addEventListener("resize", fit);

  const geo = new RoundedBoxGeometry(DS, DS, DS, 4, 0.07);
  const mats = [1, 6, 2, 5, 3, 4].map((n) => {
    const tex = new THREE.CanvasTexture(dieFace(n));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return new THREE.MeshPhysicalMaterial({ map: tex, roughness: 0.4, specularIntensity: 0.4 });
  });
  const dice = [0, 1, 2].map(() => { const m = new THREE.Mesh(geo, mats); m.castShadow = true; m.visible = false; scene.add(m); return m; });
  const q = new THREE.Quaternion(), v = new THREE.Vector3();
  const topOf = (qx, qy, qz, qw) => {
    q.set(qx, qy, qz, qw);
    let n = 1, best = -2;
    for (const k in AX6) { const y = v.set(...AX6[k]).applyQuaternion(q).y; if (y > best) { best = y; n = +k; } }
    return n;
  };

  /* A throw from a seat (0 you, at the bottom of the screen; 1 on the right; 2 at the top; 3 on the left): tried a few
     times, keeping the one whose dice settle flat, close together, near the middle. The tries stop after a quarter of a
     second with the best so far: the screen stands still while they run, so the roll mustn't wait on them. */
  function simulate(seat) {
    let best = null;
    const t0 = performance.now();
    const a = (seat * Math.PI) / 2;
    const put = (x, z) => [x * Math.cos(a) + z * Math.sin(a), -x * Math.sin(a) + z * Math.cos(a)];   // turned round to the seat
    for (let attempt = 0; attempt < 30; attempt++) {
      const w = new RAPIER.World({ x: 0, y: -G, z: 0 });
      w.timestep = 1 / 120;
      w.createCollider(RAPIER.ColliderDesc.cuboid(20, 1, 20).setTranslation(0, -1, 0).setFriction(0.8).setRestitution(0.3));
      const bodies = [0, 1, 2].map((k) => {
        const [x, z] = put((k - 1) * 0.62 + (Math.random() - 0.5) * 0.1, 3.5 + Math.random() * 0.3);
        const [vx, vz] = put((1 - k) * 0.5 + (Math.random() - 0.5) * 1.2, -5.2 - Math.random() * 1.6);
        q.random();
        const b = w.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, 1.3 + k * 0.12, z).setLinvel(vx, 3 + Math.random() * 1.5, vz)
          .setAngvel({ x: -8 - Math.random() * 10, y: (Math.random() - 0.5) * 10, z: (Math.random() - 0.5) * 14 })
          .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }).setCcdEnabled(true));
        w.createCollider(RAPIER.ColliderDesc.roundCuboid(DS / 2 - 0.05, DS / 2 - 0.05, DS / 2 - 0.05, 0.05).setFriction(0.6).setRestitution(0.28), b);
        return b;
      });
      const rec = [], hits = [], tap = [-9, -9, -9];
      const was = bodies.map((b) => { const l = b.linvel(); return Math.hypot(l.x, l.y, l.z); });   // (no knock as they leave the hand)
      let still = 0;
      for (let n = 0; n < 300 && still < 6; n++) {
        w.step();
        rec.push(bodies.map((b) => { const p = b.translation(), r = b.rotation(); return [p.x, p.y, p.z, r.x, r.y, r.z, r.w]; }));
        bodies.forEach((b, k) => {
          const l = b.linvel(), sp = Math.hypot(l.x, l.y, l.z), d = Math.abs(sp - was[k]);
          was[k] = sp;
          if (d > 1.2 && n - tap[k] > 5) { tap[k] = n; hits.push([n, d]); }
        });
        still = bodies.every((b) => { const l = b.linvel(), r = b.angvel(); return Math.hypot(l.x, l.y, l.z) < 0.06 && Math.hypot(r.x, r.y, r.z) < 0.12; }) ? still + 1 : 0;
      }
      w.free();
      // the whole throw is moved along so the dice end up around the middle, in a wide, shallow patch (the box's dice spot)
      const end = rec[rec.length - 1];
      const mx = (end[0][0] + end[1][0] + end[2][0]) / 3, mz = (end[0][2] + end[1][2] + end[2][2]) / 3;
      for (const r of rec) for (const p of r) { p[0] -= mx; p[2] -= mz; }
      const off = end.reduce((m, p) => m + Math.max(0, Math.abs(p[0]) - 0.9) + Math.max(0, Math.abs(p[2]) - 0.45) + (Math.abs(p[1] - DS / 2) > 0.03 ? 9 : 0), 0) + (still < 6 ? 9 : 0);
      if (!best || off < best.off) best = { off, rec, hits };
      if (!off || performance.now() - t0 > 250) break;
    }
    best.top = best.rec[best.rec.length - 1].map((p) => topOf(p[3], p[4], p[5], p[6]));
    return best;
  }

  let raf = 0;
  const show = (s) => dice.forEach((m) => { m.visible = s > 0; m.scale.setScalar(Math.max(0.001, s)); });
  function pose(rec, f) {
    const i = Math.floor(f), j = Math.min(i + 1, rec.length - 1), u = f - i;
    dice.forEach((m, k) => {
      const a = rec[i][k], b = rec[j][k];
      m.position.set(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u);
      m.quaternion.set(a[3], a[4], a[5], a[6]).slerp(q.set(b[3], b[4], b[5], b[6]), u);
    });
  }

  /* Throws the dice from a seat (here, always yours); resolves to the three numbers they land on, once they've come to rest. */
  let last = null;   // (the latest throw, so it can be played backwards)
  let ready = null;   // (a throw worked out ahead, while the words are read: see prepare)
  /* Works out the next throw now, while nothing is moving, so the roll starts the moment it's asked for. */
  function prepare(seat) { if (!last && !ready) ready = { seat, r: simulate(seat) }; }
  function throwFrom(seat) {
    const r = last = ready?.seat === seat ? ready.r : simulate(seat);
    ready = null;
    cancelAnimationFrame(raf);
    fit();   // (aimed at the spot as it is now)
    return new Promise((resolve) => {
      const t0 = performance.now(), frames = r.rec.length - 1, dur = (frames / 120) * 1000;
      let heard = 0;
      show(1);
      const tick = (now) => {
        const f = Math.max(0, Math.min(frames, ((now - t0) / dur) * frames));
        // a knock each time a die hits the table or another die (one already well past isn't played late)
        while (heard < r.hits.length && r.hits[heard][0] <= f) { const [n, d] = r.hits[heard++]; if (f - n < 18) dieSound(Math.min(0.9, 0.2 + d / 10)); }
        pose(r.rec, f);
        aim();
        renderer.render(scene, camera);
        if (f < frames) raf = requestAnimationFrame(tick);
        else { resolve(r.top); raf = requestAnimationFrame(follow); }
      };
      raf = requestAnimationFrame(tick);
    });
  }

  /* The dice are picked up: they shrink away. */
  function clear(ms = 220) {
    cancelAnimationFrame(raf);
    return new Promise((resolve) => {
      const t0 = performance.now();
      const tick = (now) => {
        const s = 1 - Math.min(1, (now - t0) / ms);
        show(s * s);
        renderer.render(scene, camera);
        if (s > 0) raf = requestAnimationFrame(tick); else resolve();
      };
      raf = requestAnimationFrame(tick);
    });
  }

  /* The throw played backwards (New game right after the roll): the dice lift off and fly back the way they came,
     shrinking away as they reach the hand. The view stays where it is (the box changes shape meanwhile). */
  function unthrow() {
    if (!last) return clear();
    cancelAnimationFrame(raf);
    const rec = last.rec, frames = rec.length - 1;
    const ms = Math.min(1400, Math.max(700, (frames / 120) * 1000 * 0.7));   // (a little faster than the throw)
    return new Promise((resolve) => {
      const t0 = performance.now();
      const tick = (now) => {
        const u = Math.min(1, (now - t0) / ms);
        pose(rec, frames * (1 - u * u * (3 - 2 * u)));
        show(u < 0.7 ? 1 : 1 - ((u - 0.7) / 0.3) ** 2);
        renderer.render(scene, camera);
        if (u < 1) raf = requestAnimationFrame(tick); else { show(0); renderer.render(scene, camera); resolve(); }
      };
      raf = requestAnimationFrame(tick);
    });
  }

  function dispose() {
    cancelAnimationFrame(raf);
    removeEventListener("resize", fit);
    geo.dispose(); mats.forEach((m) => { m.map.dispose(); m.dispose(); });
    renderer.dispose();
    canvas.remove();
  }

  return { prepare, throwFrom, unthrow, clear, dispose };
}

/* A die's face: one big red pip for 1, red for 4, black for the rest, as on Chinese dice. */
function dieFace(n) {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d");
  g.fillStyle = "#fbf9f4";
  g.fillRect(0, 0, 256, 256);
  const P = { 1: [[128, 128]], 2: [[72, 72], [184, 184]], 3: [[64, 64], [128, 128], [192, 192]], 4: [[76, 76], [180, 76], [76, 180], [180, 180]],
    5: [[68, 68], [188, 68], [128, 128], [68, 188], [188, 188]], 6: [[76, 60], [180, 60], [76, 128], [180, 128], [76, 196], [180, 196]] }[n];
  g.fillStyle = n === 1 || n === 4 ? "#c8141c" : "#141414";
  for (const [x, y] of P) { g.beginPath(); g.arc(x, y, n === 1 ? 42 : 24, 0, Math.PI * 2); g.fill(); }
  return c;
}
