// New-game transition: the buttons and labels fade away, every tile slides into a "mid-shuffle swirl" in the
// middle (scattered at every angle, but never overlapping, like real tiles), the pile flips face down, then in one
// move every tile goes to its player or onto the wall, and your own tiles turn face up. The real table is hidden
// underneath until the last tile lands. Skipped entirely for people who prefer reduced motion.

import { clack, shuffleRattle } from "./sound.js";
import { faceSvg, tileHtml } from "./tiles.js";
import { coachTileHtml } from "./coach-art.js";
import { say } from "./coach.js";

const GHOST_W = 40;  // every flying tile is drawn at this width and scaled to fit where it is or goes
/* A loose tile's 3D edge (see .deal-layer .tile in style.css) is drawn straight down the screen whatever its
   angle, --depth of its width plus a 1px rim. Its footprint on the table is its face swept down by that much:
   the face rectangle's extent along an axis, plus half the edge's drop projected on it (the centre moves down by
   the other half, the same for every tile, so it cancels out between two tiles). The extra axis (1, 0) is the
   sweep's own side. */
const DEPTH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--depth")) || 0.35;
const dropOf = (w) => w * DEPTH + 1;
const footAxes = (ra, rb) => [[Math.cos(ra), Math.sin(ra)], [-Math.sin(ra), Math.cos(ra)], [Math.cos(rb), Math.sin(rb)], [-Math.sin(rb), Math.cos(rb)], [1, 0]];
const footExt = (hw, hh, drop) => (r, ux, uy) => hw * Math.abs(Math.cos(r) * ux + Math.sin(r) * uy) + hh * Math.abs(-Math.sin(r) * ux + Math.cos(r) * uy) + (drop / 2) * Math.abs(uy);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

const TABLE_TILES = "#table .tile, #sheet .tile";

function visibleTiles() {
  return [...document.querySelectorAll(TABLE_TILES)].filter((t) => {
    const r = t.getBoundingClientRect();
    return r.width > 2 && r.height > 2 && r.bottom > 0 && r.top < innerHeight;
  });
}

/* Where a tile sits: its centre, its upright width, and whether it lies sideways (the side players'). */
function place(t) {
  const r = t.getBoundingClientRect();
  const sideways = r.width > r.height * 1.05;
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: sideways ? r.height : r.width, rot: sideways ? 90 : 0 };
}

const transform = (g) => `translate(${g.x - GHOST_W / 2}px, ${g.y - GHOST_W * 0.75}px) rotate(${g.rot}deg) scale(${g.s})`;
/* Put a tile where it is: its position, and its angle for the CSS that keeps its shadow and shading falling the
   same way as every other tile's (see .deal-layer .tile in style.css). */
const setPlace = (g) => { g.el.style.transform = transform(g); g.el.style.setProperty("--rot", `${g.rot}deg`); };

function move(g, to, duration, delay = 0, easing = "cubic-bezier(.3, .7, .2, 1)") {
  const from = transform(g), rot0 = `${g.rot}deg`;
  Object.assign(g, to);
  const anim = g.el.animate([{ transform: from, "--rot": rot0 }, { transform: transform(g), "--rot": `${g.rot}deg` }], { duration, delay, easing, fill: "forwards" });
  return anim.finished;
}

/* Turn a tile over like a real one: it lifts a little, tips over on its long edge in 3D, shows its thick
   two-layer side (white face, green back) halfway round, then drops onto its other face with a small bounce. */
async function flip(g, html, back, delay = 0) {
  await wait(delay);
  const t = transform(g);
  const up = `${t} translateY(-7px)`;  // lifted off the table (in the tile's own units)
  const P = "perspective(220px)";
  // 1. lift and tip up until we're nearly looking at its edge
  await g.el.animate([
    { transform: `${t} ${P} rotateY(0deg)` },
    { transform: `${up} ${P} rotateY(78deg)` },
  ], { duration: 170, easing: "cubic-bezier(.4, 0, .9, .6)", fill: "forwards" }).finished;
  // 2. edge-on: the tile's thickness, the white face layer on one side and the green back on the other
  const faceFirst = back;  // face-up turning face-down shows white, then green
  g.el.className = `tile flip-side${faceFirst ? "" : " rev"}`;
  g.el.innerHTML = "";
  await g.el.animate([
    { transform: `${up} scaleX(.48)` },
    { transform: `${up} scaleX(.56)` },
  ], { duration: 60, easing: "linear", fill: "forwards" }).finished;
  // 3. over the top and down onto the other face, settling with a little bounce (and a soft clack as it lands)
  clack(0.17, 0.18 + Math.random() * 0.12);
  g.el.className = back ? "tile back" : "tile";
  g.el.innerHTML = back ? "" : html;
  await g.el.animate([
    { transform: `${up} ${P} rotateY(-78deg)`, easing: "cubic-bezier(.2, .6, .4, 1)" },
    { transform: `${t} translateY(1.5px) ${P} rotateY(0deg)`, offset: .72, easing: "ease-out" },
    { transform: `${t} translateY(-1px) ${P} rotateY(0deg)`, offset: .88 },
    { transform: `${t} ${P} rotateY(0deg)` },
  ], { duration: 260, fill: "forwards" }).finished;
}

function makeGhost(layer, p, html, back, k) {
  const el = document.createElement("span");
  if (k !== undefined) el.dataset.k = k;   // (its kind, for the 3D tiles: js/tiles3d.js)
  el.className = back ? "tile back" : "tile";
  el.innerHTML = back ? "" : html;
  layer.appendChild(el);
  const g = { el, x: p.x, y: p.y, rot: p.rot, s: p.w / GHOST_W };
  setPlace(g);
  return g;
}

/* Hands mixing the scattered pile: a hand presses on a group of neighbouring tiles and shoves it a short way (a
   couple of tile-widths, turning it a little); any tile in its way is pushed aside, and pushes the tiles it meets
   in turn. Pushes start every so often in different parts of the pile, overlapping in time. Tiles only ever slide along the table:
   each is a solid w × 1.5w rectangle at its own angle and none ever overlaps another. If the tiles ahead are
   jammed, the hand moves on less (or waits) rather than squeezing them. Pushed tiles keep the angle they lie at,
   and once the mixing has loosened the pile, hands gather the stray tiles at its edge back in, so it keeps its size.
   Runs until stop(); resolves once the push in progress ends. */
