// ("Learn to play", ?start=learn, preview only) A short walkthrough for someone who has never played, before their
// first game: its own screen, one idea per step, the coach saying each one in her bubble, and only the right tiles
// doing anything. Every hand is fixed, so each step always works the same way. It ends by dealing a real game.
import { tileHtml } from "./tiles.js";
import { coachTileHtml } from "./coach-art.js?v=2";   // (the same URL as ui.js imports: one chosen coach)

// tile kinds: Characters 0–8, Circles 9–17, Bamboo 18–26, winds 27–30, dragons 31–33
const C = (n) => n - 1, O = (n) => 8 + n, B = (n) => 17 + n;
const EAST = 27, NORTH = 30, RED = 31;

/* The steps. `tiles`: the row, in order; `groups`: how it's laid out (lists of indexes into `tiles`, with "set",
   "pair", "part" or "rest"); `need`: the indexes to tap; `after`: the layout once they're found. */
const STEPS = [
  {
    say: "Hi! I'm your coach. Never played mahjong? I'll show you the basics in a minute, then we'll play a real game together.",
    tiles: [C(5), O(5), B(5), EAST, RED],
    next: "Let's start",
  },
  {
    say: "Mahjong has three suits, each numbered 1 to 9: Characters, Circles and Bamboo. There are also winds and dragons, which have no numbers.",
    tiles: [C(4), O(4), B(4), EAST, RED],
    captions: ["Characters", "Circles", "Bamboo", "Wind", "Dragon"],
    task: "Tap the Bamboo.",
    need: [2],
    hint: "Bamboo tiles have green and blue sticks.",
    done: "That's 4 Bamboo. You'll learn the rest as you play.",
  },
  {
    say: "You win by making sets. One kind of set is three in a row in one suit, like 3-4-5.",
    tiles: [O(3), B(8), O(4), EAST, O(5)],
    task: "Tap the three tiles that make a run.",
    need: [0, 2, 4],
    hint: "A run is three numbers in a row, all in the same suit.",
    done: "That's a run, called a chow. The green line marks a finished set.",
    after: [{ type: "set", is: [0, 2, 4] }, { type: "rest", is: [1, 3] }],
  },
  {
    say: "The other kind of set is three of the same tile.",
    tiles: [C(7), B(2), C(7), O(9), C(7)],
    task: "Tap the three that match.",
    need: [0, 2, 4],
    hint: "Look for three tiles that are exactly the same.",
    done: "That's a pung: three of a kind. It's a set too.",
    after: [{ type: "set", is: [0, 2, 4] }, { type: "rest", is: [1, 3] }],
  },
  {
    say: "You also need one pair: two of the same tile.",
    tiles: [RED, B(6), O(1), RED],
    task: "Find the pair.",
    need: [0, 3],
    hint: "Two tiles that are exactly the same.",
    done: "That's your pair. The gold line marks it.",
    after: [{ type: "pair", is: [0, 3] }, { type: "rest", is: [1, 2] }],
  },
  {
    say: "So a winning hand is four sets and a pair: 14 tiles. On your turn you draw a tile, then throw one away, until your hand is complete.",
    tiles: [O(5), C(2), B(4), RED, C(1), O(5), B(3), C(3), RED, B(2), O(5), B(9), B(7), B(8)],
    sortTo: [{ type: "set", is: [4, 1, 7] }, { type: "set", is: [0, 5, 10] }, { type: "set", is: [9, 6, 2] }, { type: "set", is: [12, 13, 11] }, { type: "pair", is: [3, 8] }],
  },
  {
    say: "Now it's your turn. You've drawn a tile, so you have 14, and you need to throw one away.",
    tiles: [C(1), C(2), C(3), O(5), O(5), O(5), B(2), B(3), B(4), B(7), B(8), RED, RED, NORTH],
    groups: [{ type: "set", is: [0, 1, 2] }, { type: "set", is: [3, 4, 5] }, { type: "set", is: [6, 7, 8] }, { type: "part", is: [9, 10] }, { type: "pair", is: [11, 12] }, { type: "rest", is: [13] }],
    task: "Throw away the tile that doesn't help.",
    need: [13],
    hint: "That one's part of a set. Look for the tile on its own.",
    done: "Good. The North wind didn't go with anything. The dotted line is a set that's one tile short: a 6 or 9 Bamboo would finish it.",
    discard: true,
  },
  {
    say: "Player 3 throws away the 9 Bamboo. That finishes your hand! You can take another player's tile to win.",
    claim: B(9),
    tiles: [C(1), C(2), C(3), O(5), O(5), O(5), B(2), B(3), B(4), B(7), B(8), RED, RED],
    groups: [{ type: "set", is: [0, 1, 2] }, { type: "set", is: [3, 4, 5] }, { type: "set", is: [6, 7, 8] }, { type: "part", is: [9, 10] }, { type: "pair", is: [11, 12] }],
    task: "Tap Mahjong to win.",
    next: "Mahjong!",
    done: "Mahjong! Four sets and a pair. That's the whole idea.",
  },
  {
    say: "Ready for a real game? I'll be in the corner. When I spot a better move, I'll tell you, and you can tap me any time.",
    tiles: [],
    next: "Play my first game",
  },
];

