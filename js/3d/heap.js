// The loose tiles on the table, as real physics (Rapier): spilled from overhead, turned face down, and mixed by two hands.
// The same motion as Mahjong Setup's starting screen (js/table3d.js there), in the tiles' own units: a tile is .3 × .45.
// The scene puts the heap where it wants it, at whatever size (table.js: map).
export const TW = 0.3, TL = 0.45, TT = 0.235;
const G = 62, STEP = 1 / 90, DROP = 52, FLIP_MS = 720, TURN = 2.2, GROUPS = 5, LAG = 0.08;
const smooth = (x) => x * x * x * (x * (x * 6 - 15) + 10), clamp = (x) => Math.min(1, Math.max(0, x));

/* nudge flat tiles ({ x, z, yaw }) apart until none touches another, and keep them within an oval (rx by rz) */
export function apart(L, rx, rz, tries) {
  const GAP = 0.016, hw = TW / 2, hl = TL / 2;
  for (const p of L) { p.ux = Math.cos(p.yaw); p.uz = -Math.sin(p.yaw); }   // (across the tile; along it is (-uz, ux))
  for (let n = 0; n < tries; n++) {
    let moved = false;
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
      const p = L[i], q = L[j], dx = q.x - p.x, dz = q.z - p.z; if (dx * dx + dz * dz > .32) continue;
      let least = 1e9, nx = 0, nz = 0;
      for (let k = 0; k < 4; k++) {
        const t = k < 2 ? p : q, x = k % 2 ? -t.uz : t.ux, z = k % 2 ? t.ux : t.uz, d = dx * x + dz * z;
        const o = hw * (Math.abs(p.ux * x + p.uz * z) + Math.abs(q.ux * x + q.uz * z)) + hl * (Math.abs(p.ux * z - p.uz * x) + Math.abs(q.ux * z - q.uz * x)) + GAP - Math.abs(d);
        if (o < least) { least = o; nx = d < 0 ? -x : x; nz = d < 0 ? -z : z; if (o <= 6e-4) break; }
      }
      if (least <= 6e-4) continue;
      p.x -= nx * least / 2; p.z -= nz * least / 2; q.x += nx * least / 2; q.z += nz * least / 2; moved = true;
    }
    for (const p of L) { const d = Math.hypot(p.x / rx, p.z / rz); if (d > 1) { p.x /= d; p.z /= d; moved = true; } }
    if (!moved) return;
  }
}

/* places for n loose tiles in an oval, close together, none touching. wide: how much wider than deep */
export function scatter(n, wide = 1) {
  const R = Math.sqrt(n * .52 / Math.PI), a0 = Math.sqrt(wide), X = R * a0, Z = R / a0, L = [];
  for (let i = 0; i < n; i++) { const r = R * Math.sqrt((i + .5) / n), a = i * 2.39996; L.push({ x: Math.cos(a) * r * a0 + (Math.random() - .5) * .12, z: Math.sin(a) * r / a0 + (Math.random() - .5) * .12, yaw: Math.random() * Math.PI * 2 }); }
  apart(L, X + .05, Z + .05, 260);
  return { L, X: X + .32, Z: Z + .32, wide };
}

/* how a tile lands when it's put down with a slap: let go just above the table a little tipped, it hits on an edge and drops
   flat. Worked out once, played back for every discard. [{ y, q }] at 120 a second; hit: when it touches down */