function pushShuffle(ghosts, pile, keep = null) {
  // (keep: a box no tile may be pushed into, the start screen's words and button)
  const clear = () => !keep || !ghosts.some((g) => keep(g));
  const n = ghosts.length, GAP = 1, EPS = 0.01;  // px kept clear between tiles; rounding tolerance
  const hw = pile.w / 2 + GAP / 2, hh = pile.w * 0.75 + GAP / 2;
  const extOf = footExt(hw, hh, dropOf(pile.w));  // face plus its 3D edge, so no edge is drawn over a neighbour
  const norm = (g) => Math.hypot((g.x - pile.cx) / pile.rx, (g.y - pile.cy) / pile.ry);
  const spread = () => ghosts.reduce((m, g) => m + norm(g), 0) / n;
  const spread0 = spread();
  const edge0 = Math.max(...ghosts.map(norm));  // the pile's edge as it started

  /* how far b must move to be clear of a ({ x, y }), or null if they don't touch (separating-axis test) */
  function overlap(a, b) {
    const ra = (a.rot * Math.PI) / 180, rb = (b.rot * Math.PI) / 180;
    const axes = footAxes(ra, rb);
    const dx = b.x - a.x, dy = b.y - a.y;
    let best = Infinity, bx = 0, by = 0;
    for (const [ux, uy] of axes) {
      const ext = (r) => extOf(r, ux, uy);
      const d = dx * ux + dy * uy, o = ext(ra) + ext(rb) - Math.abs(d);
      if (o <= EPS) return null;  // touching (or a rounding error's worth) is fine
      if (o < best) { best = o; const sg = d < 0 ? -1 : 1, p = o + EPS; bx = ux * p * sg; by = uy * p * sg; }
    }
    return { x: bx, y: by };
  }
  const near = (a, b) => Math.abs(a.x - b.x) < pile.w * 2.5 && Math.abs(a.y - b.y) < pile.w * 2.5;
  // tiles bucketed by where they lie, so each one only checks the tiles around it instead of all of them
  const CELL = pile.w * 2.5;
  const cellOf = (g) => [Math.floor(g.x / CELL), Math.floor(g.y / CELL)];
  function buckets() {
    const m = new Map();
    ghosts.forEach((g, i) => { const [cx, cy] = cellOf(g), k = cx + "," + cy; if (!m.has(k)) m.set(k, []); m.get(k).push(i); });
    return m;
  }
  function around(m, g) {
    const [cx, cy] = cellOf(g), out = [];
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) { const b = m.get((cx + dx) + "," + (cy + dy)); if (b) out.push(...b); }
    return out.sort((a, b) => a - b);  // in tile order, as the full check went, so pushes resolve exactly the same way
  }
  /* how far b must move along (ux, uy) to be clear of a, or Infinity if moving that way can't clear it */
  function along(a, b, ux, uy) {
    const ra = (a.rot * Math.PI) / 180, rb = (b.rot * Math.PI) / 180;
    const axes = footAxes(ra, rb);
    const dx = b.x - a.x, dy = b.y - a.y;
    let best = Infinity;
    for (const [ax, ay] of axes) {
      const ext = (r) => extOf(r, ax, ay);
      const d = dx * ax + dy * ay, o = ext(ra) + ext(rb) - Math.abs(d);
      const rate = (ux * ax + uy * ay) * (d < 0 ? -1 : 1);  // how fast moving along u opens this gap
      if (rate > 0.05) best = Math.min(best, (o + EPS) / rate);
    }
    return best;
  }

  /* push every overlapping tile clear. Pushes travel outward from the hand: tiles under it never give way, and
     between two loose tiles the one further from the hand (in steps of touching tiles) gives way. Returns true
     once nothing overlaps. */
  function settle(held, dirOf) {
    for (let pass = 0; pass < 40; pass++) {
      const cells = buckets();
      const depth = new Array(n).fill(Infinity), queue = [...held];
      held.forEach((i) => { depth[i] = 0; });
      for (let q = 0; q < queue.length; q++) {
        const i = queue[q];
        for (const j of around(cells, ghosts[i])) {
          if (depth[j] !== Infinity || !near(ghosts[i], ghosts[j]) || !overlap(ghosts[i], ghosts[j])) continue;
          depth[j] = depth[i] + 1; queue.push(j);
        }
      }
      let moved = false;
      for (let i = 0; i < n; i++) for (const j of around(cells, ghosts[i])) {
        if (j <= i || (held.has(i) && held.has(j))) continue;
        const a = ghosts[i], b = ghosts[j];
        if (!near(a, b)) continue;
        const m = overlap(a, b);
        if (!m) continue;
        moved = true;
        // a tile the hand's group runs into is pushed on the way the hand is going (as a palm shoves it), so it
        // can't get wedged between two of the group's tiles; tiles further on are pushed the shortest way clear
        const hi = held.has(i), hj = held.has(j);
        if (hi || hj) {
          const [h, l] = hi ? [a, b] : [b, a];
          const [ux, uy] = dirOf(hi ? i : j);
          const t = along(h, l, ux, uy);
          if (t < pile.w * 3) { l.x += ux * t; l.y += uy * t; continue; }
        }
        if (depth[i] < depth[j]) { b.x += m.x; b.y += m.y; }
        else if (depth[j] < depth[i]) { a.x -= m.x; a.y -= m.y; }
        else { a.x -= m.x / 2; a.y -= m.y / 2; b.x += m.x / 2; b.y += m.y / 2; }
      }
      if (!moved) return true;
    }
    return false;
  }
  const snap = () => ghosts.map((g) => [g.x, g.y, g.rot]);
  const restore = (st) => st.forEach(([x, y, rot], i) => Object.assign(ghosts[i], { x, y, rot }));

  /* A new hand: where it presses, which tiles move with it, and which way. Avoids tiles another hand is already
     moving, and keeps a little away from the other hands. Returns null if there's no room for one right now. */
  function newHand(busy, others) {
    let a0, hand, tang, dist;
    const spin = (Math.random() - 0.5) * 30;
    // which way the pile as a whole has drifted (px), and any tile that has strayed past its edge
    const free = [...ghosts.keys()].filter((i) => !busy.has(i));
    const mx = ghosts.reduce((m, g) => m + g.x, 0) / n - pile.cx, my = ghosts.reduce((m, g) => m + g.y, 0) / n - pile.cy;
    const drift = Math.hypot(mx, my);
    const strays = free.filter((i) => norm(ghosts[i]) > edge0 * 1.02).sort((i, j) => norm(ghosts[j]) - norm(ghosts[i]));
    for (let attempt = 0; attempt < 6; attempt++) {
      if (strays.length && attempt < 3) {
        // a stray first: brought straight back inside the pile's edge
        const out = ghosts[strays[Math.min(attempt, strays.length - 1)]];
        hand = { x: out.x, y: out.y };
        tang = Math.atan2(pile.cy - out.y, pile.cx - out.x) + (Math.random() - 0.5) * 0.3;
        dist = Math.min(4, Math.max(1.8, (norm(out) - edge0 * 0.8) * Math.min(pile.rx, pile.ry) / pile.w)) * pile.w;
      } else if (drift > pile.w * 0.4) {
        // the pile has drifted one way: tiles on that side are pushed back towards the middle
        const ux = mx / drift, uy = my / drift;
        const side = free.slice().sort((i, j) => ((ghosts[j].x - pile.cx) * ux + (ghosts[j].y - pile.cy) * uy) - ((ghosts[i].x - pile.cx) * ux + (ghosts[i].y - pile.cy) * uy));
        const g = ghosts[side[Math.floor(Math.random() * Math.min(6, side.length))]];
        if (!g) return null;
        hand = { x: g.x, y: g.y };
        tang = Math.atan2(-uy, -ux) + (Math.random() - 0.5) * 0.5;
        dist = (2 + Math.random()) * pile.w;
      } else if (spread() > spread0 * 1.04 && Math.random() < 0.75) {
        // gathering: once the mixing has loosened the pile, a hand sweeps stray tiles at its edge back in
        const out = ghosts.filter((g, i) => !busy.has(i)).sort((a, b) => norm(b) - norm(a))[Math.floor(Math.random() * 4)];
        if (!out) return null;
        hand = { x: out.x, y: out.y };
        tang = Math.atan2(pile.cy - out.y, pile.cx - out.x) + (Math.random() - 0.5) * 0.5;
        dist = Math.min(4, Math.max(1.6, (norm(out) - 0.5) * 5)) * pile.w;
      } else {
        // mixing: a spot in the pile, a group pushed a couple of tile-widths, mostly round the pile (nearer the
        // edge, a little more inward)
        a0 = Math.random() * Math.PI * 2;
        const rr = 0.2 + Math.random() * 0.6;
        hand = { x: pile.cx + Math.cos(a0) * rr * pile.rx, y: pile.cy + Math.sin(a0) * rr * pile.ry };
        const side = (Math.random() < 0.5 ? 1 : -1) * (Math.PI / 2) * (1.15 - rr) + (Math.random() - 0.5) * 0.6;
        // from straight in (side 0) to round the pile (side ±90°); if the pile has drawn in tighter than it started,
        // from straight out instead, so it keeps its size both ways
        tang = a0 + (spread() < spread0 * 0.94 ? 0 : Math.PI) + side;
        if (drift > pile.w * 0.15) {
          // lean the push against any drift, so mixing never carries the pile off one way
          const lean = Math.min(1.2, drift / pile.w);
          const vx = Math.cos(tang) - (mx / drift) * lean, vy = Math.sin(tang) - (my / drift) * lean;
          tang = Math.atan2(vy, vx);
        }
        dist = (1.8 + Math.random() * 1.4) * pile.w;
      }
      if (others.every((o) => Math.hypot(o.x - hand.x, o.y - hand.y) > pile.w * 5)) break;
      if (attempt === 5) return null;
    }
    // everything under the palm moves with it: the few tiles nearest the hand, plus any tile that sits among them
    // (otherwise one left behind in the middle of the group would be squeezed from both sides)
    const byDist = [...ghosts.keys()].filter((i) => !busy.has(i))
      .sort((i, j) => Math.hypot(ghosts[i].x - hand.x, ghosts[i].y - hand.y) - Math.hypot(ghosts[j].x - hand.x, ghosts[j].y - hand.y));
    let group = byDist.slice(0, 4 + Math.floor(Math.random() * 4));
    for (let grew = true; grew;) {
      const cx0 = group.reduce((m, i) => m + ghosts[i].x, 0) / group.length, cy0 = group.reduce((m, i) => m + ghosts[i].y, 0) / group.length;
      const reach = Math.max(...group.map((i) => Math.hypot(ghosts[i].x - cx0, ghosts[i].y - cy0))) + pile.w * 0.6;
      const more = byDist.filter((i) => !group.includes(i) && Math.hypot(ghosts[i].x - cx0, ghosts[i].y - cy0) < reach);
      grew = more.length > 0 && group.length < 12;
      if (grew) group = group.concat(more).slice(0, 12);
    }
    const k = group.length;
    const from = group.map((i) => ({ x: ghosts[i].x, y: ghosts[i].y, rot: ghosts[i].rot }));
    const gx = from.reduce((m, f) => m + f.x, 0) / k, gy = from.reduce((m, f) => m + f.y, 0) / k;
    const dur = 650 + Math.random() * 250;
    shuffleRattle(dur / 1000, 6);
    return {
      x: hand.x, y: hand.y, group, dir: [Math.cos(tang), Math.sin(tang)], dur, age: 0, done: 0,
      // the group moves as one piece: along the push, turning a little about its middle
      place(e) {
        const ph = (spin * e * Math.PI) / 180, c = Math.cos(ph), sn = Math.sin(ph);
        const ox = Math.cos(tang) * dist * e, oy = Math.sin(tang) * dist * e;
        group.forEach((gi, m) => {
          const dx = from[m].x - gx, dy = from[m].y - gy;
          Object.assign(ghosts[gi], { x: gx + dx * c - dy * sn + ox, y: gy + dx * sn + dy * c + oy, rot: from[m].rot + spin * e });
        });
      },
    };
  }

  // Several hands at once: a new push starts every so often, often before the last has finished (at most three
  // going at a time). Every frame each hand moves on as far as it can without squeezing any tile, so if two
  // groups would run into each other, one of them simply waits.
  const hands = [];
  let running = true, nextStart = performance.now() + 350, stopped;
  const finished = new Promise((r) => { stopped = r; });
  let state = snap();
  const ease = (p) => (p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2);
  // a tile shoved aside by a group glides the last bit of the way (about 30ms) instead of snapping; tiles under a
  // hand are drawn exactly where they are, so the pushing itself stays crisp
  const shown = ghosts.map((g) => ({ x: g.x, y: g.y, rot: g.rot }));
  const draw = (dt, held) => {
    const k = 1 - Math.exp(-dt / 30);
    let still = true;
    ghosts.forEach((g, i) => {
      const d = shown[i], ex = g.x - d.x, ey = g.y - d.y, er = g.rot - d.rot;
      if (held.has(i) || (Math.abs(ex) < 0.05 && Math.abs(ey) < 0.05 && Math.abs(er) < 0.05)) { if (d.x !== g.x || d.y !== g.y || d.rot !== g.rot) { Object.assign(d, { x: g.x, y: g.y, rot: g.rot }); setPlace(g); } return; }
      still = false;
      d.x += ex * k; d.y += ey * k; d.rot += er * k;
      setPlace(Object.assign({}, g, d));
    });
    return still;
  };
  let last = performance.now();
  const frame = (now) => {
    const dt = Math.min(50, now - last);  // a long pause (a background tab) doesn't turn into one big step
    last = now;
    if (running && now >= nextStart && hands.length < 3) {
      const busy = new Set(hands.flatMap((h) => h.group));
      const h = newHand(busy, hands);
      if (h) hands.push(h);
      nextStart = now + 280 + Math.random() * 420;
    }
    const owner = new Map();
    hands.forEach((h) => h.group.forEach((i) => owner.set(i, h)));
    const held = new Set(owner.keys());
    const dirOf = (i) => owner.get(i).dir;
    for (const h of shuffle(hands.slice())) {
      // the push keeps to its own clock, as before. If it was held up, it catches up at no more than three times
      // its fastest pace, so it hurries rather than jumps. It tries all the way, then half, then a quarter; if even
      // that would squeeze a tile it waits this frame. Once this frame has used its share of time, the hands left
      // wait for the next one, so a frame never stalls
      h.age += dt;
      const e = ease(Math.min(1, h.age / h.dur)), target = Math.min(e, h.done + (6 * dt) / h.dur);
      for (const tryE of performance.now() - now > 10 ? [] : [target, h.done + (target - h.done) / 2, h.done + (target - h.done) / 4]) {
        restore(state);
        h.place(tryE);
        // two hands' groups can't push each other: if this one would touch another's, it waits
        const blocked = h.group.some((i) => hands.some((o) => o !== h && o.group.some((j) => near(ghosts[i], ghosts[j]) && overlap(ghosts[i], ghosts[j]))));
        if (!blocked && settle(held, dirOf) && clear()) { h.done = tryE; state = snap(); break; }
      }
      restore(state);
      if (h.done >= 0.999 || h.age > h.dur * 1.6) h.over = true;  // there, or held up long enough to leave it
    }
    for (let q = hands.length - 1; q >= 0; q--) if (hands[q].over) hands.splice(q, 1);
    const still = draw(dt, held);
    if (running || hands.length || !still) requestAnimationFrame(frame);
    else { ghosts.forEach(setPlace); stopped(); }
  };
  requestAnimationFrame(frame);
  // Start pressed: no new hands; the pushes already going finish
  return { stop: () => { running = false; return finished; } };
}

/* Hands mixing the pile with real physics (Rapier, as the dice): every tile is a solid block sliding on the table,
   slowed by the table's friction, and tiles knock into and shove each other as real ones do. A hand presses on a
   group of neighbouring tiles and drags it a couple of tile-widths, turning it a little; whatever it runs into is
   shoved along, turns as it's hit off-centre, and slides to a stop. The hands are chosen as pushShuffle's are (mixing
   round the pile, gathering strays back, leaning against drift), so the pile keeps its size and place. Tiles never
   leave the table, never ride over each other, and stay out of `keep` (the start screen's words and button).
   Falls back to pushShuffle if the physics can't load. Runs until stop(); resolves once the tiles have come to rest. */
