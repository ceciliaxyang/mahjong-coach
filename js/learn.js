// ("Learn to play", ?start=learn, preview only) A short walkthrough for someone who has never played, before their
// first game: its own screen, one idea per step, the coach saying each one in her bubble, and only the right tiles
// doing anything. Every hand is fixed, so each step always works the same way. It ends by dealing a real game.
import { tileHtml } from "./tiles.js";
import { coachTileHtml } from "./coach-art.js";

// tile kinds: Characters 0–8, Circles 9–17, Bamboo 18–26, winds 27–30, dragons 31–33
const C = (n) => n - 1, O = (n) => 8 + n, B = (n) => 17 + n;
const EAST = 27, NORTH = 30, RED = 31;

/* The steps (the storyboard: claude.ai/artifact/LPHUU6Dyc8E7YKTcJjq6yC). `tiles`: the row, in order (null: an empty
   outline); `groups`: how it's laid out (lists of indexes into `tiles`, with "set", "pair", "part" or "rest");
   `sortTo`: the layout it slides into a moment after it shows; `find`: the groups to tap (a tap on any tile of one
   picks the whole group); `after`: the layout once they're all found; `draw`: the tile a Draw button brings in, then
   `throwAway` (the tile to throw away) or `win` (it completes the near-set, and Mahjong! wins). */
const HAND = [C(5), C(6), C(7), O(1), O(2), O(3), B(2), B(3), B(4), EAST, EAST, EAST, RED, RED];
const RUNS = [{ type: "set", is: [0, 1, 2] }, { type: "set", is: [3, 4, 5] }, { type: "set", is: [6, 7, 8] }];
const LATER = [C(1), C(2), C(3), O(5), O(5), O(5), B(2), B(3), B(4), B(7), B(8), RED, RED];
const LATER_GROUPS = [{ type: "set", is: [0, 1, 2] }, { type: "set", is: [3, 4, 5] }, { type: "set", is: [6, 7, 8] }, { type: "part", is: [9, 10] }, { type: "pair", is: [11, 12] }];
const BLANK = Array(14).fill(null);
const STEPS = [
  {
    // her second line comes in after the first, as the outlines split into four sets and a pair
    say: "In Mahjong, you win by being the first to make four sets and one pair.",
    tiles: BLANK,
    sortTo: [{ type: "set", is: [0, 1, 2] }, { type: "set", is: [3, 4, 5] }, { type: "set", is: [6, 7, 8] }, { type: "set", is: [9, 10, 11] }, { type: "pair", is: [12, 13] }],
  },
  {
    // one step in three parts: her next line comes as soon as the last part is done
    tiles: HAND,
    slots: [],
    parts: [
      {
        say: "One way to make a set is a run. That's when you have 3 numbers in a row in the same suit.",
        task: "Choose the runs",
        find: RUNS,
        hint: "A run is three numbers in a row, all in the same suit.",
      },
      {
        say: "Another way to make a set is to have three of a kind.",
        task: "Choose the 3-of-a-kind",
        find: [{ type: "set", is: [9, 10, 11] }],
        hint: "Look for three tiles that are exactly the same.",
      },
      {
        say: "A pair is two of the same tile. A winning hand needs just one.",
        task: "Choose the pair",
        find: [{ type: "pair", is: [12, 13] }],
        hint: "Two tiles that are exactly the same.",
      },
    ],
  },
  {
    // the walkthrough ends here; the practice hand at the real table comes next (storyboard Part 3, not built yet)
    say: "When your hand has four sets and a pair, you win.",
    // (how you get there: the turn you're about to play at the table)
    then: "To get there, each turn you draw a tile, then discard one you don't need. Let's practice at the table.",
    tiles: HAND,
    slots: [...RUNS.map((g) => g.is), [9, 10, 11], [12, 13]],
    next: "Let's practice",
  },
];