export function landings(THREE, R, n = 8) {
  const out = [];
  for (let k = 0; out.length < n && k < 60; k++) {
    const w = new R.World({ x: 0, y: -G, z: 0 }); w.timestep = 1 / 120;
    w.createCollider(R.ColliderDesc.cuboid(9, 1, 9).setTranslation(0, -1, 0).setFriction(.9));
    const a = Math.random() * 6.28, tip = .16 + Math.random() * .14, top = .62 + Math.random() * .22;
    const b = w.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(0, top, 0).setRotation(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), tip)).setCcdEnabled(true).setAngularDamping(1.5));
    w.createCollider(R.ColliderDesc.cuboid(TW / 2, TT / 2, TL / 2).setFriction(.6).setRestitution(0), b);
    const rec = []; let hit = 0, still = 0, was = 0;
    for (let i = 0; i < 110 && still < 5; i++) {
      const p = b.translation(), q = b.rotation(), v = b.linvel(), g = b.angvel();
      rec.push({ y: p.y, q: new THREE.Quaternion(q.x, q.y, q.z, q.w) });
      if (!hit && v.y > was + 1) hit = i;
      was = v.y; still = hit && Math.hypot(v.x, v.y, v.z) < .05 && Math.hypot(g.x, g.y, g.z) < .1 ? still + 1 : 0;
      w.step();
    }
    w.free();
    const end = rec[rec.length - 1].q, up = new THREE.Vector3(0, 1, 0).applyQuaternion(end);
    if (up.y < .999 || !hit || rec.length > 80) continue;
    const back = end.clone().invert();
    out.push({ hit, rec: rec.map((f) => ({ y: Math.max(TT / 2, f.y - rec[rec.length - 1].y + TT / 2), q: back.clone().multiply(f.q) })) });
  }
  return out;
}

/* The heap itself. thrown: it starts by being spilled from overhead (high: how high a tile at x, z is let go from; seen:
   whether you can see that spot); otherwise the tiles are already lying face down, ready to mix */