function physicsShuffle(ghosts, pile, keep = null) {
  let running = true, inner = null, stopped;
  const finished = new Promise((r) => { stopped = r; });
  (async () => {
    let RAPIER;
    try { ({ default: RAPIER } = await import("rapier")); await RAPIER.init(); }
    catch { if (running) { inner = pushShuffle(ghosts, pile, keep); } else stopped(); return; }
    if (!running) { stopped(); return; }
    inner = run(RAPIER);
  })();
  return { stop: async () => { running = false; if (inner) await inner.stop(); else await finished; } };

  function run(RAPIER) {
    const n = ghosts.length, U = pile.w;   // (in the physics, a tile is 1 wide)
    const t3 = document.documentElement.classList.contains("t3");   // (flat tiles draw their edge below them: room for it)
    const GAP = 0.03, hw = 0.5 + GAP, hh = 0.75 + GAP + (t3 ? 0 : dropOf(U) / U / 2);
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 120;
    const yaw = (deg) => { const a = -deg * Math.PI / 360; return { x: 0, y: Math.sin(a), z: 0, w: Math.cos(a) }; };
    const degOf = (q) => -Math.atan2(q.y, q.w) * 360 / Math.PI;
    const bodies = ghosts.map((g) => {
      const b = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(g.x / U, 0, g.y / U).setRotation(yaw(g.rot))
        .setLinearDamping(5.5).setAngularDamping(7).enabledTranslations(true, false, true).enabledRotations(false, true, false).setCanSleep(true));
      world.createCollider(RAPIER.ColliderDesc.cuboid(hw, 0.3, hh).setFriction(0.25).setRestitution(0.08), b);
      return b;
    });
    const cx = pile.cx / U, cy = pile.cy / U, rx = pile.rx / U, ry = pile.ry / U;
    const pos = (i) => { const p = bodies[i].translation(); return { x: p.x, y: p.z }; };
    const norm = (i) => { const p = pos(i); return Math.hypot((p.x - cx) / rx, (p.y - cy) / ry); };
    const spread = () => { let m = 0; for (let i = 0; i < n; i++) m += norm(i); return m / n; };
    const spread0 = spread(), edge0 = Math.max(...ghosts.map((g, i) => norm(i)));
    const inKeep = (x, y) => !!keep && keep({ x: x * U, y: y * U });

    /* a new hand: where it presses, which way it goes and how far (as pushShuffle chooses), and the tiles under it */
    function newHand(busy, others) {
      let hand, tang, dist;
      const free = [...Array(n).keys()].filter((i) => !busy.has(i));
      let mx = 0, my = 0; for (let i = 0; i < n; i++) { const p = pos(i); mx += p.x; my += p.y; }
      mx = mx / n - cx; my = my / n - cy;
      const drift = Math.hypot(mx, my);
      const strays = free.filter((i) => norm(i) > edge0 * 1.02).sort((i, j) => norm(j) - norm(i));
      for (let attempt = 0; attempt < 6; attempt++) {
        if (strays.length && attempt < 3) {
          const out = pos(strays[Math.min(attempt, strays.length - 1)]);
          hand = out; tang = Math.atan2(cy - out.y, cx - out.x) + (Math.random() - 0.5) * 0.3;
          dist = Math.min(4, Math.max(1.8, (Math.hypot((out.x - cx) / rx, (out.y - cy) / ry) - edge0 * 0.8) * Math.min(rx, ry)));
        } else if (drift > 0.4) {
          const ux = mx / drift, uy = my / drift;
          const side = free.slice().sort((i, j) => ((pos(j).x - cx) * ux + (pos(j).y - cy) * uy) - ((pos(i).x - cx) * ux + (pos(i).y - cy) * uy));
          if (!side.length) return null;
          hand = pos(side[Math.floor(Math.random() * Math.min(6, side.length))]);
          tang = Math.atan2(-uy, -ux) + (Math.random() - 0.5) * 0.5; dist = 2 + Math.random();
        } else if (spread() > spread0 * 1.04 && Math.random() < 0.75) {
          const out = free.sort((i, j) => norm(j) - norm(i))[Math.floor(Math.random() * 4)];
          if (out === undefined) return null;
          hand = pos(out); tang = Math.atan2(cy - hand.y, cx - hand.x) + (Math.random() - 0.5) * 0.5;
          dist = Math.min(4, Math.max(1.6, (norm(out) - 0.5) * 5));
        } else {
          const a0 = Math.random() * Math.PI * 2, rr = 0.2 + Math.random() * 0.6;
          hand = { x: cx + Math.cos(a0) * rr * rx, y: cy + Math.sin(a0) * rr * ry };
          const side = (Math.random() < 0.5 ? 1 : -1) * (Math.PI / 2) * (1.15 - rr) + (Math.random() - 0.5) * 0.6;
          tang = a0 + (spread() < spread0 * 0.94 ? 0 : Math.PI) + side;
          if (drift > 0.15) {
            const lean = Math.min(1.2, drift), vx = Math.cos(tang) - (mx / drift) * lean, vy = Math.sin(tang) - (my / drift) * lean;
            tang = Math.atan2(vy, vx);
          }
          dist = 1.8 + Math.random() * 1.4;
        }
        if (others.every((o) => Math.hypot(o.x - hand.x, o.y - hand.y) > 5)) break;
        if (attempt === 5) return null;
      }
      // (the palm: the few tiles nearest it, and any that sit among them)
      const byDist = free.sort((i, j) => Math.hypot(pos(i).x - hand.x, pos(i).y - hand.y) - Math.hypot(pos(j).x - hand.x, pos(j).y - hand.y));
      const group = byDist.slice(0, 4 + Math.floor(Math.random() * 4));
      const from = group.map((i) => ({ ...pos(i), r: degOf(bodies[i].rotation()) }));
      const gx = from.reduce((m, f) => m + f.x, 0) / group.length, gy = from.reduce((m, f) => m + f.y, 0) / group.length;
      const dur = 650 + Math.random() * 250, spin = (Math.random() - 0.5) * 30;
      shuffleRattle(dur / 1000, 6);
      return { x: hand.x, y: hand.y, group, from, gx, gy, tang, dist, dur, spin, age: 0 };
    }
    const ease = (p) => (p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2);
    // where a hand wants each of its tiles at time e: the group dragged along, turning about its middle
    function want(h, m, e) {
      const ph = h.spin * e * Math.PI / 180, c = Math.cos(ph), s = Math.sin(ph), f = h.from[m];
      const dx = f.x - h.gx, dy = f.y - h.gy;
      return { x: h.gx + dx * c - dy * s + Math.cos(h.tang) * h.dist * e, y: h.gy + dx * s + dy * c + Math.sin(h.tang) * h.dist * e, r: f.r + h.spin * e };
    }
    const hands = [];
    let nextStart = performance.now() + 350, last = performance.now(), acc = 0, quiet = 0;
    const STEP = 1000 / 120, GRIP = 0.05;   // (s: how quickly the palm's tiles catch up with it)
    function frame(now) {
      const dt = Math.min(50, now - last); last = now;
      if (running && now >= nextStart && hands.length < 3) {
        const h = newHand(new Set(hands.flatMap((x) => x.group)), hands);
        if (h) hands.push(h);
        nextStart = now + 280 + Math.random() * 420;
      }
      for (acc += dt; acc >= STEP; acc -= STEP) {
        for (const h of hands) {
          h.age += STEP;
          const e = ease(Math.min(1, h.age / h.dur));
          h.group.forEach((i, m) => {
            const b = bodies[i], w = want(h, m, e), p = b.translation(), r = degOf(b.rotation());
            // (the palm drags its tiles: they're pulled towards where it has them, not put there, so a jam slows it)
            let vx = (w.x - p.x) / GRIP, vy = (w.y - p.z) / GRIP;
            const sp = Math.hypot(vx, vy), MAXV = 9; if (sp > MAXV) { vx *= MAXV / sp; vy *= MAXV / sp; }
            let dr = w.r - r; dr -= Math.round(dr / 360) * 360;
            b.setLinvel({ x: vx, y: 0, z: vy }, true); b.setAngvel({ x: 0, y: -dr * Math.PI / 180 / GRIP * 0.5, z: 0 }, true);
          });
        }
        for (let q = hands.length - 1; q >= 0; q--) if (hands[q].age >= hands[q].dur) hands.splice(q, 1);
        // the words and the button: a tile that slides in is nudged back out the shortest way
        if (keep) for (let i = 0; i < n; i++) {
          const p = bodies[i].translation();
          if (!inKeep(p.x, p.z)) continue;
          let best = null;
          for (let d = 0.25; d < 6 && !best; d += 0.25) for (let a = 0; a < 8; a++) {
            const ux = Math.cos(a * Math.PI / 4), uy = Math.sin(a * Math.PI / 4);
            if (!inKeep(p.x + ux * d, p.z + uy * d)) { best = [ux, uy]; break; }
          }
          if (best) bodies[i].setLinvel({ x: best[0] * 4, y: 0, z: best[1] * 4 }, true);
        }
        world.step();
      }
      // the page's tiles follow the physics (the 3D tiles follow the page)
      let moving = false;
      bodies.forEach((b, i) => {
        const p = b.translation(), g = ghosts[i], r = degOf(b.rotation());
        if (!b.isSleeping()) { const l = b.linvel(); if (Math.hypot(l.x, l.z) > 0.03) moving = true; }
        if (Math.abs(g.x - p.x * U) < 0.05 && Math.abs(g.y - p.z * U) < 0.05 && Math.abs(g.rot - r) < 0.05) return;
        g.x = p.x * U; g.y = p.z * U; g.rot = r; setPlace(g);
      });
      quiet = moving || hands.length ? 0 : quiet + dt;
      if (running || hands.length || quiet < 120) requestAnimationFrame(frame);
      else { world.free(); stopped(); }
    }
    requestAnimationFrame(frame);
    return { stop: () => { running = false; return finished; } };
  }
}

/* NOT USED right now (kept for another time): the swirl.
   Hands mixing the tiles, like at a real table, where tiles only slide along it and never over or under each other.
   The tiles lie in loose bands round the middle (irregular gaps and offsets, so it still looks scattered), and
   the hands swirl the bands slowly round, neighbouring bands opposite ways, so tiles slide past each other.
   No tile can ever touch another: bands are far enough apart that no tile reaches the next band whatever their
   angles, and tiles within a band keep their spacing as it turns. Runs until stop(); resolves once the tiles
   have glided to a stop. */