// the progress bar has a segment for each beat: the goal, each part of the sets step, the last step
const beatsIn = (s) => (s.parts ? s.parts.length : s.then && s.sortTo ? 2 : 1);
const BEATS = STEPS.reduce((t, s) => t + beatsIn(s), 0);
const beatAt = (n) => STEPS.slice(0, n).reduce((t, s) => t + beatsIn(s), 0);
// (`k`: the beat you're on. Filled up to and including it; the ones behind it can be tapped to go back)
const progress = (k) => { beatNow = k; host?.querySelectorAll(".nux-dots").forEach((d) => [...d.children].forEach((x, i) => { x.classList.toggle("on", i <= k); x.classList.toggle("back", i < k); })); };
let host, resolveAll, midGame = false;
let lastPlaced = null;   // (the order you made your sets in, so the last step keeps them where you put them)
let cur = 0, beatNow = 0, partNext = 0;   // (the step showing, the progress beat it's on, and the part to open a step at)
let depth = 0;   // the browser history entries it has added (one per step), so Back steps back through it

/* Shows the walkthrough; resolves "done" when it's finished, "skip" when skipped, "back" when the browser's Back
   button is pressed on its first step (on later steps Back goes to the step before). `midGame`: opened from the coach's
   sheet during a game, so it ends by going back to it. */
export function walkthrough(opts = {}) {
  midGame = !!opts.midGame;
  if (host) finish("skip");   // (one at a time)
  return new Promise((resolve) => {
    resolveAll = resolve;
    host = document.createElement("div");
    host.className = "nux";
    host.setAttribute("role", "dialog");
    host.setAttribute("aria-label", "Learn to play");
    const dots = `<div class="nux-dots">${"<i></i>".repeat(BEATS)}</div>`;
    host.innerHTML = `<div class="nux-top"><h2 class="nux-title">Let’s learn the basics</h2>${dots}
        <button type="button" class="nux-skip">Skip</button>
        <button type="button" class="icon-btn nux-x" aria-label="Close"><svg width="14" height="14" viewBox="0 0 18 18" fill="none"><path d="M1.5 1.5L16.5 16.5M16.5 1.5L1.5 16.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button></div>
      <div class="nux-main">
        <div class="nux-say"><span class="nux-coach">${coachTileHtml()}</span><div class="nux-msgs" aria-live="polite"></div></div>
        <div class="nux-play"><p class="nux-task"></p><div class="nux-pond"></div><div class="nux-board"></div><p class="nux-err" aria-live="polite"></p></div>
      </div>
      <div class="nux-foot">${dots}<div class="nux-buttons"><button type="button" class="btn nux-next"></button></div></div>`;
    // `mount`: inside the coach's panel instead of a screen of its own (her panel shows her, so the coach here goes)
    host.classList.toggle("in-pane", !!opts.mount);
    (opts.mount || document.body).append(host);
    host.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: "ease-out" });
    host.querySelectorAll(".nux-skip, .nux-x").forEach((b) => b.addEventListener("click", () => finish("skip")));
    addEventListener("popstate", onPop);
    // the progress bar: tap a segment behind the one you're on to go back to it
    host.querySelectorAll(".nux-dots").forEach((d) => d.addEventListener("click", (e) => {
      const i = [...d.children].findIndex((x) => { const r = x.getBoundingClientRect(); return e.clientX >= r.left - 2 && e.clientX <= r.right + 2; });
      if (i >= 0 && i < beatNow) backTo(i);
    }));
    go(0);
  });
}

/* A step, with its own history entry. */
function go(n) {
  history.pushState({ nux: n }, "");
  depth = n + 1;
  show(n);
}
/* (a tapped progress segment) To that beat: its step, opened at that part. Another step goes through the history, so
   Back still steps back as before. */
function backTo(b) {
  let n = 0;
  while (n + 1 < STEPS.length && beatAt(n + 1) <= b) n++;
  partNext = b - beatAt(n);
  if (n === cur) show(n);
  else history.go(n - cur);
}
/* The browser's Back (or Forward): to that step, or out of the walkthrough from its first one. */
function onPop(e) {
  if (!host) return;
  const n = e.state?.nux;
  if (typeof n === "number" && STEPS[n]) { depth = n + 1; show(n); }
  else { depth = 0; finish("back"); }
}