export function makeHeap(THREE, RAPIER, { L, X, Z, thrown = false, high = null, seen = () => true, view, quick = false }) {
  const UP = new THREE.Vector3(0, 1, 0), LONG = new THREE.Vector3(0, 0, 1), V = new THREE.Vector3(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), E = new THREE.Euler(), rnd = Math.random;
  const world = new RAPIER.World({ x: 0, y: -G, z: 0 }); world.timestep = STEP;
  world.createCollider(RAPIER.ColliderDesc.cuboid(40, 1, 40).setTranslation(0, -1, 0).setFriction(0.7));
  const tiles = L.map((p, i) => {
    const slot = new THREE.Vector3(p.x, TT / 2, p.z), q = new THREE.Quaternion().setFromAxisAngle(UP, p.yaw);
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(p.x, -5, p.z).setRotation(q).setCcdEnabled(true));
    const col = world.createCollider(RAPIER.ColliderDesc.cuboid(TW / 2, TT / 2, TL / 2).setFriction(0.35).setRestitution(0), body); col.setEnabled(false);
    return { i, slot, q, body, col, pos: slot.clone(), shown: false, down: false, anim: null, at: -9, turn: TURN };
  });
  const flat = (t) => t.q.clone().multiply(Q2.setFromAxisAngle(LONG, Math.PI).clone());   // lying face down in its slot
  let phase = thrown ? 'throw' : 'still', time = 0, acc = 0, placed = false, hands = [], turnAt = TURN;

  /* spilled: let go high up over its own spot, turning a little, and the rest is physics. They're heavy: they hit on an edge,
     tip over and skid, but don't spring back up */
  function letGo(t) {
    t.shown = true; t.col.setEnabled(true);
    if (t.at < -1) { t.body.setTranslation(t.slot, true); t.body.setRotation(rnd() < .28 ? flat(t) : t.q, true); return; }   // (out of sight: already lying there)
    t.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    t.body.setTranslation({ x: t.slot.x, y: high(t.slot.x, t.slot.z), z: t.slot.z }, true);
    t.body.setRotation(Q.setFromEuler(E.set((rnd() - .5) * .9, 0, (rnd() - .5) * .9)).multiply(rnd() < .28 ? flat(t) : t.q), true);
    t.body.setGravityScale(DROP / G, true); t.body.setAngularDamping(.6);
    t.body.setLinvel({ x: (rnd() - .5) * .5, y: -4, z: (rnd() - .5) * .5 }, true);
    t.body.setAngvel({ x: (rnd() - .5) * 4, y: (rnd() - .5) * 5, z: (rnd() - .5) * 4 }, true);
  }
  function thud(t) {
    const p = t.body.translation(); if (p.y > .5 || time < (t.tipped || 0)) return;
    const v = t.body.linvel(); if (!t.hit && v.y < -2) return;
    if (!t.hit) { t.hit = true; t.body.setAngularDamping(3); t.body.setLinearDamping(2.5); }
    if (v.y > .15) t.body.setLinvel({ x: v.x * .8, y: .15, z: v.z * .8 }, true);
  }
  // one left standing on its side or end topples the way it's leaning
  function topple(t) {
    const p = t.body.translation(), r = t.body.rotation(), w = t.body.angvel();
    if (p.y > .4 || t.tips > 4 || time < (t.tipped || 0) || Math.hypot(w.x, w.y, w.z) > 2) return;
    V.copy(UP).applyQuaternion(Q.set(r.x, r.y, r.z, r.w)); if (Math.abs(V.y) > .8) return;
    t.tips = (t.tips || 0) + 1; t.tipped = time + .12;
    const way = V.y < -.05 ? -1 : 1, n = Math.hypot(V.x, V.z) || 1, wx = -V.z / n * 8.6 * way, wz = V.x / n * 8.6 * way, b = TT / 2 / 8.6;
    t.body.setAngvel({ x: wx, y: 0, z: wz }, true); t.body.setLinvel({ x: -wz * p.y, y: 8.6 * 8.6 * b, z: wx * p.y }, true);
  }
  // at rest: each tile's place is now wherever it landed, any that lie on one another drawn apart
  function takePlaces() {
    const at = new Map(), P = tiles.map((t) => { const p = t.body.translation(), r = t.body.rotation();
      t.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
      if (!t.shown) { t.shown = true; t.faceUp = false; t.body.setTranslation(t.slot, true); t.body.setRotation(flat(t), true); at.set(t, { x: t.slot.x, y: TT / 2, z: t.slot.z }); V.copy(LONG).applyQuaternion(t.q); return { x: t.slot.x, z: t.slot.z, yaw: Math.atan2(V.x, V.z) }; }
      at.set(t, { x: p.x, y: p.y, z: p.z });
      Q.set(r.x, r.y, r.z, r.w); t.faceUp = V.copy(UP).applyQuaternion(Q).y > -.2; V.copy(LONG).applyQuaternion(Q);
      return { x: p.x, z: p.z, yaw: Math.atan2(V.x, V.z) }; });
    apart(P, X - .1, Z - .1, 200);
    tiles.forEach((t, i) => { t.slot.set(P[i].x, TT / 2, P[i].z); t.q.setFromAxisAngle(UP, P[i].yaw); });
    // neighbours turn at different heights, so they're clear of each other; one lying on another goes first, and higher
    const level = new Map(), near = (t, o) => Math.min(Math.hypot(at.get(o).x - at.get(t).x, at.get(o).z - at.get(t).z), Math.hypot(o.slot.x - t.slot.x, o.slot.z - t.slot.z)) < .58;
    const on = (t, o) => Math.hypot(at.get(o).x - at.get(t).x, at.get(o).z - at.get(t).z) < .5 && at.get(t).y - at.get(o).y > .04;
    const low = [...tiles].sort((a, b) => at.get(a).y - at.get(b).y);
    for (const t of low) {
      const done = [...level.keys()], taken = new Set(done.filter((o) => near(t, o)).map((o) => level.get(o)));
      let n = Math.max(0, ...done.filter((o) => on(t, o)).map((o) => level.get(o) + 1)); while (taken.has(n)) n++;
      level.set(t, n); t.hop = tiles.every((o) => o === t || !near(t, o)) ? .1 : .3 + n * .27;   // (lifted no higher than it takes to turn, or to clear the ones beside it)
    }
    for (const t of low.reverse()) for (const o of tiles) if (o !== t && on(t, o)) o.turn = Math.max(o.turn, t.turn + .16);
  }
  function turnOver(t) {
    const p = t.body.translation(), r = t.body.rotation(), from = new THREE.Vector3(p.x, p.y, p.z), q0 = new THREE.Quaternion(r.x, r.y, r.z, r.w), to = flat(t);
    t.down = true;
    if (!t.faceUp && from.distanceTo(t.slot) < .004 && Math.abs(q0.dot(to)) > .9998) return;
    t.anim = { t: 0, hop: t.faceUp || from.y > TT / 2 + .02 ? t.hop : 0, from, q0, half: t.faceUp ? Math.PI : 0, to: t.faceUp ? t.q.clone() : to };
  }
  function stepAnim(t, dt) {
    const a = t.anim; a.t = Math.min(FLIP_MS, a.t + dt * 1000);
    const k = a.t / FLIP_MS, e = smooth(clamp((k - .14) / .66)), d = 1 - Math.min(1, (1 - k) / .24);   // (up first, over, then dropped: it lands with its weight)
    Q.copy(a.q0).slerp(a.to, e).multiply(Q2.setFromAxisAngle(LONG, a.half * e));
    V.copy(a.from).lerp(t.slot, e); V.y += a.hop * smooth(Math.min(1, k / .46)) * (1 - d * d);
    t.body.setNextKinematicTranslation(V); t.body.setNextKinematicRotation(Q);
    if (k >= 1) t.anim = null;
  }

  /* hands mixing: palms pressed on the tiles, sweeping round in wide circles. Every tile stays flat on the table */
  for (let a = 0; a < 40; a++) {
    const th = a / 40 * Math.PI * 2, c = Math.cos(th), s = Math.sin(th);
    world.createCollider(RAPIER.ColliderDesc.cuboid(Math.max(X, Z) * .12, 3, 0.1).setFriction(0).setTranslation(c * (X + .1), 0, s * (Z + .1)).setRotation(new THREE.Quaternion().setFromAxisAngle(UP, Math.atan2(c / X, s / Z))));
  }
  function startMixing() {
    phase = 'mix';
    for (const t of tiles) {
      t.shown = t.down = true; t.col.setEnabled(true);
      t.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true); t.body.setTranslation(t.slot, true); t.body.setRotation(flat(t), true);
      t.body.setEnabledTranslations(true, false, true, true); t.body.setEnabledRotations(false, true, false, true);
      t.body.setLinearDamping(10); t.body.setAngularDamping(10); t.body.setLinvel({ x: 0, y: 0, z: 0 }, true); t.body.setAngvel({ x: 0, y: 0, z: 0 }, true); t.col.setFriction(0.15);
    }
  }
  function sweep(h) {
    const v = view(), x0 = Math.max(v.x0, -X), x1 = Math.min(v.x1, X), z0 = Math.max(v.z0, -Z), z1 = Math.min(v.z1, Z), w = x1 - x0, d = z1 - z0;
    Object.assign(h, { t: 0, dur: quick ? 1.5 : 3 + rnd() * .8, turns: quick ? .8 : 1 + rnd() * .3, palm: Math.min(1.5, Math.max(.8, Math.min(w, d) * (quick ? .27 : .36))), r: Math.min(w, d) * (.17 + rnd() * .05), cx: x0 + w * (h.at[0] + (rnd() - .5) * .3), cz: z0 + d * (h.at[1] + (rnd() - .5) * .4) });
  }
  function stepHands(dt) {
    if (!hands.length) { hands = [{ at: quick && Z > X ? [.42, .27] : [.27, .52], dir: 1, a: 2.4 }, { at: quick && Z > X ? [.58, .73] : [.73, .6], dir: -1, a: .9 }]; hands.forEach(sweep); hands[1].t = quick ? -.06 : -.25; }
    const P = tiles.map((t) => t.body.translation());
    for (const t of tiles) {   // tiles on the move drift towards where there's room, so they don't bunch up
      const v = t.body.linvel(), q = P[t.i], ex = q.x / X, ez = q.z / Z, out = Math.hypot(ex, ez);
      if (out > 1 && !t.lost) { t.lost = true; t.col.setEnabled(false); }
      if (t.lost) { if (out > .94) { t.body.setLinvel({ x: -ex / out * 3, y: 0, z: -ez / out * 3 }, true); continue; } t.lost = false; t.col.setEnabled(true); }
      if (Math.hypot(v.x, v.z) < .25) continue;
      let x = 0, z = 0;
      for (const o of P) { if (o === q) continue; const dx = q.x - o.x, dz = q.z - o.z, d2 = dx * dx + dz * dz; if (d2 < .81 && d2 > .001) { const d = Math.sqrt(d2), f = (1 - d / .9) / d; x += dx * f; z += dz * f; } }
      const edge = Math.max(0, out - .85) * 8;
      t.body.setLinvel({ x: v.x + (x - ex * edge) * 7 * dt, y: 0, z: v.z + (z - ez * edge) * 7 * dt }, true);
    }
    for (const h of hands) {
      h.t += dt; if (h.t > h.dur + .12) sweep(h);
      const k = h.t / h.dur; if (k <= 0 || k >= 1) continue;
      const press = Math.min(1, Math.sin(k * Math.PI) * 2.2), w = h.dir * h.turns * Math.PI * 2 / h.dur * 1.25 * press; h.a += w * dt;
      const c = Math.cos(h.a), n = Math.sin(h.a), x = h.cx + c * h.r, z = h.cz + n * h.r, vx = -n * h.r * w, vz = c * h.r * w;
      for (const t of tiles) {
        const q = P[t.i], far = Math.hypot(q.x - x, q.z - z) / h.palm; if (far > 1) continue;
        const hold = press * Math.min(1, (1 - far) * 2.5) * Math.min(1, dt * 12), v = t.body.linvel(), g = t.body.angvel(), spin = ((t.i % 5) - 2) * .35 - w * .25;
        t.body.setLinvel({ x: v.x + (vx - v.x) * hold, y: 0, z: v.z + (vz - v.z) * hold }, true); t.body.setAngvel({ x: 0, y: g.y + (spin - g.y) * hold, z: 0 }, true);
      }
    }
  }

  if (thrown) {
    const coming = tiles.filter((t) => seen(t.slot.x, t.slot.z)).map((t) => [rnd() * 3 - t.slot.z, t]).sort((a, b) => a[0] - b[0]);
    coming.forEach(([, t], i) => { t.at = .02 + i / coming.length * .95 + rnd() * .04; });   // (one after another, loosely from the front to the back)
    // turned over a patch at a time, each patch just behind the last
    const mid = [];
    for (let r = -3; r <= 3; r++) for (let c = -3; c <= 3; c++) mid.push([(c + (r & 1) / 2) * 1.75 + (rnd() - .5) * .5, r * 1.55 + (rnd() - .5) * .5, (c + 3 + (r + 3) * 2) % GROUPS]);
    for (const t of tiles) { const d = mid.map(([x, z]) => Math.hypot(t.slot.x - x, t.slot.z - z)); t.turn = TURN + mid[d.indexOf(Math.min(...d))][2] * LAG + rnd() * .02; }
  } else for (const t of tiles) { t.shown = t.down = true; t.body.setTranslation(t.slot, true); t.body.setRotation(flat(t), true); }

  function sim(dt) {
    time += dt;
    if (phase === 'throw') {
      if (!placed && time >= turnAt) { placed = true; takePlaces(); }
      for (const t of tiles) {
        if (!t.shown && time >= t.at) letGo(t);
        if (!placed && t.shown && t.at > -1) { thud(t); topple(t); }
        if (placed && !t.down && time >= t.turn) turnOver(t);
      }
      if (placed && tiles.every((t) => t.down && !t.anim)) startMixing();
    }
    for (const t of tiles) if (t.anim) stepAnim(t, dt);
    if (phase === 'mix') stepHands(dt);
    if (phase !== 'still') world.step();
  }
  return {
    tiles, startMixing, get phase() { return phase; }, get time() { return time; },
    step(dt) { for (acc += dt; acc >= STEP; acc -= STEP) sim(STEP); },
    // Start pressed while they're still falling: they're gathered up from wherever they are
    hurry() { if (phase === 'throw' && !placed) { const by = turnAt - time; turnAt = time; for (const t of tiles) t.turn -= by; } },
    stop() { phase = 'still'; }, free() { world.free(); },
  };
}