// eslint-disable-next-line no-unused-vars
function swirlShuffle(ghosts, pile) {
  const n = ghosts.length, TAU = Math.PI * 2;
  const cx = pile.cx, cy = pile.cy;
  const maxR = Math.min(innerWidth / 2 - 16, Math.max(pile.rx, pile.ry) * 1.05);

  // the bands for tile width w: f = a tile's reach from its centre (half its diagonal, plus a hair), each band
  // `jit` deep, bands 2f apart so nothing in one can reach the next
  const plan = (w) => {
    const f = Math.hypot(w / 2, w * 0.75) * 1.04, jit = w * 0.3, P = 2 * f + jit;
    const bands = [];
    let cap = 0;
    for (let k = 0; cap < n; k++) {
      const rho = P * 0.9 + k * P, min = 2 * Math.asin(Math.min(1, f / (rho - jit / 2))) * 1.03;
      const room = Math.floor(TAU / (min * 1.12));  // room for this many, with space to spare for hops
      bands.push({ rho, min, room, phi: 0, dir: k % 2 ? -1 : 1 });  // neighbouring bands drift opposite ways
      cap += room;
    }
    return { f, jit, bands, outer: bands[bands.length - 1].rho + jit / 2 + f };
  };
  let w = pile.w * 1.15, P0;
  while ((P0 = plan(w)).outer > maxR && w > 8) w -= 0.25;
  const { f, jit, bands } = P0;
  pile.bottom = cy + P0.outer;  // the Start button goes below this
  const s = w / GHOST_W;

  // share the tiles out (in proportion to room) and lay each band out with random gaps
  const total = bands.reduce((m, b) => m + b.room, 0);
  let left = n;
  const tiles = ghosts.map((g) => ({ g, band: 0, th: 0, r: 0, rot0: g.rot }));
  let ti = 0;
  bands.forEach((b, k) => {
    const m = k === bands.length - 1 ? left : Math.min(left, Math.round((b.room / total) * n));
    left -= m;
    const slack = TAU - m * b.min;
    const cuts = Array.from({ length: m }, () => Math.random());
    const sum = cuts.reduce((a, c) => a + c, 0) || 1;
    let th = Math.random() * TAU;
    for (let q = 0; q < m; q++) {
      Object.assign(tiles[ti++], { band: k, th, r: b.rho + (Math.random() - 0.5) * jit });
      th += b.min + (slack * cuts[q]) / sum;
    }
  });
  const pos = (t) => {
    const b = bands[t.band], a = t.th + b.phi;
    return { x: cx + Math.cos(a) * t.r, y: cy + Math.sin(a) * t.r, rot: t.rot0 + (b.phi * 180) / Math.PI, s };
  };
  const draw = () => tiles.forEach((t) => { Object.assign(t.g, pos(t)); setPlace(t.g); });
  draw();


  // the hands swirl the bands slowly and steadily, neighbouring bands opposite ways. Every few seconds a band eases
  // to a new pace (now and then slowing to a stop and turning back), so the swirl never looks mechanical.
  // Speeds are in tile-widths a second along the band.
  const speed = bands.map((b, k) => ({ v: 0, target: (k % 2 ? -1 : 1) * (0.5 + Math.random() * 0.5), next: 0 }));
  let running = true, done;
  const finished = new Promise((r) => { done = r; });
  let last = 0, t = 0;
  function frame(now) {
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now; t += dt;
    let moving = false;
    bands.forEach((b, k) => {
      const sp = speed[k];
      if (running && t > sp.next) {
        const keep = Math.random() < 0.85 ? Math.sign(sp.target) || 1 : -Math.sign(sp.target);
        sp.target = keep * (0.4 + Math.random() * 0.6);
        sp.next = t + 2.5 + Math.random() * 3;
      }
      const goal = running ? sp.target : 0;
      sp.v += (goal - sp.v) * Math.min(1, dt * (running ? 0.8 : 5));  // ease to the new pace (quickly to a stop)
      b.phi += ((sp.v * w) / b.rho) * dt;
      if (Math.abs(sp.v) > 0.01) moving = true;
    });
    draw();
    if (running || moving) requestAnimationFrame(frame); else done();
  }
  // let the tiles finish fading in, then start swirling (it builds up gently from still)
  setTimeout(() => requestAnimationFrame(frame), 500);
  return { stop: () => { running = false; return finished; } };
}

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/* Scatter n tiles (w wide, 1.5w tall, plus their 3D edge) at any angle across an rx × ry oval with none touching. */
function swirl(n, w, rx, ry) {
  const margin = w * 0.08;
  const extOf = footExt(w / 2 + margin / 2, w * 0.75 + margin / 2, dropOf(w));
  const apart = (a, b) => {  // separating-axis test on the two footprints
    const ra = (a.rot * Math.PI) / 180, rb = (b.rot * Math.PI) / 180, dx = b.x - a.x, dy = b.y - a.y;
    return footAxes(ra, rb).some(([ux, uy]) => extOf(ra, ux, uy) + extOf(rb, ux, uy) <= Math.abs(dx * ux + dy * uy));
  };
  const placed = [];
  let grow = 1;
  while (placed.length < n) {
    let ok = false;
    for (let tries = 0; tries < 400 && !ok; tries++) {
      const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random());
      const t = { x: Math.cos(a) * d * rx * grow, y: Math.sin(a) * d * ry * grow, rot: Math.random() * 360 - 180 };
      if (placed.every((q) => apart(t, q))) { placed.push(t); ok = true; }
    }
    if (!ok) grow *= 1.05;  // crowded: let the pile spread a little
  }
  return placed;
}

/* The new table's tiles, grouped by player (each player's hand and flowers), then anything else
   (the wall). All of them are dealt in the same single move. */
function dealOrder() {
  const byPlayer = [0, 1, 2, 3].map((p) => {
    const sel = p === 0 ? "#meExposed .tile, #hand .tile" : `.seat[data-p="${p}"] .tile`;
    return [...document.querySelectorAll(sel)];
  });
  const order = [];
  const taken = new Set();
  for (let round = 0; round < 4; round++) {
    const n = round < 3 ? 4 : 2;
    for (const tiles of byPlayer) tiles.splice(0, n).forEach((t) => { order.push(t); taken.add(t); });
  }
  for (const tiles of byPlayer) tiles.forEach((t) => { order.push(t); taken.add(t); });
  visibleTiles().forEach((t) => { if (!taken.has(t)) order.push(t); });
  return order;
}

/* Where the pile goes: the middle of the table. Its tiles are the same size as the opponents' tiles in play
   (--opp), so the deal doesn't shrink or swell them much; the oval grows to fit n of them without touching, up to
   most of the screen (above the Start button). With `fewer` (the start screen), if n won't fit at that size it
   shows as many as do; otherwise (a new game, where every tile on the table must gather) the tiles shrink to fit. */
function pileLayout(n, fewer = false, area = null) {
  // phones: centred in the screen; larger screens: the middle of the table.
  // `area` (the start screen): fill this box instead ({ left, top, width, height }; it may run off the top)
  const phone = matchMedia("(max-width: 600px)").matches;
  const c = area || (phone ? { left: 0, top: 0, width: innerWidth, height: innerHeight }
    : document.querySelector(".felt")?.getBoundingClientRect() ?? { left: 0, top: 0, width: innerWidth, height: innerHeight });
  const cx = c.left + c.width / 2, cy = area ? c.top + c.height / 2 : phone ? innerHeight * 0.46 : Math.min(c.top + c.height / 2, innerHeight * 0.42);
  const maxW = Math.min(c.width || innerWidth, innerWidth - 32) * 0.9;
  // room below for the Start button (36px gap + 48px button + a margin), or the whole box when given one
  const maxH = area ? c.height : Math.max(120, 2 * Math.min(cy - 16, innerHeight - cy - 36 - 48 - 24));
  const opp = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--opp")) || GHOST_W;
  const target = Math.min(GHOST_W, opp);
  const PACK = 1.5 * 2.6;  // area each tile needs in the swirl, in tile-widths squared
  // the oval n tiles of the target size need (a little wider than tall), within the room there is
  let rx = Math.sqrt((n * PACK * target * target) / (Math.PI * 0.74)), ry = rx * 0.74;
  if (rx > maxW / 2) { rx = maxW / 2; ry = Math.min(maxH / 2, (n * PACK * target * target) / (Math.PI * rx)); }
  if (ry > maxH / 2) { ry = maxH / 2; rx = Math.min(maxW / 2, (n * PACK * target * target) / (Math.PI * ry)); }
  let w = Math.min(target, Math.sqrt((Math.PI * rx * ry) / (n * PACK)));
  if (fewer && w < target) { w = target; n = Math.max(12, Math.floor((Math.PI * rx * ry) / (PACK * w * w))); }
  const slots = swirl(n, w, rx, ry).map((t) => ({ x: cx + t.x, y: cy + t.y, rot: t.rot, s: w / GHOST_W }));
  slots.sort((a, b) => a.y - b.y);  // dealing takes tiles from the far side of the pile first
  return { cx, cy, rx, ry, w, slots };
}

// the notch / status bar's height (env(safe-area-inset-top), read through a probe)
function safeTop() {
  const p = document.createElement("div");
  p.style.cssText = "position:fixed;top:0;height:0;padding-top:env(safe-area-inset-top);visibility:hidden";
  document.body.append(p);
  const h = p.offsetHeight; p.remove();
  return h;
}

function newLayer() {
  const layer = document.createElement("div");
  layer.className = "deal-layer";
  document.body.appendChild(layer);
  return layer;
}

/* The new game appears underneath (still hidden); in one move every tile goes to its place (each player's
   hand, everything left over onto the wall), your tiles turn face up, then the real table takes over. */
async function dealFromPile(layer, ghosts, pile, startNew, hooks) {
  const body = document.body;
  const dice = !!hooks.useDice?.();   // ("Determine dealer" on: everyone is dealt 13, face down, then the dice)
  body.classList.remove("words-out");
  startNew();
  if (dice) diceSetup(hooks);
  await frame();
  if (hooks.beforeDeal) await hooks.beforeDeal();
  const sheet = document.getElementById("sheet");
  layer.classList.add("flying");  // tiles in flight: under the table, the sheet and the buttons
  body.classList.remove("mixing");   // (the view tips back to the game's as the tiles fly to the players)
  shuffleRattle(0.6, 24);  // tiles landing in front of each player
  const targets = dealOrder();
  while (ghosts.length < targets.length) ghosts.push(makeGhost(layer, { x: pile.cx, y: pile.cy, w: pile.w, rot: 0 }, "", true));
  const spare = ghosts.splice(targets.length);
  // your own tiles fly on top of everyone else's: the stand-ins headed for your hand move up to a layer of their own
  const mineLayer = newLayer();
  mineLayer.classList.add("flying");
  mineLayer.style.zIndex = 21;   // (just over the sheet, 20)
  targets.forEach((t, i) => { if (sheet?.contains(t)) mineLayer.append(ghosts[i].el); });
  const wallTile = document.querySelector("#discards .dstack.wall .tile");
  const wallAt = wallTile ? place(wallTile) : null;
  await Promise.all([
    ...targets.map((t, i) => {
      const p = place(t);
      return move(ghosts[i], { x: p.x, y: p.y, rot: p.rot, s: p.w / GHOST_W }, 560, Math.random() * 90);
    }),
    ...spare.map((g) => (wallAt
      ? move(g, { x: wallAt.x, y: wallAt.y, rot: wallAt.rot, s: wallAt.w / GHOST_W }, 560, Math.random() * 90)
      : Promise.resolve()).then(() => g.el.remove())),
  ]);
  const mine = new Set([...document.querySelectorAll("#hand .tile, #meExposed .tile")]);
  await Promise.all(targets.map((t, i) => (mine.has(t) && !t.classList.contains("back") ? (ghosts[i].el.dataset.k = t.dataset.k, flip(ghosts[i], t.innerHTML, false, i % 14 * 25)) : null)));
  body.classList.remove("dealing-hide", "table-ready");
  layer.remove(); mineLayer.remove();
  // (stand-ins for your old hand fly in the other layer, which stays up until the dice are done: they go now too,
  // or they'd sit doubled over the real tiles through the dice)
  ghosts.forEach((g) => g.el.remove());
  if (dice) { body.classList.add("dice-seated"); return diceRoll(newLayer(), hooks); }
  body.classList.add("undealing");  // buttons and labels fade back in, last
  body.classList.remove("dealing", "coach-here");
  setTimeout(() => body.classList.remove("undealing"), 450);
}