/* Closes it from outside (her panel closed): as if skipped. */
export function stopWalkthrough() { finish("skip"); }

function finish(how = "done") {
  if (!host) return;
  const h = host;
  host = null;
  removeEventListener("popstate", onPop);
  if (depth) history.go(-depth);   // (its steps leave the history, so Back afterwards leaves the page as usual)
  depth = 0;
  h.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, easing: "ease-in", fill: "forwards" }).finished.then(() => h.remove());
  resolveAll(how);
}

const $q = (s) => host.querySelector(s);

/* Her line, under her tile (Figma 2725:97351): one at a time, the next taking its place (the old one fades up and
   out). Its sentences come in one after another, each once there's been time to read the one before; the whole line
   has its room from the start, so nothing moves as they come in. Returns when the last one is in (ms), so what
   follows (the outlines, the task, the hand) can come in after it. */
const CALM = matchMedia("(prefers-reduced-motion: reduce)").matches;
function say(text, fresh = false) {
  const box = $q(".nux-msgs");
  for (const old of box.querySelectorAll(".nux-line")) {
    if (CALM || fresh) { old.remove(); continue; }
    Object.assign(old.style, { position: "absolute", top: "0", left: "0", right: "0" });   // (out of the way: the new line sets the height)
    old.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(-8px)" }], { duration: 220, easing: "ease-in", fill: "forwards" }).finished.then(() => old.remove());
  }
  const b = document.createElement("p");
  b.className = "nux-line";
  const parts = text.split(/(?<=[.!?])\s+/);
  parts.forEach((t, i) => { const sp = document.createElement("span"); sp.textContent = t + (i < parts.length - 1 ? " " : ""); b.append(sp); });
  box.append(b);
  if (CALM) return 0;
  let at = fresh ? 0 : 200;
  [...b.children].forEach((sp, i) => {
    if (i) at += Math.min(1100, 250 + parts[i - 1].length * 12);   // (time to read the sentence before)
    sp.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 280, delay: at, easing: "ease-out", fill: "backwards" });
  });
  return at + 280;
}
// (something on the page comes in at `at` ms: fades up into place)
const appear = (el, at) => { if (!CALM && el) el.animate([{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], { duration: 340, delay: at, easing: "ease-out", fill: "backwards" }); };

/* The row of tiles: flat, or in groups with a line under each (finished set green, pair gold, near-set dotted). */
function board(step, groups, picked = new Set()) {
  const el = $q(".nux-board");
  // (an outline is keyed by its place, data-s, so it stays put from step to step; a tile by its index, data-i)
  const tile = (i) => step.tiles[i] == null ? `<span class="nux-t" data-s="${i}"><i class="nux-slot"></i></span>`
    : `<span class="nux-t${picked.has(i) ? " picked" : ""}" data-i="${i}">${tileHtml(step.tiles[i], { size: "nuxt", button: !!(step.find || step.throwAway), title: true })}</span>`;
  el.style.setProperty("--n", step.tiles.length);
  el.innerHTML = groups
    ? groups.map((g) => `<span class="nux-g ${g.type}">${g.is.map(tile).join("")}</span>`).join("")
    : `<span class="nux-g">${step.tiles.map((_, i) => tile(i)).join("")}</span>`;
}

/* The hand with the winning hand's outlines above it (four sets and a pair): `placed`, the tiles already moved into
   each outline in turn; the rest stay in the hand below. */
function slotBoard(step, placed, picked = new Set()) {
  const el = $q(".nux-board"), used = new Set(placed.flat());
  const tile = (i, under = false) => `<span class="nux-t${picked.has(i) ? " picked" : ""}" data-i="${i}">${under ? `<i class="nux-slot nux-under"></i>` : ""}${tileHtml(step.tiles[i], { size: "nuxt", button: true, title: true })}</span>`;
  const blank = (s) => `<span class="nux-t" data-s="${s}"><i class="nux-slot"></i></span>`;
  el.style.setProperty("--n", step.tiles.length);
  el.classList.add("slotted");
  el.innerHTML = `<div class="nux-row">${[3, 3, 3, 3, 2].map((k, g) => (placed[g]
    ? `<span class="nux-g ${k === 2 ? "pair" : "set"}">${placed[g].map((i) => tile(i, true)).join("")}</span>`
    : `<span class="nux-g ${k === 2 ? "pair" : "set"}">${Array.from({ length: k }, (_, j) => blank(g * 3 + j)).join("")}</span>`)).join("")}</div>
    <div class="nux-row nux-hand"><span class="nux-g">${step.tiles.map((_, i) => i).filter((i) => !used.has(i)).map((i) => tile(i)).join("")}</span></div>`;
}

/* Re-lays the board, the tiles gliding from where they were to where they go. */
function relay(step, groups, picked) { flip(() => board(step, groups, picked)); }
// (tiles and outlines on both sides glide; new ones fade in, one after another)
const key = (t) => (t.dataset.i != null ? `i${t.dataset.i}` : `s${t.dataset.s}`);
/* (RULES.md 25) A move too small to be worth watching doesn't happen: when a change would shift the tiles less than
   MIN_MOVE (her line a line longer or shorter), they stay where they were, held there, as long as her line doesn't run
   into them. A bigger move (your tiles coming in, or going) lets go of the hold and glides. */
const MIN_MOVE = 40;
function hold(play, was, anchor) {
  play.style.top = "";
  const now = anchor();
  if (was == null || now == null) return;
  const dy = was - now;
  if (!dy || Math.abs(dy) >= MIN_MOVE) return;
  const text = $q(".nux-msgs").getBoundingClientRect().bottom;
  const first = [...play.children].map((c) => c.getBoundingClientRect()).filter((r) => r.height).reduce((m, r) => Math.min(m, r.top), Infinity);
  if (first + dy < text + 12) return;   // (held there, her line would run into them: they move after all)
  play.style.top = `${dy}px`;
}
function flip(render, enter = null) {
  const before = new Map([...host.querySelectorAll(".nux-t[data-i], .nux-t[data-s]")].map((t) => [key(t), t.getBoundingClientRect()]).filter(([, r]) => r.width));
  // (the Set / Pair groups move as a whole, so their labels go with their tiles)
  const groups = () => [...host.querySelectorAll(".nux-board .nux-g.set, .nux-board .nux-g.pair")];
  const gBefore = groups().map((g) => g.getBoundingClientRect());
  // (the Set / Pair labels come in once, with their outlines; redrawn after that, they stay as they are)
  const board = $q(".nux-board"), labelled = !!board.querySelector(".nux-g.set, .nux-g.pair");
  const play = $q(".nux-play"), anchor = () => host.querySelector(".nux-board .nux-g")?.getBoundingClientRect().top;
  const was = anchor();
  render();
  hold(play, was, anchor);
  board.classList.toggle("settled", labelled);
  const shift = new Map();   // (a group's move, which its tiles' own moves leave out)
  // (where everything is now, all measured before anything starts moving)
  const tiles = [...host.querySelectorAll(".nux-t[data-i], .nux-t[data-s]")].map((t) => [t, t.getBoundingClientRect()]);
  if (labelled) groups().forEach((g, j) => {
    const a = gBefore[j], b = g.getBoundingClientRect();
    if (!a || (Math.abs(a.left - b.left) < 1 && Math.abs(a.top - b.top) < 1)) return;
    shift.set(g, [a.left - b.left, a.top - b.top]);
    g.animate([{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px)` }, { transform: "none" }], { duration: 560, easing: "cubic-bezier(.3, 0, .2, 1)" });
  });
  let k = 0;
  tiles.forEach(([t, b]) => {
    const a0 = before.get(key(t)), [sx, sy] = shift.get(t.closest(".nux-g")) || [0, 0];
    const a = a0 && { left: a0.left - sx, top: a0.top - sy, width: a0.width };
    // a tile going into an outline: the outline stays until the tile is resting in it, then goes
    const u = t.querySelector(".nux-under");
    if (u) {
      const moved = a && (Math.abs(a.left - b.left) > 1 || Math.abs(a.top - b.top) > 1);
      if (!moved) u.remove();
      else {
        const sc = b.width ? a.width / b.width : 1;
        t.querySelector(".tile").animate([{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${sc})`, transformOrigin: "0 0" },
          { transform: "none", transformOrigin: "0 0" }], { duration: 560, easing: "cubic-bezier(.3, 0, .2, 1)" })
          .finished.then(() => u.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: "forwards" }).finished).then(() => u.remove(), () => u.remove());
        return;
      }
    }
    if (!a) return enter ? enter(t, k++) : t.animate([{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }],
      { duration: 300, delay: 120 + k++ * 30, easing: "ease-out", fill: "backwards" });
    const sc = b.width ? a.width / b.width : 1;
    t.animate([{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${sc})`, transformOrigin: "0 0" },
      { transform: "none", transformOrigin: "0 0" }], { duration: 520, easing: "cubic-bezier(.3, 0, .2, 1)" });
  });
}

let showing = 0;   // (bumped on each step shown: a delayed move from a step you've left is dropped)
function show(n) {
  const p0 = STEPS[n]?.parts ? Math.min(partNext, STEPS[n].parts.length - 1) : 0;   // (a part to start at: progress bar)
  partNext = 0;
  cur = n;
  if (!host) return;
  const id = ++showing, here = () => host && showing === id;
  const step = STEPS[n];
  const last = n + 1 === STEPS.length;
  progress(beatAt(n) + p0);
  // (in turn: her line, a sentence at a time; then the outlines; then the task; then the hand)
  let ready = 0;   // (her line goes in with the tiles' move, so they glide to where it leaves them: below)
  const task = $q(".nux-task"), next = $q(".nux-next"), pond = $q(".nux-pond");
  // a wrong tap's hint goes under the tiles; the task above them stays
  const err = $q(".nux-err");
  const setTask = (t, nope = false) => {
    if (nope) { err.textContent = t || ""; err.classList.remove("show"); void err.offsetWidth; err.classList.add("show"); return; }
    task.textContent = t || ""; err.textContent = ""; err.classList.remove("show");
  };
  setTask("");
  pond.innerHTML = "";
  next.textContent = step.next || "Continue";
  // (Continue waits until everything on this step is in)
  (next.classList.add("nux-wait"), next.disabled = true);
  const ok = (at) => setTimeout(() => here() && (next.classList.remove("nux-wait"), next.disabled = false), at);
  next.onclick = () => (last ? (progress(BEATS), finish()) : go(n + 1));
  $q(".nux-board").onclick = null;
  // the outlines and tiles stay from the step before, gliding to where this step has them
  // (the goal's outlines come in one by one, left to right, each dropping into place with a little bounce)
  // (just the outlines, in the middle, until the task and your tiles come in above them: css, .nux-play.solo)
  const play = $q(".nux-play"), wasSolo = play.classList.contains("solo") || !play.dataset.seen;
  play.dataset.seen = "1";
  const reveal = step.parts && wasSolo;
  const dealIn = step.sortTo
    ? (t, k) => t.animate([{ opacity: 0, transform: "translateY(-18px) scale(.8)" }, { opacity: 1, transform: "none" }],
      { duration: 360, delay: ready + 100 + k * 35, easing: "cubic-bezier(.3, 1.45, .5, 1)", fill: "backwards" })
    // (the hand, once her line and the task are in: a tile after another, left to right)
    : step.parts && !reveal ? (t, k) => t.animate([{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }],
      { duration: 320, delay: ready + 250 + k * 30, easing: "ease-out", fill: "backwards" })
    : null;
  flip(() => {
    ready = say(step.say ?? step.parts[p0].say, true);
    play.classList.toggle("solo", !step.parts || wasSolo);
    $q(".nux-board").classList.remove("slotted");
    const done = p0 ? [...step.slots, ...step.parts.slice(0, p0).flatMap((x) => x.find.map((g) => g.is))] : null;
    if (step.slots) slotBoard(step, done || (step.slots.length && lastPlaced?.length === step.slots.length ? lastPlaced : step.slots)); else board(step, step.groups);
  }, dealIn);
  // the task and your tiles come in above the outlines, pushing them down
  // (one thing at a time: her line; then the outlines make room as the task comes in; then your tiles, one by one)
  if (reveal) setTimeout(() => here() && flip(() => play.classList.remove("solo"),
    (t, k) => t.animate([{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }],
      { duration: 320, delay: 520 + k * 40, easing: "ease-out", fill: "backwards" })), ready + 150);
  const wrong = (t, hint = step.hint) => {
    t.animate([{ transform: "translateX(0)" }, { transform: "translateX(-5px)" }, { transform: "translateX(5px)" }, { transform: "translateX(-3px)" }, { transform: "none" }], { duration: 320 });
    setTask(hint, true);
  };

  // the outlines come in, then slide apart into their sets and pair; her next line after (Continue once all are in)
  const sorted = step.sortTo ? ready + 100 + 14 * 35 + 400 : ready;
  if (step.sortTo) setTimeout(() => here() && relay(step, step.sortTo), sorted);
  if (step.then) {
    const at = sorted + 900;
    setTimeout(() => { if (here()) { let r = 0; flip(() => { r = say(step.then); }); ok(r); if (beatsIn(step) > 1) progress(beatAt(n) + 1); } }, at);
  } else if (!step.parts) ok(sorted + 600);

  // tap a tile of a group to pick the whole group; a wrong one shakes and she gives a hint; once all are found, they settle
  // tap a tile of a group to pick the whole group, which lifts, then moves up into the next empty outline; a wrong
  // one shakes and she gives a hint. Each part done, she says the next; the last one done, Continue.
  if (step.parts) {
    // (opened at a later part: the parts before it already done, their groups in their outlines)
    const placed = [...step.slots, ...step.parts.slice(0, p0).flatMap((x) => x.find.map((g) => g.is))];
    let p = p0, found = new Set();
    const part = () => step.parts[p];
    setTask(part().task);
    appear(task, ready + 250);
    // (from one task to the next, the line changes in place: out, then the new one in)
    const swapTask = (t) => task.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: "ease-in", fill: "forwards" }).finished
      .then(() => { if (!here()) return; task.getAnimations().forEach((x) => x.cancel()); setTask(t); task.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: "ease-out" }); });
    // left a while without a tap, the tiles she means jump up and down together (one set or pair not yet found),
    // and again every few seconds until you tap
    let idle = 0;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const nudge = (wait = 5000) => {
      clearTimeout(idle);
      if (calm) return;
      idle = setTimeout(function hop() {
        if (!here() || p >= step.parts.length) return;
        const g = part().find.findIndex((_, k) => !found.has(k));
        if (g < 0) return;
        part().find[g].is.forEach((j) => host.querySelector(`.nux-t[data-i="${j}"] .tile`)?.animate(
          [{ transform: "none" }, { transform: "translateY(-12px)", offset: .2 }, { transform: "none", offset: .4 },
            { transform: "translateY(-12px)", offset: .6 }, { transform: "none", offset: .8 }, { transform: "none" }],
          { duration: 900, easing: "ease-in-out" }));
        idle = setTimeout(hop, 3500);
      }, wait);
    };
    nudge(ready + 5000);
    $q(".nux-board").onclick = (e) => {
      const t = e.target.closest(".nux-t");
      if (!t || p >= step.parts.length) return;
      nudge();
      const i = +t.dataset.i, g = part().find.findIndex((x) => x.is.includes(i));
      if (g < 0) return wrong(t, part().hint);
      if (found.has(g)) return;
      found.add(g);
      part().find[g].is.forEach((j) => host.querySelector(`.nux-t[data-i="${j}"]`)?.classList.add("picked"));
      setTask(part().task);
      placed.push(part().find[g].is);
      lastPlaced = [...placed];
      const now = [...placed];
      setTimeout(() => here() && flip(() => slotBoard(step, now)), 450);
      if (found.size < part().find.length) return;
      found = new Set();
      p++;
      if (p < step.parts.length) { setTimeout(() => { if (here()) { let r = 0; flip(() => { r = say(part().say); }); setTimeout(() => here() && swapTask(part().task), r); progress(beatAt(n) + p); nudge(r + 5000); } }, 1000); return; }
      // your tiles all in: the task goes, and the whole set moves back up to the middle
      setTimeout(() => here() && task.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: "forwards" }), 700);
      setTimeout(() => here() && flip(() => { play.classList.add("solo"); task.getAnimations().forEach((x) => x.cancel()); setTask(""); }), 1100);
      clearTimeout(idle);
      $q(".nux-board").onclick = null;
      setTimeout(() => here() && (next.classList.remove("nux-wait"), next.disabled = false), 900);
    };
  }

  // a turn: Draw brings a tile in from the wall, then you throw one away (or, with the tile you need, win)
  if (step.draw !== undefined) {
    next.textContent = "Draw a tile";
    next.onclick = () => {
      const k = step.tiles.length, drawn = { ...step, tiles: [...step.tiles, step.draw] };
      const groups = step.win ? step.groups.map((g) => (g.type === "part" ? { type: "set", is: [...g.is, k] } : g))
        : [...step.groups, { type: "drawn", is: [k] }];   // (the new tile, a little apart)
      relay(drawn, groups);
      const t = host.querySelector(`.nux-t[data-i="${k}"]`);
      t.animate([{ opacity: 0, transform: "translateY(-48px)" }, { opacity: 1, transform: "none" }], { duration: 460, easing: "cubic-bezier(.3, 0, .2, 1)" });
      if (step.win) {
        next.textContent = "Mahjong!";
        next.onclick = () => {
          host.querySelectorAll(".nux-t").forEach((x, j) => x.firstChild.animate([{ transform: "none" }, { transform: "translateY(-8px)" }, { transform: "none" }], { duration: 420, delay: j * 40, easing: "ease-in-out" }));
          say(midGame ? "That's the basics. Back to the table: I'll be in the corner, and you can tap me any time." : step.done);
          next.textContent = midGame ? "Back to the table" : step.next;
          next.onclick = () => finish();
        };
        return;
      }
      (next.classList.add("nux-wait"), next.disabled = true);
      setTask(step.task);
      $q(".nux-board").onclick = (e) => {
        const x = e.target.closest(".nux-t");
        if (!x) return;
        const i = +x.dataset.i;
        if (i !== k) return wrong(x);
        $q(".nux-board").onclick = null;
        setTask("");
        // the tile goes to the middle of the table, and the hand closes up
        const from = x.getBoundingClientRect();
        pond.innerHTML = `<span class="nux-t">${tileHtml(step.draw, { size: "nuxt" })}</span>`;
        const to = pond.firstChild.getBoundingClientRect();
        pond.firstChild.animate([{ transform: `translate(${from.left - to.left}px, ${from.top - to.top}px)` }, { transform: "none" }], { duration: 480, easing: "cubic-bezier(.3, 0, .2, 1)" });
        relay(drawn, step.groups);
        next.textContent = "Continue";
        next.onclick = () => (last ? finish() : go(n + 1));
        (next.classList.remove("nux-wait"), next.disabled = false);
      };
    };
  }
}
