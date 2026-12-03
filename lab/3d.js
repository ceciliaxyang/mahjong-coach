// The 3D test page (lab/3d.html): the game's CSS tiles, the same tiles pushed further with CSS, and a Three.js
// table with Rapier physics. Not part of the game or the app; Three.js and Rapier load from a CDN here only.
import { tileHtml, faceSvg } from "../js/tiles.js";
import { clack } from "../js/sound.js";

const $ = (id) => document.getElementById(id);
const KINDS = [27, 13, 32, 25, 31, 4];   // East, 5 circles, green dragon, 8 bamboo, red dragon, 5 characters
// switches for tracking down a problem: ?no3d ?notilt ?noshadow ?nofaces ?dpr1
const Q = new URLSearchParams(location.search), OFF = (k) => Q.has(k);

/* ---------------- the frame-rate badge ---------------- */
// Frames drawn in the last second, and the slowest of them. (It keeps a frame loop running itself, which is cheap.)
{
  const times = [];
  let last = performance.now();
  const tick = (now) => {
    times.push([now, now - last]);
    last = now;
    while (times.length && now - times[0][0] > 1000) times.shift();
    if (times.length > 1 && (times.length % 10 === 0)) {
      const worst = Math.max(...times.map((t) => t[1]));
      $("fps").textContent = `${times.length} fps · slowest ${Math.round(worst)} ms`;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/* ---------------- 1 and 2: CSS tiles ---------------- */
$("nowRow").innerHTML = KINDS.map((k) => tileHtml(k, { size: "lg" })).join("");
if (!OFF("notilt")) $("tiltRow").innerHTML = KINDS.map((k) => `<span class="tcell"><span class="cshadow"></span>${tileHtml(k, { size: "lg" })}</span>`).join("");
// tiny differences between tiles: a touch lighter or darker
document.querySelectorAll("#tiltRow .tile").forEach((t, i) => {
  t.style.setProperty("--tone", (0.97 + ((i * 37) % 7) / 100).toFixed(2));
  t.insertAdjacentHTML("beforeend", `<span class="sheen"></span>`);
});
{
  const plate = $("tiltPlate"), wrap = $("tiltWrap");
  // tilt -1..1 on each axis: the plate turns up to 14°, and the light (the sheen, the shadows) moves with it
  const setTilt = (tx, ty) => {
    tx = Math.max(-1, Math.min(1, tx)); ty = Math.max(-1, Math.min(1, ty));
    plate.style.setProperty("--ry", (tx * 14).toFixed(2));
    plate.style.setProperty("--rx", (-ty * 14).toFixed(2));
    plate.style.setProperty("--lx", `${(50 - tx * 45).toFixed(1)}%`);
    plate.style.setProperty("--ly", `${(40 - ty * 35).toFixed(1)}%`);
  };
  wrap.addEventListener("pointermove", (e) => {
    const r = wrap.getBoundingClientRect();
    setTilt(((e.clientX - r.left) / r.width) * 2 - 1, ((e.clientY - r.top) / r.height) * 2 - 1);
  });
  wrap.addEventListener("pointerleave", () => setTilt(0, 0));
  $("gyroBtn").addEventListener("click", async () => {
    try {
      if (window.DeviceOrientationEvent?.requestPermission) {
        const ok = await DeviceOrientationEvent.requestPermission();
        if (ok !== "granted") { $("gyroBtn").textContent = "Tilt not allowed"; return; }
      }
      let base = null;
      addEventListener("deviceorientation", (e) => {
        if (e.beta == null) return;
        base ??= { b: e.beta, g: e.gamma };
        setTilt((e.gamma - base.g) / 25, (e.beta - base.b) / 25);
      });
      $("gyroBtn").textContent = "Tilting with your phone";
    } catch { $("gyroBtn").textContent = "No tilt on this device"; }
  });
}

/* ---------------- 3: Three.js + Rapier ---------------- */
// Units are decimetres (a tile is 3 x 4 cm, 2 cm thick), which keeps the physics steady with small objects.
const TW = 0.3, TL = 0.4, TT = 0.22;  // width, length, thickness (resin tiles are thick)
const ivH = 0.13, grH = TT - ivH;     // a thick ivory body over a thinner green back, as on real tiles

/* A tile face as a canvas texture. The SVG's shapes are drawn as an image; its characters are drawn on the canvas
   with the page's web fonts (an SVG drawn as an image can't use them). */
async function faceCanvas(k, scale = 6) {
  const doc = new DOMParser().parseFromString(faceSvg(k).replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" '), "image/svg+xml");
  const svg = doc.documentElement;
  const texts = [...svg.querySelectorAll("text")].map((t) => {
    const r = { x: +t.getAttribute("x"), y: +t.getAttribute("y"), size: +t.getAttribute("font-size"), weight: t.getAttribute("font-weight") || "400",
      family: (t.getAttribute("font-family") || "serif").replace(/-apple-system,?/g, "system-ui,"), fill: t.getAttribute("fill") || "#111",
      anchor: t.getAttribute("text-anchor") || "start", str: t.textContent };
    t.remove();
    return r;
  });
  svg.setAttribute("width", 60 * scale); svg.setAttribute("height", 80 * scale);
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml" }));
  const img = new Image();
  await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = url; });
  URL.revokeObjectURL(url);
  const c = document.createElement("canvas");
  c.width = 60 * scale; c.height = 80 * scale;
  const g = c.getContext("2d");
  g.fillStyle = "#fbf9f4"; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, 0, 0);
  for (const t of texts) {
    g.font = `${t.weight} ${t.size * scale}px ${t.family}`;
    g.fillStyle = t.fill;
    g.textAlign = t.anchor === "middle" ? "center" : t.anchor === "end" ? "right" : "left";
    g.textBaseline = "alphabetic";
    g.fillText(t.str, t.x * scale, t.y * scale);
  }
  return c;
}

/* A die face: red pips for 1 and 4, black for the rest, as on Chinese dice. */
function dieCanvas(n) {
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const g = c.getContext("2d");
  g.fillStyle = "#fbf9f4"; g.fillRect(0, 0, 256, 256);
  const P = { 1: [[128, 128]], 2: [[72, 72], [184, 184]], 3: [[64, 64], [128, 128], [192, 192]], 4: [[76, 76], [180, 76], [76, 180], [180, 180]],
    5: [[68, 68], [188, 68], [128, 128], [68, 188], [188, 188]], 6: [[76, 60], [180, 60], [76, 128], [180, 128], [76, 196], [180, 196]] }[n];
  g.fillStyle = n === 1 || n === 4 ? "#c8141c" : "#141414";
  for (const [x, y] of P) { g.beginPath(); g.arc(x, y, n === 1 ? 38 : 22, 0, Math.PI * 2); g.fill(); }
  return c;
}

(async () => {
  if (OFF("no3d")) { $("loading").textContent = "3D off (?no3d)"; return; }
  let THREE, RAPIER, RoundedBoxGeometry, RoomEnvironment;
  try {
    THREE = await import("three");
    ({ RoundedBoxGeometry } = await import("three/addons/geometries/RoundedBoxGeometry.js"));
    ({ RoomEnvironment } = await import("three/addons/environments/RoomEnvironment.js"));
    RAPIER = (await import("rapier")).default;
    await RAPIER.init();
  } catch (e) {
    $("loading").textContent = `Couldn't load Three.js or Rapier (${e.message}). This part needs an internet connection.`;
    return;
  }
  await document.fonts.load("700 42px 'LXGW WenKai TC'", "東中發萬五").catch(() => {});

  const canvas = $("gl");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(OFF("dpr1") ? 1 : Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // Neutral keeps colours true (ACES greyed the greens)
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = !OFF("noshadow");
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#f4f2ec");
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;

  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
  const VIEWS = { close: [new THREE.Vector3(1.1, 1.15, 1.55), new THREE.Vector3(0.15, 0, 0.1)], seated: [new THREE.Vector3(0, 3.4, 4.0), new THREE.Vector3(0, 0, 0.25)], top: [new THREE.Vector3(0, 6.2, 0.01), new THREE.Vector3(0, 0, 0)] };
  let view = "seated";
  const placeCamera = () => { camera.position.copy(VIEWS[view][0]); camera.lookAt(VIEWS[view][1]); };

  scene.add(new THREE.HemisphereLight("#ffffff", "#6f6a60", 0.7));  // neutral light: the whites stay a cool milky white
  const sun = new THREE.DirectionalLight("#ffffff", 2.2);
  sun.position.set(-3, 4.2, -2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 15 });
  sun.shadow.radius = 4; sun.shadow.bias = -0.0002; sun.shadow.normalBias = 0.01;  // shadows start right at the base
  scene.add(sun);

  // The table is exactly the page's beige: the colour itself is unlit (the lights would shift it), and a clear layer
  // just above it catches the shadows
  const felt = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.MeshBasicMaterial({ color: "#f4f2ec", toneMapped: false }));
  felt.rotation.x = -Math.PI / 2;
  felt.position.y = -0.01;
  scene.add(felt);
  const table = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.ShadowMaterial({ color: "#3a3020", opacity: 0.2, depthWrite: false }));
  table.rotation.x = -Math.PI / 2;
  table.receiveShadow = true;
  scene.add(table);

  // materials: the ivory body and the green back, polished or see-through
  const mats = {
    solid: {
      ivory: new THREE.MeshPhysicalMaterial({ color: "#f6f2e8", roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.18 }),
      green: new THREE.MeshPhysicalMaterial({ color: "#13704c", roughness: 0.28, clearcoat: 0.8, clearcoatRoughness: 0.15 }),
    },
    // translucent stone: light passes into the tile and comes out tinted, so edges glow, neighbours and shadows
    // show faintly through, and the green back reads like jade
    glass: {
      ivory: new THREE.MeshPhysicalMaterial({ color: "#fffaf0", roughness: 0.5, clearcoat: 0.8, clearcoatRoughness: 0.08, transmission: 0.7, thickness: 0.4, ior: 1.5,
        attenuationColor: new THREE.Color("#e6d2aa"), attenuationDistance: 0.45 }),
      green: new THREE.MeshPhysicalMaterial({ color: "#a2ebc8", roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.05, transmission: 1, thickness: 0.3, ior: 1.55,
        attenuationColor: new THREE.Color("#2a9a68"), attenuationDistance: 0.3 }),
    },
  };
  /* Resin, after the reference photo: one solid body, bright milky white at the face fading smoothly into a deep
     glossy green at the back (no line between them), glassy, and lit a little from within. The fade is done in the
     material's shader by height within the tile (local y: -TT/2 is the back, +TT/2 the face). */
  function resinMaterial() {
    const m = new THREE.MeshPhysicalMaterial({ color: "#eef2ec", roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.06,
      transmission: 0.14, thickness: 0.3, ior: 1.5, attenuationColor: new THREE.Color("#eef6ee"), attenuationDistance: 0.8 });
    // Layers through the tile's thickness, from the back (0) to the face (1), after the reference photos: a thick deep
    // green back (nearly half the tile), lightening into a band of brighter green where it thins, then milky white
    // to the face. Each fades softly into the next, no lines.
    const dark = new THREE.Color("#0b6232"), bright = new THREE.Color("#2fa863");  // (stored linear, as the shader wants)
    const B = { darkEnd: 0.36, brightIn: 0.46, brightEnd: 0.52, whiteIn: 0.6 };
    const glow = new THREE.Color("#3fc07a");  // the light that comes back out of thin green
    const f = (x) => x.toFixed(3), v3 = (c) => `vec3(${f(c.r)}, ${f(c.g)}, ${f(c.b)})`;
    m.onBeforeCompile = (sh) => {
      // vTileEdge: 1 on the rounded edges and corners (their normals lie between the box's axes), 0 on flat faces
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying float vTileY;\nvarying float vTileEdge;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvTileY = position.y;\nvec3 an = abs(normalize(normal));\nvTileEdge = 1.0 - smoothstep(0.9, 0.995, max(an.x, max(an.y, an.z)));");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vTileY;\nvarying float vTileEdge;")
        .replace("#include <color_fragment>", `#include <color_fragment>
          float tt = (vTileY + ${f(TT / 2)}) / ${f(TT)};
          vec3 green = mix(${v3(dark)}, ${v3(bright)}, smoothstep(${f(B.darkEnd)}, ${f(B.brightIn)}, tt));
          float tileWhite = smoothstep(${f(B.brightEnd)}, ${f(B.whiteIn)}, tt);
          float tileGreen = 1.0 - tileWhite;
          // the bright band, where the green thins into the white
          float tileBand = smoothstep(${f(B.darkEnd)}, ${f(B.brightIn)}, tt) * (1.0 - smoothstep(${f(B.brightEnd)}, ${f(B.whiteIn) }, tt));
          diffuseColor.rgb = mix(green, diffuseColor.rgb, tileWhite);`)
        // Resin lets light through: the green glows softly from inside in the band where it thins into the white.
        // (No glow along the rounded edges: it read as an outline drawn round every tile.)
        .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
          totalEmissiveRadiance += ${v3(glow)} * tileBand * 0.16;`);
    };
    m.customProgramCacheKey = () => "resin";
    return m;
  }
  mats.resin = { body: resinMaterial() };
  const bodyGeo = new RoundedBoxGeometry(TW, TT, TL, 3, 0.018);  // crisp edges with a small bevel
  let mat = mats.resin;
  const ivoryGeo = new RoundedBoxGeometry(TW, ivH, TL, 3, 0.03);
  const greenGeo = new RoundedBoxGeometry(TW, grH, TL, 3, 0.03);
  const faceGeo = new THREE.PlaneGeometry(TW * 0.86, TL * 0.86);
  const faceTex = new Map();
  for (const k of KINDS) {
    if (OFF("nofaces")) { faceTex.set(k, new THREE.MeshStandardMaterial({ color: "#fbf9f4" })); continue; }
    const t = new THREE.CanvasTexture(await faceCanvas(k));
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    faceTex.set(k, new THREE.MeshStandardMaterial({ map: t, roughness: 0.35, polygonOffset: true, polygonOffsetFactor: -2 }));
  }
  const dieMats = [1, 6, 2, 5, 3, 4].map((n) => {
    const t = new THREE.CanvasTexture(dieCanvas(n)); t.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshPhysicalMaterial({ map: t, roughness: 0.3, clearcoat: 0.5 });
  });
  const dieGeo = new RoundedBoxGeometry(0.2, 0.2, 0.2, 3, 0.03);

  // physics
  const world = new RAPIER.World({ x: 0, y: -98.1, z: 0 });
  const STEP = 1 / 120;  // physics runs on its own fixed clock, so it's the same speed at 60 or 120 frames a second
  world.timestep = STEP;
  let acc = 0, lastT = 0;
  world.createCollider(RAPIER.ColliderDesc.cuboid(15, 0.1, 15).setTranslation(0, -0.1, 0).setFriction(0.6));
  const events = new RAPIER.EventQueue(true);
  const things = [];  // { mesh, body }

  function tileMesh(k) {
    const g = new THREE.Group();
    g.userData.k = k;
    const face = new THREE.Mesh(faceGeo, faceTex.get(k)); face.rotation.x = -Math.PI / 2; face.position.y = TT / 2 + 0.0005;
    if (mat.body) {
      // resin: one body, the green fading in towards the back
      const b = new THREE.Mesh(bodyGeo, mat.body); b.castShadow = true; b.receiveShadow = true;
      g.add(b, face);
      scene.add(g);
      return g;
    }
    // stone: the ivory layer on top, the green back below; the face sits on the ivory's top
    const iv = new THREE.Mesh(ivoryGeo, mat.ivory); iv.position.y = grH / 2;
    const gr = new THREE.Mesh(greenGeo, mat.green); gr.position.y = -ivH / 2;
    for (const m of [iv, gr]) { m.castShadow = true; m.receiveShadow = true; m.userData.layer = m === iv ? "ivory" : "green"; }
    g.add(iv, gr, face);
    scene.add(g);
    return g;
  }
  /* Contact shadows: where a tile touches the table the light can't get in, so there's a thin dark band right at its
     base that the sun's soft shadow doesn't give. Each object gets a soft dark patch on the table the shape of the face
     it rests on, a little bigger than it, darkest at the edge it sits on; it fades out as the object lifts. */
  const contactTex = (() => {
    const n = 128, c = document.createElement("canvas"); c.width = c.height = n;
    const g = c.getContext("2d"), img = g.createImageData(n, n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const u = Math.abs((x + 0.5) / n * 2 - 1), v = Math.abs((y + 0.5) / n * 2 - 1);
      const d = Math.pow(Math.pow(u, 5) + Math.pow(v, 5), 1 / 5);  // a rounded square
      const t = Math.min(1, Math.max(0, (d - 0.7) / 0.3)), a = 0.75 * (1 - t * t * (3 - 2 * t));
      img.data.set([0, 0, 0, Math.round(a * 255)], (y * n + x) * 4);
    }
    g.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(c);
    return t;
  })();
  const contactGeo = new THREE.PlaneGeometry(1, 1);
  const CONTACT_GROW = 1.25;  // the patch reaches past the footprint by an eighth each side
  function addBody(mesh, desc, half, { friction = 0.55, restitution = 0.12, density = 1 } = {}) {
    const body = world.createRigidBody(desc);
    const col = RAPIER.ColliderDesc.cuboid(...half).setFriction(friction).setRestitution(restitution).setDensity(density)
      .setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(25);
    world.createCollider(col, body);
    const contact = new THREE.Mesh(contactGeo, new THREE.MeshBasicMaterial({ map: contactTex, color: "#2a2216", transparent: true, depthWrite: false, opacity: 0 }));
    contact.renderOrder = -1;
    scene.add(contact);
    things.push({ mesh, body, half, contact });
    return body;
  }
  // lay a thing's contact patch under it: the face nearest the table decides its size and turn
  const AXES = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  function placeContact(t) {
    const q = t.mesh.quaternion;
    AXES[0].set(1, 0, 0).applyQuaternion(q); AXES[1].set(0, 1, 0).applyQuaternion(q); AXES[2].set(0, 0, 1).applyQuaternion(q);
    let up = 0;
    for (let i = 1; i < 3; i++) if (Math.abs(AXES[i].y) > Math.abs(AXES[up].y)) up = i;
    const [i, j] = [0, 1, 2].filter((a) => a !== up);
    const lowest = t.mesh.position.y - t.half[up] * Math.abs(AXES[up].y) - t.half[i] * Math.abs(AXES[i].y) - t.half[j] * Math.abs(AXES[j].y);
    const lift = Math.max(0, lowest);
    t.contact.material.opacity = Math.max(0, 1 - lift / 0.12) * Math.pow(Math.abs(AXES[up].y), 3);  // fades as it lifts or tips
    t.contact.position.set(t.mesh.position.x, 0.0015, t.mesh.position.z);
    t.contact.rotation.set(-Math.PI / 2, Math.atan2(-AXES[i].z, AXES[i].x), 0, "YXZ");
    t.contact.scale.set(t.half[i] * 2 * CONTACT_GROW, t.half[j] * 2 * CONTACT_GROW, 1);
  }
  const quatFromEuler = (x, y, z) => { const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z)); return { x: q.x, y: q.y, z: q.z, w: q.w }; };
  function addTile(k, pos, rot = [0, 0, 0], vel = null, spin = null) {
    const m = tileMesh(k);
    const d = RAPIER.RigidBodyDesc.dynamic().setTranslation(...pos).setRotation(quatFromEuler(...rot)).setCcdEnabled(true);
    if (vel) d.setLinvel(...vel);
    if (spin) d.setAngvel({ x: spin[0], y: spin[1], z: spin[2] });
    return addBody(m, d, [TW / 2, TT / 2, TL / 2]);
  }
  function clear() {
    for (const t of things) { world.removeRigidBody(t.body); scene.remove(t.mesh); scene.remove(t.contact); }
    things.length = 0;
  }
  // the table to start from: a small pile of discards face up in the middle
  function reset() {
    clear();
    let i = 0;
    for (let r = 0; r < 2; r++) for (let c = 0; c < 6; c++) {
      addTile(KINDS[i++ % KINDS.length], [(c - 2.5) * (TW + 0.03), TT / 2 + 0.001, (r - 0.5) * (TL + 0.05)], [0, (Math.random() - 0.5) * 0.06, 0]);
    }
    wake();
  }

  // contact clacks, at most one every 35 ms, louder for harder hits
  let lastClack = 0;
  const drain = () => events.drainContactForceEvents((e) => {
    const now = performance.now();
    if (now - lastClack < 35) return;
    lastClack = now;
    clack(0, Math.min(0.7, 0.12 + e.totalForceMagnitude() / 900));
  });

  /* The loop only runs while something moves (or the camera is set), then stops: nothing is drawn at rest. */
  let running = false, frames = 0, drawMs = 0;
  const stats = () => {
    const info = renderer.info.render;
    $("stats").textContent = `${things.length} objects · ${info.calls} draw calls · ${Math.round(info.triangles / 1000)}k triangles · ${running ? "drawing" : "at rest: not drawing"}` +
      (frames ? ` · avg draw ${(drawMs / frames).toFixed(1)} ms` : "");
  };
  let pushers = null;  // the shuffle's two "hands"
  function frame() {
    const t0 = performance.now();
    const now = performance.now();
    acc += Math.min(0.05, lastT ? (now - lastT) / 1000 : STEP);
    lastT = now;
    for (let n = 0; acc >= STEP && n < 6; n++, acc -= STEP) {
      if (pushers) pushers.step();
      world.step(events);
      drain();
    }
    let moving = !!pushers;
    for (const t of things) {
      const { mesh, body } = t, p = body.translation(), q = body.rotation();
      mesh.position.set(p.x, p.y, p.z); mesh.quaternion.set(q.x, q.y, q.z, q.w);
      placeContact(t);
      if (!body.isSleeping() && !body.isFixed()) moving = true;
      if (p.y < -5) body.setTranslation({ x: 0, y: 1, z: 0 }, true);
    }
    renderer.render(scene, camera);
    frames++; drawMs += performance.now() - t0;
    stats();
    if (moving) requestAnimationFrame(frame); else { running = false; lastT = 0; acc = 0; stats(); }
  }
  function wake() { if (!running) { running = true; lastT = 0; requestAnimationFrame(frame); } }
  const drawOnce = () => { renderer.render(scene, camera); stats(); };

  function resize() {
    const r = canvas.getBoundingClientRect();
    renderer.setSize(r.width, r.height, false);
    camera.aspect = r.width / r.height;
    // keep the whole pile in view on a narrow phone
    camera.fov = camera.aspect < 0.8 ? 44 : 32;
    camera.updateProjectionMatrix();
    placeCamera();
    drawOnce();
  }
  addEventListener("resize", resize);

  // controls
  $("throwBtn").addEventListener("click", () => {
    // from your side of the table, in an arc onto the pile, turning as it goes
    const k = KINDS[Math.floor(Math.random() * KINDS.length)];
    const x0 = (Math.random() - 0.5) * 1.2;
    addTile(k, [x0, 0.9, 3.2], [0.3, (Math.random() - 0.5) * 0.6, 0], [-x0 * 0.8 + (Math.random() - 0.5) * 0.8, 3.2 + Math.random(), -10 - Math.random() * 1.5],
      [(Math.random() - 0.5) * 6, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 4]);
    wake();
  });
  $("shuffleBtn").addEventListener("click", () => {
    // a pile of face-down tiles, mixed by two hands moving in circles through it, then lifted away
    clear();
    for (let i = 0; i < 40; i++) {
      addTile(KINDS[i % KINDS.length], [(Math.random() - 0.5) * 2.2, TT / 2 + 0.002 + (i % 3) * 0.001, (Math.random() - 0.5) * 1.8],
        [Math.PI, Math.random() * Math.PI * 2, 0]);
    }
    const hands = [0, 1].map(() => world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 3, 0)));
    // low, flat-ish hands that sweep tiles along the table rather than scooping them up
    hands.forEach((h) => world.createCollider(RAPIER.ColliderDesc.cylinder(0.06, 0.3).setFriction(0.2), h));
    const t0 = performance.now(), dur = 3200;
    pushers = {
      step() {
        const t = (performance.now() - t0) / 1000;
        hands.forEach((h, i) => {
          const a = t * (i ? -2.4 : 2.1) + i * Math.PI, rr = 0.6 + 0.45 * Math.sin(t * 1.3 + i);
          const lift = t * 1000 > dur - 400 ? ((t * 1000 - (dur - 400)) / 400) * 2 : 0;  // hands lift away at the end
          h.setNextKinematicTranslation({ x: Math.cos(a) * rr * 1.2 + (i ? 0.35 : -0.35), y: 0.1 + lift, z: Math.sin(a) * rr * 0.9 });
        });
        if (t * 1000 > dur) { hands.forEach((h) => world.removeRigidBody(h)); pushers = null; }
      },
    };
    wake();
  });
  $("diceBtn").addEventListener("click", () => {
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(dieGeo, dieMats);
      m.castShadow = true; m.receiveShadow = true;
      scene.add(m);
      const d = RAPIER.RigidBodyDesc.dynamic().setTranslation(-2.2 + i * 0.25, 1.2 + i * 0.2, 1.6).setRotation(quatFromEuler(Math.random() * 3, Math.random() * 3, Math.random() * 3))
        .setLinvel(5 + Math.random() * 2, 1, -3 - Math.random() * 2).setAngvel({ x: Math.random() * 20 - 10, y: Math.random() * 20 - 10, z: Math.random() * 20 - 10 }).setCcdEnabled(true);
      addBody(m, d, [0.1, 0.1, 0.1], { restitution: 0.3, friction: 0.5 });
    }
    wake();
  });
  $("resetBtn").addEventListener("click", reset);
  // a wall as in the photos: face-down tiles side by side, stacked two high
  $("wallBtn").addEventListener("click", () => {
    clear();
    const n = 9, gap = 0.004;
    for (let level = 0; level < 2; level++) for (let i = 0; i < n; i++) {
      addTile(KINDS[(i + level) % KINDS.length], [(i - (n - 1) / 2) * (TW + gap), TT / 2 + level * (TT + 0.001) + 0.001, 0.2], [Math.PI, 0, 0]);
    }
    for (let i = 0; i < 5; i++) addTile(KINDS[i], [(i - 2) * (TW + gap) - 0.4, TT / 2 + 0.001, -1.1], [Math.PI, 0.35, 0]);
    wake();
  });
  $("viewSel").addEventListener("change", (e) => { view = e.target.value; placeCamera(); drawOnce(); });
  $("matSel").addEventListener("change", (e) => {
    mat = mats[e.target.value];
    // the tiles are rebuilt in the new material where they lie
    for (const t of things) {
      if (t.mesh.userData.k === undefined) continue;
      const m = tileMesh(t.mesh.userData.k);
      m.position.copy(t.mesh.position); m.quaternion.copy(t.mesh.quaternion);
      scene.remove(t.mesh); t.mesh = m;
    }
    drawOnce();
  });
  $("shadowSel").addEventListener("change", (e) => {
    const on = e.target.value === "on";
    sun.castShadow = on; renderer.shadowMap.needsUpdate = true;
    scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
    drawOnce();
  });

  $("loading").remove();
  reset();
  resize();
})();