/* New game: clear the table, gather every tile into the swirl, flip it face down, then deal. */
export async function dealAnimation(startNew, hooks = {}) {
  // (after the walkthrough's Let's practice: no shuffle or deal, straight to the practice hand, ui.js)
  if (hooks.straight?.()) { document.body.classList.add("dealing"); return diceStart(newLayer(), startNew, hooks); }
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    if (hooks.useDice?.()) { document.body.classList.add("dealing"); return diceStart(newLayer(), startNew, hooks); }
    startNew(); return;
  }
  const body = document.body;
  const layer = newLayer();
  // your own tiles (in the phone's sheet) get a layer above the sheet, so they can leave it as it goes down;
  // everyone else's stay under the sheet
  const top = newLayer();
  top.classList.add("flying");
  top.style.zIndex = 21;  // (just over the sheet, 20; under the buttons and the coach)
  const sheet = document.getElementById("sheet");

  // 1. buttons and labels fade away; the real tiles hand over to stand-ins. In 3D the view turns to straight down from
  //    above while the tiles are mixed (body.mixing: js/tiles3d.js), and back as they're dealt
  body.classList.add("dealing", "mixing");
  const ghosts = visibleTiles().map((t) => {
    const back = t.classList.contains("back") || t.classList.contains("face-down");
    const mine = !!sheet?.contains(t);
    return { g: makeGhost(mine ? top : layer, place(t), t.innerHTML, back, t.dataset.k), back, mine };
  });
  body.classList.add("dealing-hide");
  await wait(280);

  // 2. every tile slides into the middle in a "mid-shuffle swirl": scattered at every angle across an
  //    oval, like hands mixing the tiles, but never touching. Your own tiles take the spots nearest the centre.
  const all = ghosts.map((x) => x.g);
  const pile = pileLayout(all.length);
  const byCentre = [...pile.slots.keys()].sort((a, b) =>
    Math.hypot(pile.slots[a].x - pile.cx, pile.slots[a].y - pile.cy) - Math.hypot(pile.slots[b].x - pile.cx, pile.slots[b].y - pile.cy));
  const mineIdx = [...all.keys()].filter((i) => ghosts[i].mine);
  const otherIdx = [...all.keys()].filter((i) => !ghosts[i].mine).sort(() => Math.random() - 0.5);
  const slotOf = new Map();
  mineIdx.forEach((gi, k) => slotOf.set(gi, byCentre[k]));
  const rest = byCentre.slice(mineIdx.length).sort(() => Math.random() - 0.5);
  otherIdx.forEach((gi, k) => slotOf.set(gi, rest[k]));
  // `order` = ghosts in slot order (the deal takes tiles from the far side of the pile first)
  const order = [...all.keys()].sort((a, b) => slotOf.get(a) - slotOf.get(b));
  shuffleRattle(1.05, Math.min(60, all.length));  // the clatter of tiles being swept together and mixed
  await Promise.all([
    ...[...mineIdx, ...otherIdx].map((gi, i) => move(all[gi], pile.slots[slotOf.get(gi)], 600, Math.min(i * 8, 420))),
  ]);

  // 3. the whole pile flips face down, a wave across it
  await Promise.all(ghosts.map((x, i) => (x.back ? null : flip(x.g, "", true, Math.min(order.indexOf(i) * 6, 360)))));
  await wait(150);

  // 4–5. deal
  await dealFromPile(layer, order.map((gi) => all[gi]), pile, startNew, hooks);
  top.remove();
}

/* First visit: the table starts as a face-up pile, slowly swirling, with a "Start new game" button under it.
   Pressing it stops the swirl, flips the pile face down and deals the game (`startNew` renders it underneath).
   Resolves once the real table is showing. */