let host, resolveAll, midGame = false;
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
    host.innerHTML = `<div class="nux-top"><div class="nux-dots">${STEPS.map(() => "<i></i>").join("")}</div>
        <button type="button" class="nux-skip">Skip</button></div>
      <div class="nux-main">
        <div class="nux-say"><span class="nux-coach">${coachTileHtml()}</span><p class="nux-bubble" aria-live="polite"></p></div>
        <div class="nux-play"><p class="nux-task"></p><div class="nux-pond"></div><div class="nux-board"></div></div>
      </div>
      <div class="nux-foot"><button type="button" class="btn nux-next"></button></div>`;
    // `mount`: inside the coach's panel instead of a screen of its own (her panel shows her, so the coach here goes)
    host.classList.toggle("in-pane", !!opts.mount);
    (opts.mount || document.body).append(host);
    host.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: "ease-out" });
    host.querySelector(".nux-skip").addEventListener("click", () => finish("skip"));
    addEventListener("popstate", onPop);
    go(0);
  });
}

/* A step, with its own history entry. */
function go(n) {
  history.pushState({ nux: n }, "");
  depth = n + 1;
  show(n);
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

function say(text) {
  const b = $q(".nux-bubble");
  b.textContent = text;
  b.animate([{ opacity: 0, transform: "scale(.92) translateY(6px)" }, { opacity: 1, transform: "none" }], { duration: 380, easing: "cubic-bezier(.3, 1.4, .5, 1)" });
}

/* The row of tiles: flat, or in groups with a line under each (finished set green, pair gold, near-set dotted). */
function board(step, groups, picked = new Set()) {
  const el = $q(".nux-board");
  const tile = (i) => `<span class="nux-t${picked.has(i) ? " picked" : ""}" data-i="${i}">${tileHtml(step.tiles[i], { size: "nuxt", button: !!step.need, title: true })}${step.captions ? `<small>${step.captions[i]}</small>` : ""}</span>`;
  el.style.setProperty("--n", step.tiles.length);
  el.innerHTML = groups
    ? groups.map((g) => `<span class="nux-g ${g.type}">${g.is.map(tile).join("")}</span>`).join("")
    : `<span class="nux-g">${step.tiles.map((_, i) => tile(i)).join("")}</span>`;
}

/* Re-lays the board, the tiles gliding from where they were to where they go. */
function relay(step, groups, picked) {
  const before = new Map([...host.querySelectorAll(".nux-t")].map((t) => [t.dataset.i, t.getBoundingClientRect()]));
  board(step, groups, picked);
  host.querySelectorAll(".nux-t").forEach((t) => {
    const a = before.get(t.dataset.i), b = t.getBoundingClientRect();
    if (!a) return;
    t.animate([{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px)` }, { transform: "none" }], { duration: 520, easing: "cubic-bezier(.3, 0, .2, 1)" });
  });
}

function show(n) {
  if (!host) return;
  const step = STEPS[n];
  host.querySelectorAll(".nux-dots i").forEach((d, i) => d.classList.toggle("on", i <= n));
  host.classList.toggle("nux-end", !step.tiles.length);
  say(!midGame ? step.say
    : n === 0 ? "Here are the basics, one at a time. The table will wait for you."
    : n + 1 === STEPS.length ? "That's the basics. Back to the table: I'll be in the corner, and you can tap me any time." : step.say);
  const task = $q(".nux-task"), next = $q(".nux-next"), pond = $q(".nux-pond");
  task.textContent = step.task || "";
  task.classList.remove("ok", "nope");
  pond.innerHTML = "";
  const last = n + 1 === STEPS.length;
  next.textContent = last && midGame ? "Back to the table" : step.next || "Continue";
  next.classList.remove("nux-wait");
  next.onclick = () => (n + 1 < STEPS.length ? go(n + 1) : finish());
  board(step, step.groups);
  host.querySelectorAll(".nux-t").forEach((t, i) => t.animate([{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }],
    { duration: 300, delay: 120 + i * 30, easing: "ease-out", fill: "backwards" }));

  // the hand sorts itself into its sets and pair, a moment after it's dealt
  if (step.sortTo) setTimeout(() => host && relay(step, step.sortTo), 1500);

  // tap the right tiles: a wrong one shakes and the coach gives a hint; once they're all found, they come together
  if (step.need) {
    next.classList.add("nux-wait");
    const picked = new Set();
    $q(".nux-board").onclick = (e) => {
      const t = e.target.closest(".nux-t");
      if (!t || next.classList.contains("nux-wait") === false) return;
      const i = +t.dataset.i;
      if (!step.need.includes(i)) {
        t.animate([{ transform: "translateX(0)" }, { transform: "translateX(-5px)" }, { transform: "translateX(5px)" }, { transform: "translateX(-3px)" }, { transform: "none" }], { duration: 320 });
        task.textContent = step.hint;
        task.classList.add("nope");
        return;
      }
      picked.add(i);
      t.classList.add("picked");
      if (picked.size < step.need.length) return;
      task.textContent = "";
      task.classList.remove("nope");
      setTimeout(() => {
        if (!host) return;
        if (step.discard) {
          // the tile goes to the middle of the table, and the hand closes up
          const from = t.getBoundingClientRect();
          pond.innerHTML = `<span class="nux-t" data-i="${i}">${tileHtml(step.tiles[i], { size: "nuxt" })}</span>`;
          const to = pond.firstChild.getBoundingClientRect();
          pond.firstChild.animate([{ transform: `translate(${from.left - to.left}px, ${from.top - to.top}px)` }, { transform: "none" }], { duration: 480, easing: "cubic-bezier(.3, 0, .2, 1)" });
          relay(step, step.groups.filter((g) => !g.is.includes(i)));
        } else if (step.after) relay(step, step.after, new Set());
        say(step.done);
        next.classList.remove("nux-wait");
      }, 250);
    };
  }

  // someone else's tile: it lands in the middle, and Mahjong takes it into the near-set
  if (step.claim !== undefined) {
    pond.innerHTML = `<span class="nux-t" data-i="claim">${tileHtml(step.claim, { size: "nuxt" })}</span>`;
    pond.firstChild.animate([{ opacity: 0, transform: "translateY(-60px) rotate(-8deg)" }, { opacity: 1, transform: "none" }], { duration: 520, delay: 300, easing: "cubic-bezier(.3, 0, .2, 1)", fill: "backwards" });
    next.onclick = () => {
      const k = step.tiles.length, won = { ...step, tiles: [...step.tiles, step.claim] };
      const from = pond.firstChild.getBoundingClientRect();
      pond.innerHTML = "";
      board(won, step.groups.map((g) => (g.type === "part" ? { type: "set", is: [...g.is, k] } : g)));
      const t = host.querySelector(`.nux-t[data-i="${k}"]`), to = t.getBoundingClientRect();
      t.animate([{ transform: `translate(${from.left - to.left}px, ${from.top - to.top}px)` }, { transform: "none" }], { duration: 480, easing: "cubic-bezier(.3, 0, .2, 1)" });
      // a little wave across the winning hand
      host.querySelectorAll(".nux-t").forEach((x, j) => x.firstChild.animate([{ transform: "none" }, { transform: "translateY(-8px)" }, { transform: "none" }], { duration: 420, delay: 500 + j * 40, easing: "ease-in-out" }));
      say(step.done);
      task.textContent = "";
      next.textContent = "Continue";
      next.onclick = () => show(n + 1);
    };
  }
}