export async function introDeal(startNew, hooks = {}) {
  const body = document.body;
  body.classList.add("dealing", "dealing-hide");
  const layer = newLayer();
  // Versions of the start screen, to try side by side before one becomes the site's (?start=…): the current one
  // (a big pile running off the top, the name and Start new game), and "pile" (a pile in the middle with the Coach
  // tile resting against it, then the name, what the game is, and Start new game)
  const START = hooks.start ?? null;   // (ui.js: only on the preview site)
  let started, pile, words;
  // (the phone layout's start screen: see below)
  const PM = document.documentElement.classList.contains("pm");
  try { CSS.registerProperty({ name: "--lc-lift", syntax: "<number>", inherits: true, initialValue: "1" }); } catch { /* registered already, or not supported: she lifts in one step */ }
  // (how far she's turned to face you, once out of the pile: 0 lying as the table's tiles do, 1 face up to you: js/tiles3d.js)
  try { CSS.registerProperty({ name: "--lc-face", syntax: "<number>", inherits: true, initialValue: "0" }); } catch { /* as above */ }
  // (her lean on the start screen, so she can turn smoothly to the game's on her way to her corner: css)
  try { CSS.registerProperty({ name: "--lc-lean", syntax: "<angle>", inherits: true, initialValue: "0deg" }); } catch { /* as above */ }
  // she never lies upside down in the pile: her tile's angle there, taken the right way up (a tile turned half round
  // fills the same place), and the place is one where that's no more than this far off upright
  const upright = (rot) => { const r = ((rot % 360) + 540) % 360 - 180; return Math.abs(r) > 90 ? r - 180 * Math.sign(r) : r; };
  const pickSlot = (slots, near) => { const by = slots.slice().sort((a, b) => near(a) - near(b)); return by.slice(0, 12).find((p) => Math.abs(upright(p.rot)) <= 40) || by[0]; };
  let coachIn = () => "none", coachOut = null;   // (her place in the pile as a move from her own spot; her way out, once begun)
  let coachSlot = null, keepOut = null;   // where the Coach tile lies in the pile, until she comes out of it
  // ("hello", a start screen to try: ?start=hello) no line under the name: she says what the game is herself, in a
  // bubble, from her corner above Start new game, where she rises in once the pile is down (she isn't in the pile)
  const HELLO = START === "hello";
  let hello = null, helloW = 0;
  if (START === "tip") {
    // ("tip") the coach's first tip as the start screen: the name, a small hand with the coach pointing out the
    // tile to throw away, three short lines on what the game is, and Start new game. The pile only appears on Start.
    body.classList.add("landing");
    const intro = document.createElement("div");
    intro.className = "landing-intro landing-tip";
    // 2 3 4 Characters, a pair of 5 Circles, 7 8 Bamboo and a lone North wind
    const hand = [1, 2, 3, 13, 13, 24, 25, 30];
    intro.innerHTML = `<h1 class="landing-title">Mahjong Coach</h1>
      <div class="tip-demo" aria-hidden="true">
        <div class="tip-hand">${hand.map((k, i) => tileHtml(k, { size: "md", cls: i === hand.length - 1 ? "tip-pick" : "", title: false })).join("")}</div>
        <div class="tip-say"><p class="tip-bubble">Throw away the North wind: nothing else in your hand goes with it.</p>${coachTileHtml()}</div>
      </div>
      <ul class="landing-points">
        <li>Play Hong Kong mahjong against three players.</li>
        <li>Your coach points out better moves, and explains why.</li>
        <li>No rules to learn first.</li>
      </ul>`;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn deal-start";
    btn.textContent = "Start new game";
    intro.append(btn);
    // (outside the deal layer, whose tiles are all loose, flying ones)
    body.append(intro);
    started = new Promise((resolve) => btn.addEventListener("click", resolve, { once: true }));
    try { await document.fonts.load('200px "Instrument Serif"'); } catch { /* fine without it */ }
    // centred on the screen (but never under the notch)
    Object.assign(intro.style, { top: `${Math.max(24 + safeTop(), (innerHeight - intro.offsetHeight) / 2)}px`, bottom: "auto" });
    const demo = intro.querySelector(".tip-demo");
    demo.animate([{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], { duration: 500, delay: 250, easing: "ease-out", fill: "backwards" });
    intro.querySelector(".tip-bubble").animate([{ opacity: 0, transform: "scale(.6) translateY(8px)" }, { opacity: 1, transform: "none" }],
      { duration: 450, delay: 900, easing: "cubic-bezier(.3, 1.4, .5, 1)", fill: "backwards" });
    await started;
    // the hand and the words fade; the coach goes to her corner; then the pile is tipped out face down and dealt
    const coachEl = intro.querySelector(".coach-tile"), r = coachEl.getBoundingClientRect();
    const tipCoach = document.createElement("div");
    tipCoach.className = "landing-coach";
    Object.assign(tipCoach.style, { left: `${r.left}px`, top: `${r.top}px`, right: "auto", bottom: "auto", position: "fixed" });
    tipCoach.style.setProperty("--lc-w", `${r.width}px`);
    tipCoach.style.setProperty("--lc-lean", getComputedStyle(document.documentElement).getPropertyValue("--coach-lean").trim() || "-5deg");   // (she keeps the lean she has there)
    tipCoach.append(coachEl);
    tipCoach.style.zIndex = "70";   // (over everything while she flies to her corner)
    document.body.append(tipCoach);
    intro.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 250, fill: "forwards" }).finished.then(() => intro.remove());
    const to = document.querySelector("#coach .coach-tile")?.getBoundingClientRect();
    const move = to && to.width ? `translate(${to.left - r.left + (to.width - r.width) / 2}px, ${to.top - r.top + (to.height - r.height) / 2}px) scale(${to.width / r.width})` : "translateY(12px)";
    tipCoach.animate([{ transform: "none" }, { transform: move }], { duration: 520, easing: "cubic-bezier(.3, 0, .2, 1)", fill: "forwards" })
      .finished.then(() => coachArrived(tipCoach));
    body.classList.replace("landing", "from-landing");   // (what the start screen and the game share stays: css)
    return dealNewPile(layer, startNew, hooks);
  } else if (START === "dice") {
    return diceStart(layer, startNew, hooks);
  } else if (START === "learn") {
    // ("learn") the walkthrough for someone who has never played (js/learn.js), then a pile and the deal
    if (hooks.walkthrough) await hooks.walkthrough();
    body.classList.replace("landing", "from-landing");   // (what the start screen and the game share stays: css)
    if (hooks.straight?.()) return diceStart(layer, startNew, hooks);   // (Let's practice: straight to the practice hand)
    return dealNewPile(layer, startNew, hooks);
  } else if (START === "pile" || START === "learn-inline") {
    // the landing: a pile of tiles in the middle of the table with the Coach tile resting against it, then the name,
    // what the game is, and Start new game
    body.classList.add("landing");
    const intro = document.createElement("div");
    intro.className = "landing-intro";
    // ("learn-inline") for someone who has never played
    intro.innerHTML = START === "learn-inline" ? `<h1 class="landing-title">Mahjong Coach</h1>
      <p class="landing-copy">Never played? Learn as you play. Your coach shows you the sets in your hand, and which tile to throw away each turn.</p>`
      : `<h1 class="landing-title">Mahjong Coach</h1>
      <p class="landing-copy">Play Hong Kong mahjong against three computer players. Your coach watches every move, and when there's a better one, she tells you why.</p>`;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn deal-start";
    btn.textContent = START === "learn-inline" ? "Start learning" : "Start new game";
    intro.append(btn);
    layer.append(intro);
    // listen from the moment the button shows: a tap while the title font is still loading still starts the game
    started = new Promise((resolve) => btn.addEventListener("click", resolve, { once: true }));
    try { await document.fonts.load('200px "Instrument Serif"'); } catch { /* fine without it */ }
    // the pile: above the words, no wider than 560px, its tiles at least 26px wide (on phones the pile
    // is laid out smaller and then scaled up about its middle, so the tiles are big enough to read)
    // the pile and the words are centred on the screen together, 56px apart
    const top = 24 + safeTop(), introH = intro.offsetHeight, bottom = innerHeight - intro.getBoundingClientRect().bottom, GAP = 56;
    const room = { w: Math.min(innerWidth - 48, 560), h: Math.max(140, innerHeight - top - bottom - introH - GAP) };
    const opp = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--opp")) || GHOST_W;
    const k = Math.max(1, 26 / Math.min(GHOST_W, opp));
    const pw = room.w / k, ph = Math.min(room.h, room.w * 0.86) / k;
    const groupTop = Math.max(top, (innerHeight - (ph * k + GAP + introH)) / 2);
    const mx = innerWidth / 2, my = groupTop + (ph * k) / 2;
    Object.assign(intro.style, { top: `${groupTop + ph * k + GAP}px`, bottom: "auto" });
    pile = pileLayout(60, true, { left: mx - pw / 2, top: my - ph / 2, width: pw, height: ph });
    if (k > 1) {
      const at = (x, y) => ({ x: mx + (x - mx) * k, y: my + (y - my) * k });
      pile = { ...pile, ...at(pile.cx, pile.cy), rx: pile.rx * k, ry: pile.ry * k, w: pile.w * k,
        slots: pile.slots.map((p) => ({ ...p, ...at(p.x, p.y), s: p.s * k })) };
      pile.cx = pile.x; pile.cy = pile.y;
    }
    words = [intro];
  } else {
    // the landing (Figma 2450:36099): a warm table, the pile running off the top, the name, then Start new game
    body.classList.add("landing");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn deal-start";
    btn.textContent = "Start new game";
    const title = document.createElement("h1");
    title.className = "landing-title";
    title.textContent = "Mahjong Coach";
    if (!HELLO) title.classList.add("with-sub");
    const sub = document.createElement("p");
    sub.className = "landing-sub";
    sub.innerHTML = "Play Hong&nbsp;Kong mahjong with a coach who shows you better moves as you&nbsp;go";
    layer.append(...(HELLO ? [title, btn] : [title, sub, btn]));
    if (HELLO) {
      hello = document.createElement("p");
      hello.className = "landing-hello";
      hello.textContent = say("Hello, I'm Li! Let's play Hong Kong mahjong. I'll sit beside you and show you better moves as you go.",
        "Hello, dear, I'm Grandma! Let's play Hong Kong mahjong. I'll sit right beside you and tell you the better move.");
      layer.append(hello);
    }
    // (what the pile starts under: the line, or with "hello" the name itself)
    const above = HELLO ? title : sub;
    // listen from the moment the button shows: a tap while the title font is still loading still starts the game
    started = new Promise((resolve) => btn.addEventListener("click", resolve, { once: true }));
    try { await document.fonts.load('200px "Instrument Serif"'); } catch { /* fine without it */ }
    const tTop = title.getBoundingClientRect().top;
    if (PM) {
      // the phone layout: the name and the line under it near the top, the pile (face up, the Coach tile in it)
      // filling the space between them and Start new game. Laid out at half size and doubled about its middle, so
      // the tiles are big enough to read and the pile runs off the sides
      title.style.bottom = sub.style.bottom = "auto";
      title.style.top = `${72 + safeTop()}px`;
      sub.style.top = `${title.getBoundingClientRect().bottom + 12}px`;
      // ("hello") she stands at the right just above Start new game, her bubble to her left; the pile stops above both
      let foot = btn.getBoundingClientRect().top;
      if (HELLO) {
        helloW = 88;
        const bt = foot, coachH = helloW * 1.8;   // (her tile and its thickness, with a little air)
        Object.assign(hello.style, { left: "20px", right: `${22 + helloW + 10}px`, bottom: `${innerHeight - bt + 30}px` });
        foot = Math.min(hello.getBoundingClientRect().top, bt - 14 - coachH);
      }
      const k = 2, y0 = above.getBoundingClientRect().bottom + 44, y1 = foot - 24;
      const ox = innerWidth / 2, oy = (y0 + y1) / 2, w = innerWidth * 1.2 / k, h = Math.max(120, y1 - y0) / k;
      pile = pileLayout(60, true, { left: ox - w / 1.8, top: oy - h / 2, width: w / 0.9, height: h });
      const at = (x, y) => ({ x: ox + (x - ox) * k, y: oy + (y - oy) * k });
      pile = { ...pile, ...at(pile.cx, pile.cy), rx: pile.rx * k, ry: pile.ry * k, w: pile.w * k,
        slots: pile.slots.map((p) => ({ ...p, ...at(p.x, p.y), s: p.s * k })) };
      pile.cx = pile.x; pile.cy = pile.y;
      // (no tile pushed under the words or Start new game while the pile is mixed, as on computers)
      const sb = above.getBoundingClientRect().bottom, bt = foot;
      keepOut = (p) => p.y < sb + pile.w * 0.8 || p.y > bt - pile.w * 0.8;
      pile.slots = pile.slots.filter((p) => !keepOut(p));
      // the Coach tile takes the place of the tile nearest the pile's middle that's wholly on the screen
      const near = (p) => Math.hypot(p.x - ox, p.y - oy);
      // (none wholly on the screen, as while the page is still finding its size: any tile, else the pile's middle, so
      // the start screen never breaks)
      const mid = pickSlot(pile.slots.filter((p) => p.x > pile.w && p.x < innerWidth - pile.w), near) || pickSlot(pile.slots, near) || { x: ox, y: oy, rot: 0 };
      if (pile.slots.includes(mid)) pile.slots.splice(pile.slots.indexOf(mid), 1);
      if (!HELLO) coachSlot = { x: mid.x, y: mid.y, w: pile.w, rot: upright(mid.rot) };   // (one of the pile's tiles: its size, its angle)
    } else if (matchMedia("(min-width: 761px)").matches) {
      // computers: the name at the top, the line and Start new game under it, and the pile filling the screen below,
      // round the button and off the sides and the bottom. The Coach tile lies in it, as on phones
      title.style.bottom = sub.style.bottom = btn.style.bottom = "auto";
      title.style.top = `${Math.max(32, Math.round(innerHeight * 0.1))}px`;
      sub.style.top = `${title.getBoundingClientRect().bottom + 14}px`;
      btn.style.top = `${above.getBoundingClientRect().bottom + 32}px`;
      const b = btn.getBoundingClientRect(), sb = above.getBoundingClientRect(), y0 = sb.bottom + 4;
      // (laid out smaller and scaled up about the top middle: big tiles, and the pile runs off both sides)
      const k = 1.6, ox0 = innerWidth / 2, w = innerWidth * 1.3 / k, h = (innerHeight - y0) * 1.9 / k;
      pile = pileLayout(136, true, { left: ox0 - w / 2, top: y0, width: w, height: h });
      const at = (x, y) => ({ x: ox0 + (x - ox0) * k, y: y0 + (y - y0) * k });
      pile = { ...pile, ...at(pile.cx, pile.cy), rx: pile.rx * k, ry: pile.ry * k, w: pile.w * k,
        slots: pile.slots.map((p) => ({ ...p, ...at(p.x, p.y), s: p.s * k })) };
      pile.cx = pile.x; pile.cy = pile.y;
      // (no tile under the words or the button, now or while the pile is mixed)
      const hw = Math.max(b.width, sb.width) / 2 + 16 + pile.w * 0.8, yb = b.bottom + 16 + pile.w * 0.8;
      keepOut = (p) => Math.abs(p.x - innerWidth / 2) < hw && p.y < yb;
      // ("hello") she's in her corner, her bubble to her left: no tile under either
      if (HELLO) {
        helloW = 120;
        const cr = 26 + 22 + 6;   // (her right edge, as .landing-coach's in css)
        Object.assign(hello.style, { right: `${cr + helloW + 12}px`, bottom: `${32 + 40}px`, maxWidth: "300px" });
        const hb = hello.getBoundingClientRect(), x0 = hb.left - pile.w, y1 = Math.min(hb.top, innerHeight - 32 - helloW * 1.6) - pile.w;
        const ko = keepOut;
        keepOut = (p) => ko(p) || (p.x > x0 && p.y > y1);
      }
      pile.slots = pile.slots.filter((p) => !keepOut(p));
      // the Coach tile takes the place of a tile in the middle of what shows of the pile
      const ox = innerWidth / 2, oy = (yb + innerHeight) / 2, near = (p) => Math.hypot(p.x - ox, p.y - oy);
      const mid = pickSlot(pile.slots.filter((p) => p.y < innerHeight - pile.w), near) || pickSlot(pile.slots, near) || { x: ox, y: oy, rot: 0 };   // (as on phones)
      if (pile.slots.includes(mid)) pile.slots.splice(pile.slots.indexOf(mid), 1);
      if (!HELLO) coachSlot = { x: mid.x, y: mid.y, w: pile.w, rot: upright(mid.rot) };
    } else {
    // the pile fills the space above the name, starting a little above the top of the screen
    pile = pileLayout(60, true, { left: 0, top: -0.04 * innerHeight, width: innerWidth, height: tTop + 0.04 * innerHeight - 8 });
    // phones (Figma 2454:37387): the same pile at twice the size about the middle of the screen, so the tiles
    // are big enough to read and the pile runs off the sides and the top
    if (matchMedia("(max-width: 760px)").matches) {
      const k = 2, ox = innerWidth / 2, oy = innerHeight / 2;
      const at = (x, y) => ({ x: ox + (x - ox) * k, y: oy + (y - oy) * k });
      pile = { ...pile, ...at(pile.cx, pile.cy), rx: pile.rx * k, ry: pile.ry * k, w: pile.w * k,
        slots: pile.slots.map((p) => ({ ...p, ...at(p.x, p.y), s: p.s * k })) };
      pile.cx = pile.x; pile.cy = pile.y;
    }
    }
    words = HELLO ? [title, btn] : [title, sub, btn];
  }
  // the tiles start face up, like a set just tipped out of its box (a fair random mix of the 136 playable tiles)
  const kinds = shuffle(Array.from({ length: 136 }, (_, i) => i >> 2));
  // (the pile has a box of its own in the layer, so it can be moved up as one on Start while its tiles turn over)
  const heap = document.createElement("div");
  heap.style.cssText = "position:absolute;inset:0";
  layer.append(heap);
  const ghosts = pile.slots.map((p, i) => makeGhost(heap, { x: p.x, y: p.y, w: pile.w, rot: p.rot }, faceSvg(kinds[i]), false, kinds[i]));
  ghosts.forEach((g, i) => g.el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 400, delay: i * 6, fill: "backwards" }));
  // the Coach tile in the bottom right corner, where she lives during the game (on phones, above the name)
  const coach = document.createElement("div");
  if (coach) {
    // the coach who'll take you through the game (ui.js picks one of the two at random on each visit), bobbing
    coach.className = "landing-coach";
    coach.innerHTML = `<span class="coach-tile lc-shadow"><span class="ct-shadow"></span></span><span class="lc-spin">
      <span class="lc-side lc-front">${coachTileHtml()}</span>${coachSlot && !document.documentElement.classList.contains("t3") ? `<span class="lc-side lc-back">${coachTileHtml()}</span>` : ""}</span>`;
    // (the phone layout: she turns over on her way out of the pile. With the solid 3D tiles she has one side, and
    // her green back shows as she turns; drawn flat, the page gives her a second side so she's never missing)
    document.body.append(coach);   // (not in the deal layer: she stays in front of the sheet, the hand and the tiles)
    // phones: she stands centred just above the name (in the corner she'd cover the words and the button); placed
    // again whenever the window changes size, until the game starts
    const name = words?.find((w) => w.classList?.contains("landing-title"));
    const place = () => {
      if (coachSlot) {
        // her place once out: extra big, in the middle across, and in the middle of the biggest open space up and down
        // between the words, Start new game and the screen's edges, shrunk to fit it: she never covers the words or the
        // button, at any size (RULES.md 26); while she's still in the pile she's held at her tile's spot there, at the pile's size
        const boxes = (words || []).filter(Boolean).map((w) => w.getBoundingClientRect()).filter((b) => b.height).sort((p, q) => p.top - q.top);
        const edges = [0, ...boxes.flatMap((b) => [b.top, b.bottom]), innerHeight];
        let top = 0, bottom = -Infinity;
        for (let i = 0; i < edges.length; i += 2) if (edges[i + 1] - edges[i] > bottom - top) [top, bottom] = [edges[i], edges[i + 1]];
        top += 20; bottom -= 20;
        // (what she looks like, not her box on the page: her drawing, plus in 3D the solid tile's thickness, tipped
        // towards you, which shows above it (about 0.11 of her width; 0.15 kept), and her bob up and down)
        const solid = document.documentElement.classList.contains("t3");
        const look = (w) => {
          coach.style.setProperty("--lc-w", `${w}px`);
          const gw = document.querySelector("#coach .coach-tile")?.getBoundingClientRect().width || 40;
          coach.style.setProperty("--lc-k", `${w / gw}`);
          const c = coach.getBoundingClientRect(), f = coach.querySelector(".lc-front .ct-face").getBoundingClientRect();
          const up = f.top - c.top - (solid ? 0.15 * w : 0) - 6, down = f.bottom - c.top + 0.04 * w + 6;
          return { up, H: down - up };
        };
        Object.assign(coach.style, { right: "auto", top: "0px", bottom: "auto", transform: "none" });
        let W = Math.round(Math.min(innerWidth * 0.52, innerHeight * 0.3)), L = look(W);
        if (L.H > bottom - top) { W = Math.max(8, Math.floor(W * Math.max(0, bottom - top) / L.H)); L = look(W); }
        W = Math.max(8, Math.round(W * 0.75)); L = look(W);   // (then 0.75 of that, as asked 2026-12-21)
        coach.style.left = `${(innerWidth - W) / 2}px`;
        coach.style.top = `${(top + bottom - L.H) / 2 - L.up}px`;
        const r = coach.getBoundingClientRect();
        // (lean: her own 5° lean, which she only has once she floats, taken off so she doesn't jump as it comes on)
        coachIn = (lean) => `translate(${coachSlot.x - (r.left + r.width / 2)}px, ${coachSlot.y - (r.top + r.height / 2)}px) rotate(${coachSlot.rot + lean}deg) scale(${coachSlot.w / W})`;
        coach.style.transform = coachOut ? "none" : coachIn(0);
        coach.classList.toggle("lc-in", !coachOut);
        // (how far out of the pile she is: 0 lying in it, flat on the table like the rest; 1 out, floating)
        coach.style.setProperty("--lc-lift", coachOut ? 1 : 0);
        coach.style.setProperty("--lc-face", coachOut ? 1 : 0);
        return;
      }
      if (HELLO && helloW) {
        // ("hello") in her corner: on phones just above Start new game, at the right; on computers where she is in the game
        coach.style.setProperty("--lc-w", `${helloW}px`);
        coach.style.setProperty("--lc-k", `${helloW / (document.querySelector("#coach .coach-tile")?.getBoundingClientRect().width || 40)}`);
        const bt = words.find((w) => w.classList.contains("deal-start")).getBoundingClientRect().top;
        Object.assign(coach.style, PM ? { left: "auto", right: "22px", bottom: `${innerHeight - bt + 14}px` } : { left: "", right: "", bottom: "" });
        return;
      }
      const phone = matchMedia("(max-width: 600px)").matches;
      coach.style.setProperty("--lc-w", `${phone ? 96 : 120}px`);
      // her shadow is the game's Coach tile's shadow at this size, so as she flies there and shrinks it becomes that one
      const gw = document.querySelector("#coach .coach-tile")?.getBoundingClientRect().width || 40;
      coach.style.setProperty("--lc-k", `${(phone ? 96 : 120) / gw}`);
      Object.assign(coach.style, name && phone
        ? { left: `${(innerWidth - 96) / 2}px`, right: "auto", bottom: `${innerHeight - name.getBoundingClientRect().top + 16}px` }
        : { left: "", right: "", bottom: "" });
    };
    place();
    addEventListener("resize", place);
    started.then(() => removeEventListener("resize", place));
    // she's in her place from the start, floating, and fades in with the pile
    if (coachSlot) coach.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 400, delay: 200, fill: "backwards" });
    else if (hello) {
      // ("hello") once the pile is down she rises in her corner, and a moment later says hello
      coach.animate([{ opacity: 0, transform: "translateY(48px)" }, { opacity: 1, offset: 0.4 }, { opacity: 1, transform: "none" }], { duration: 900, delay: 1400, easing: "cubic-bezier(.25, .8, .25, 1)", fill: "backwards" });
      hello.animate([{ opacity: 0, transform: "scale(.7)" }, { opacity: 1, transform: "none" }], { duration: 450, delay: 2500, easing: "cubic-bezier(.3, 1.4, .5, 1)", fill: "backwards" });
    }
    else coach.animate([{ opacity: 0, transform: "translateY(12px)" }, { opacity: 1, transform: "none" }], { duration: 500, delay: 350, easing: "ease-out", fill: "backwards" });
  }
  // (the phone layout) a moment in the pile, then she spins out of it to the lower right of the screen, turning over
  // once on the way (her drawing stays on her tile: js/tiles3d.js, lay). Start pressed before that: she comes out at once, and the game waits for her to land
  const comeOut = () => (coachOut ||= (async () => {
    if (!coachSlot) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches, t = { duration: still ? 1 : 900, easing: "cubic-bezier(.3, .1, .2, 1)" };
    const lean = parseFloat(getComputedStyle(coach).getPropertyValue("--lc-lean")), from = coachIn(-(isNaN(lean) ? 0 : lean));
    coach.classList.remove("lc-in");
    coach.style.transform = "none";
    coach.style.setProperty("--lc-lift", 1);
    coach.style.setProperty("--lc-face", 1);
    coach.animate([{ "--lc-face": 0 }, { "--lc-face": 0, offset: 0.3 }, { "--lc-face": 1 }], { duration: t.duration, easing: "ease-in-out" });
    // (she lifts off the table first, then goes)
    coach.animate([{ "--lc-lift": 0 }, { "--lc-lift": 1, offset: 0.3 }, { "--lc-lift": 1 }], { duration: t.duration });
    const fly = coach.animate([{ transform: from }, { transform: from, offset: 0.12 }, { transform: "none" }], t);
    if (!still) coach.querySelector(".lc-spin").animate([{ transform: "rotateY(0deg)" }, { transform: "rotateY(360deg)" }], t);
    await fly.finished;
    // (resting in the pile and as she spins out; a beat after she lands she goes into her advice pose, holds it a
    // moment, then settles back to resting. Start pressed meanwhile: she stays resting, js below)
    if (!still) setTimeout(() => {
      if (coach.style.zIndex === "70") return;   // (already on her way to her corner)
      coach.classList.add("lc-advise");
      setTimeout(() => coach.classList.remove("lc-advise"), 3000);
    }, 600);
  })());
  // (a good few seconds in the pile first, so you find her there)
  const left = coachSlot ? Promise.race([wait(3200), started]).then(comeOut) : null;
  // a moment face up, then the pile is turned face down in a wave and hands start mixing it, as at a real table
  // (phones too, since 2026-12-15: before, their pile stayed face up until Start)
  const idle = matchMedia("(prefers-reduced-motion: reduce)").matches ? { stop: async () => {} } : (() => {
    let mixing = null, stopping = false;
    const ready = (async () => {
      await wait(1300);
      await Promise.all(ghosts.map((g, i) => flip(g, "", true, Math.min(i * 6, 360))));
      // hand the tiles back from the flip's animation to their own position, so the mixing can move them
      ghosts.forEach((g) => { setPlace(g); g.el.getAnimations().forEach((a) => a.cancel()); });
      if (left) await left;   // (the mixing waits until she's out of the pile, so nothing is pushed onto her)
      if (!stopping) mixing = new URLSearchParams(location.search).has("oldmix") ? pushShuffle(ghosts, pile, keepOut) : physicsShuffle(ghosts, pile, keepOut);
    })();
    // Start pressed: let a flip in progress finish, and the pushes already going land
    return { stop: async () => { stopping = true; await ready; if (mixing) await mixing.stop(); } };
  })();
  await started;
  // ("hello") her bubble goes as the game starts; she flies to her corner with the rest
  if (hello) { const h = hello; h.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 250, fill: "forwards" }).finished.then(() => h.remove()); }
  // (straight to the practice hand: no waiting for the mixing to settle, it's taken away)
  if (hooks.straight?.()) { idle.stop(); comeOut(); } else await Promise.all([idle.stop(), comeOut()]);
  // the words and the button slide up off the top of the screen together
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  // (the phone layout: Start new game is where the game's own buttons are, so it stays there and fades as theirs come)
  const stays = (el) => still || (PM && el.classList.contains("deal-start"));
  const up = Math.max(0, ...words.filter((el) => !stays(el)).map((el) => el.getBoundingClientRect().bottom)) + 24;
  body.classList.add("words-out");   // (the game's own top row waits until they've gone: css)
  words.forEach((el) => el.animate(stays(el) ? [{ opacity: 1 }, { opacity: 0 }] : [{ translate: "0 0" }, { translate: `0 ${-up}px` }],
    { duration: stays(el) ? 250 : 520, easing: stays(el) ? "linear" : "cubic-bezier(.5, 0, .75, .4)", fill: "forwards" }).finished.then(() => { el.remove(); body.classList.remove("words-out"); }));
  setTimeout(() => body.classList.remove("words-out"), 900);   // (and for certain, whatever becomes of the slide)
  // the Coach tile goes to her corner, where she waits for the game (the real one fades in after the deal)
  if (coach) {
    coach.style.zIndex = "70";   // (over everything while she flies to her corner)
    coach.classList.remove("lc-advise");   // (resting as she goes to her corner, as she is there)
    // (phones: her spot in the game is measured once the page is the game's, not the start screen's, where it sits
    // higher: otherwise she'd land short and drop into place)
    // (and straight there, not partway through her slide down to it)
    const real = document.getElementById("coach"), pm = document.documentElement.classList.contains("pm");
    if (pm && real) { body.classList.replace("landing", "from-landing"); real.style.transition = "none"; }
    const from = coach.getBoundingClientRect(), to = document.querySelector("#coach .coach-tile")?.getBoundingClientRect();
    if (pm && real) { void real.offsetHeight; real.style.transition = ""; }
    const move = to && to.width ? `translate(${to.left - from.left + (to.width - from.width) / 2}px, ${to.top - from.top + (to.height - from.height) / 2}px) scale(${to.width / from.width})` : "translateY(12px)";
    coach.animate([{ "--lc-face": 1 }, { "--lc-face": 0 }], { duration: 520, fill: "forwards" });   // (back to the game's angle on the way)
    coach.animate([{ "--lc-lean": getComputedStyle(coach).getPropertyValue("--lc-lean").trim() || "0deg" }, { "--lc-lean": getComputedStyle(document.documentElement).getPropertyValue("--coach-lean").trim() || "-5deg" }], { duration: 520, fill: "forwards" });   // (and to the game's lean)
    coach.animate([{ transform: "none" }, { transform: move }], { duration: 520, easing: "cubic-bezier(.3, 0, .2, 1)", fill: "forwards" })
      .finished.then(() => coachArrived(coach));
  }
  body.classList.replace("landing", "from-landing");   // (what the start screen and the game share stays: css)
  // (Learn to play, finished from the start screen: the start screen goes at once, under the walkthrough as it
  // closes, and the practice hand is there, no deal; only the Coach tile moves, to her corner)
  if (hooks.straight?.()) {
    layer.remove();
    words?.forEach((w) => w.remove());
    return diceStart(newLayer(), startNew, hooks);
  }
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    if (hooks.useDice?.()) return diceStart(layer, startNew, hooks);
    startNew();
    layer.remove();
    body.classList.remove("dealing", "dealing-hide", "coach-here");
    return;
  }
  // any tiles still face up flip face down in a wave (if Start came before the mixing began), then the deal
  // and as the words go, the whole pile moves up to the middle of the table, where it's dealt from
  const dy = pileLayout(60, true).cy - pile.cy;
  const rise = heap.animate([{ transform: "none" }, { transform: `translateY(${dy}px)` }], { duration: 560, easing: "cubic-bezier(.3, 0, .2, 1)", fill: "forwards" });
  await Promise.all([rise.finished, ...ghosts.map((g, i) => (g.el.classList.contains("back") ? null : flip(g, "", true, Math.min(i * 6, 360))))]);
  // (the tiles take the move as their own, so the deal starts from where they are)
  ghosts.forEach((g) => { g.y += dy; setPlace(g); g.el.getAnimations().forEach((a) => a.cancel()); });
  rise.cancel();
  pile.cy += dy;
  await wait(120);
  await dealFromPile(layer, ghosts, pile, startNew, hooks);
}

/* The start screen's Coach tile has reached her corner: the real one (hidden while the tiles are dealt) shows there
   in the same moment and this one goes, so she stays put from the start screen into the game. */
function coachArrived(el) {
  document.body.classList.add("coach-here");
  el.remove();
}

/* A face-down pile appears in the middle of the table and is dealt (the start screens that don't begin with one). */
async function dealNewPile(layer, startNew, hooks) {
  const body = document.body;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    if (hooks.useDice?.()) return diceStart(layer, startNew, hooks);
    startNew();
    layer.remove();
    body.classList.remove("dealing", "dealing-hide", "coach-here");
    return;
  }
  const pile = pileLayout(60, true);
  const ghosts = pile.slots.map((p) => makeGhost(layer, { x: p.x, y: p.y, w: pile.w, rot: p.rot }, "", true));
  await Promise.all(ghosts.map((g, i) => g.el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 350, delay: 150 + i * 5, fill: "backwards" }).finished));
  await wait(200);
  await dealFromPile(layer, ghosts, pile, startNew, hooks);
}

/* ("dice") Who deals first, as at a real table: the wall is built and everyone has their 13 tiles, face down. Everyone
   rolls three dice (you throw yours; the others' totals are rolled out of sight) and the highest total is East, the
   dealer (players tied for it roll again). The players' circles say You, 1, 2, 3 (the dealer's turns red after the
   roll); Start game gives them their winds and turns your tiles over. */
async function diceStart(layer, startNew, hooks) {
  const body = document.body;
  body.classList.remove("landing", "dealing-hide");   // (the table shows; only the winds, names and buttons wait)
  startNew();
  diceSetup(hooks);
  body.classList.add("dice-seated");
  return diceRoll(layer, hooks);
}

/* (the new game's hands, before the dice: everyone holds 13 until East is known, yours face down, and the players
   are shown by name (computers) or as You, 1, 2, 3 (phones) rather than by wind) */
// (the dice step's first words in the white box)
const DICE_LINE = `<b>Rolling the dice to see who goes first…</b>`;

function diceSetup(hooks) {
  if (hooks.holdBack) hooks.holdBack();
  if (hooks.handFaceDown) hooks.handFaceDown();
  hooks.setDiceSeats?.("before");
}

/* The dice: the words and Roll the dice in the white box, your throw, the others' rolls out of sight, who is East, and
   Start game, which turns your tiles over and starts the game. */
// New game during the dice (ui.js), once they're rolled: back to "Roll the dice" (no reshuffle, the same tiles)
let diceBack = null;
export function cancelDice() { if (!diceBack) return false; diceBack(); return true; }

async function diceRoll(layer, hooks) {
  const body = document.body;
  // the words and the button are in the white box, as during play (hooks.diceAsk, ui.js); the dice are thrown in it
  // too (above the sheet on phones, and taps go through to the button)
  Object.assign(layer.style, { zIndex: 50, pointerEvents: "none" });
  // where the dice land: the spot kept for them in the box, where the tile in play goes during the game
  const spot = () => {
    const r = document.querySelector("#bar .dice-spot")?.getBoundingClientRect();
    // (on phones a little low: the dice stand up from where they lie; on wider screens the box is shallower, with the
    // button close under the dice)
    const k = matchMedia("(max-width: 600px)").matches ? 0.6 : 0.45;
    return r && r.width ? { x: r.left + r.width / 2, y: r.top + r.height * k } : { x: innerWidth / 2, y: innerHeight / 2 };
  };
  const ask = hooks.diceAsk || (async () => {});
  // (the white box's prompt rules: a short first sentence, the second on its own line, names and numbers dark)
  const LINE = DICE_LINE;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  // the dice load while you read (Three.js and the physics); without them your roll just shows its total
  // (once they're loaded, the first throw is worked out while you read, so the dice fly the moment the words go)
  const diceReady = reduced ? Promise.resolve(null) : import("./dice3d.js").then((m) => m.createDice(layer, spot))
    .then((d) => { if (d) setTimeout(() => d.prepare(0), 0); return d; }).catch(() => null);
  let dice = null;
  for (;;) {
    // (after the walkthrough, ui.js skips the dice: you're East, your hand turns over and it's your turn to throw)
    if (await ask(LINE, "Roll the dice") === "skip") {
      if (hooks.setDealer) hooks.setDealer(0);
      diceReady.then((d) => d?.dispose());
      dice = null;   // (thrown before the walkthrough and taken back: there's nothing to pick up, so don't wait for it)
      break;
    }
    body.classList.add("dice-rolled");   // (the game has begun: New game shows)
    dice = await diceReady;
    ask(LINE);   // (the button goes once it's pressed)
    const roll3 = () => [0, 0, 0].reduce((t) => t + 1 + Math.floor(Math.random() * 6), 0);
    const faces = dice ? await dice.throwFrom(0) : null;
    const mine = faces ? faces.reduce((a, b) => a + b, 0) : roll3();
    // the others' rolls; a tie for the highest is rolled again between those players
    const totals = [mine, roll3(), roll3(), roll3()];
    let inIt = [0, 1, 2, 3], best = totals, tie = false;
    for (;;) {
      const top = Math.max(...inIt.map((p) => best[p]));
      const tied = inIt.filter((p) => best[p] === top);
      if (tied.length === 1) break;
      tie = true; inIt = tied; best = [0, 1, 2, 3].map(() => roll3());
    }
    const dealer = inIt.find((p) => best[p] === Math.max(...inIt.map((q) => best[q])));
    // the seats take their winds
    if (hooks.setDealer) hooks.setDealer(dealer);
    const top = Math.max(...totals);
    const started = ask(dealer === 0 ? `You rolled <b>${mine}</b>, the highest${tie ? " after a tie" : ""}.<span class="say-more"> You're <b>East</b>, the dealer.</span>`
      : `You rolled <b>${mine}</b>.<span class="say-more"> <b>Player ${dealer}</b> ${tie ? "won the tie" : `rolled <b>${top}</b>`} and is <b>East</b>, the dealer.</span>`, "Continue");
    // the seats take their winds and names, turning over East first (after the message, so its render doesn't cut that short)
    hooks.setDiceSeats?.("after");
    const back = new Promise((r) => { diceBack = () => r(true); });
    const again = await Promise.race([started.then(() => false), back]);
    diceBack = null;
    if (!again) break;
    // New game: the throw plays backwards while the words fade out; then the seats lose their winds and "Roll the
    // dice" rises back in
    body.classList.remove("dice-rolled");
    hooks.diceFadeOut?.();
    const gone = dice ? dice.unthrow() : null;
    await wait(matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 220);
    hooks.setDiceSeats?.("before");
    await (dice ? Promise.race([gone, wait(150)]) : null);   // (the words come back as the dice fly off)
  }
  // Start game: the dice are picked up and your tiles turn over
  ask("");
  hooks.setDiceSeats?.(null);   // the winds take over
  if (dice) await dice.clear(250);
  dice?.dispose();
  layer.remove();
  if (hooks.flipHand) await hooks.flipHand();
  ask(null);   // (the box goes back to the game)
  // the rest (buttons, the coach) comes in
  body.classList.add("undealing");
  body.classList.remove("dealing", "dice-seated", "dice-rolled", "coach-here");
  setTimeout(() => body.classList.remove("undealing"), 450);
}
