// Practice mode ("Learn to play", the hand right after the walkthrough, js/learn.js). Your hand is set, and so is what
// the others throw, so the hand always plays the same way: you throw the lone tiles; Player 2 throws a Red dragon (you
// peng it), Player 3 a 9 Bamboo (you chow it with your 7 and 8), and once you're one tile away, Players 1 and 2 throw
// tiles you can't use, then Player 3 throws the 4 Circles that wins it. Only a tile she'd throw can be picked, and she
// says what happens at each step. It lasts until that hand is over.
// The game (js/ui.js) asks this file what to do at each of those moments; the rigging (rig, give) only moves tiles
// around in the game's state, so it can be checked on its own (tests/practice.test.mjs).
import { kindOf } from "./engine.js";
import { claimPendingFor } from "./game.js";
import { hint } from "./coach.js";
import { term } from "./lang.js";

// tile kinds: Characters 0–8, Circles 9–17, Bamboo 18–26, winds 27–30, dragons 31–33
// Your hand: the 14th is the tile you take as East.
export const HAND = [0, 1, 2, 10, 11, 13, 13, 24, 25, 31, 31, 30, 29, 8];
// What the others throw, in turn (`call`: the kinds you lift from your hand to take it)
export const THROWS = [{ p: 1, k: 28 }, { p: 2, k: 31, call: [31, 31] }, { p: 1, k: 27 }, { p: 2, k: 33 },
  { p: 3, k: 26, call: [24, 25] }, { p: 1, k: 28 }, { p: 2, k: 32 }, { p: 3, k: 12 }];
const WAIT = THROWS.findIndex((t) => t.k === 26) + 1;   // (your discard after the chow: you're one tile away)

/* ---------------- the rigging (game state only) ---------------- */

// Your 13, then the 14th on top of the wall (taken before the dice are skipped). Tiles you need come from the wall or
// the others' hands, swapped for ones you don't.
export function rig(state) {
  const me = state.players[0];
  const rest = [...me.hand];
  const keep = HAND.slice(0, 13).map((k) => { const i = rest.findIndex((id) => kindOf(id) === k); return { k, id: i < 0 ? null : rest.splice(i, 1)[0] }; });
  for (const t of keep) {
    if (t.id !== null) continue;
    const out = rest.pop();
    for (const arr of [state.wall, state.players[1].hand, state.players[2].hand, state.players[3].hand]) {
      const i = arr.findIndex((id) => kindOf(id) === t.k);
      if (i < 0) continue;
      t.id = arr[i]; arr[i] = out;
      break;
    }
  }
  me.hand = keep.map((t) => t.id);
  const k = HAND[13], w = state.wall.findIndex((id) => kindOf(id) === k);
  if (w >= 0) [state.wall[0], state.wall[w]] = [state.wall[w], state.wall[0]];
  else for (const pl of state.players.slice(1)) {
    const i = pl.hand.findIndex((id) => kindOf(id) === k);
    if (i >= 0) { [pl.hand[i], state.wall[0]] = [state.wall[0], pl.hand[i]]; break; }
  }
}

// A tile of kind k for player p to throw: from their hand, or swapped in from the wall or another player's.
export function give(state, p, k) {
  const pl = state.players[p];
  const own = pl.hand.find((id) => kindOf(id) === k);
  if (own !== undefined) return own;
  const out = pl.hand.find((id) => !HAND.includes(kindOf(id)) && !THROWS.some((t) => t.k === kindOf(id))) ?? pl.hand[0];
  for (const arr of [state.wall, ...state.players.filter((x, q) => q !== p && q !== 0).map((x) => x.hand)]) {
    const i = arr.findIndex((id) => kindOf(id) === k);
    if (i < 0) continue;
    const id = arr[i];
    arr[i] = out; pl.hand[pl.hand.indexOf(out)] = id;
    return id;
  }
  return null;
}

/* ---------------- the practice hand as it's played ---------------- */

let now = null;   // { hand, told, step, line }: the hand being practised, or null
// her bubble (given by ui.js): show(text) keeps it up until the next one; hide(); shown(): it's a practice line
let bubble = { show() {}, hide() {}, shown: () => false };
let asideTimer = 0;

export function init(b) { bubble = b; }
export const on = () => !!now;

// Starts the practice hand in a game that's just been dealt.
export function start(state) {
  rig(state);
  now = { hand: state.handNo, told: false, step: 0, line: null };
}

// Out of practice: her practice line goes too, and she's back to her usual self for the real game.
export function end() {
  if (!now) return;
  now = null;
  clearTimeout(asideTimer);
  document.body.classList.remove("in-practice");
  themeColor(null);
  if (bubble.shown()) bubble.hide();
}

// Her practice lines stay up until the next one; a quick aside, like "I wouldn't pick that one", gives way to the line
// it interrupted.
export function say(text, aside = false) {
  if (!now) return;   // (a line still on its way when practice ended)
  clearTimeout(asideTimer);
  if (!aside) now.line = text;
  bubble.show(text);
  if (aside) asideTimer = setTimeout(() => (now?.line ? say(now.line) : bubble.hide()), 4000);
}
const sayLater = (text, ms) => setTimeout(() => say(text), ms);

// Each render: it stays through the win, until a new hand starts; the "Practice mode" banner shows while it lasts.
export function sync(state) {
  if (now && state.handNo !== now.hand) end();
  document.getElementById("practiceTag").hidden = !now;
  document.body.classList.toggle("in-practice", !!now);
  themeColor(now ? "#d8241e" : null);   // (she stays at the table when the practice hand is won)
}

// The hand is over (you won it): her own closing line, not the one-tile-away one.
export function won() { if (now) sayLater("You did it! That's a whole hand, start to finish. The next game is for real.", 1200); }

// Another player's turn: the tile they throw (the script's, or what they'd throw anyway). They never win or call.
export function botDiscard(state, p, own) {
  const t = THROWS[now.step];
  if (t?.p !== p) return own;
  now.step++;
  if (t.call) sayLater(t.call[0] === t.k
    ? `You have two of these. Tap them to take it and make a ${term("peng")}: three of a kind.`
    : `${state.players[3].name} sits right before you, so you can take their tile for a run. Tap your 7 and 8 Bamboo.`, 400);
  return give(state, p, t.k);
}

// You've thrown a tile away.
export function discarded() {
  if (!now) return;
  if (!now.told) { now.told = true; sayLater("Now the others do the same: draw a tile, then discard one.", 500); }
  else if (now.step === WAIT) sayLater("You're one tile away from winning! Your 2 and 3 Circles need a 1 or a 4 Circles. Now wait for one to show up.", 500);
  else { now.line = null; clearTimeout(asideTimer); bubble.hide(); }
}

// You've called a peng or chow.
export function called(type) {
  if (now && (type === "pung" || type === "chow")) sayLater(`After a ${term(type === "pung" ? "peng" : "chow")}, it's your turn again. Throw away a tile you don't need.`, 500);
}

// The call she wants you to make on the tile just thrown: the kinds to lift from your hand (or null).
export function wantedCall(state) {
  const t = now && claimPendingFor(state, 0) && THROWS[now.step - 1];
  return t?.call && kindOf(state.lastDiscard.id) === t.k ? t.call : null;
}

// Your turn: is this a tile she wouldn't throw?
export function wrongPick(state, id) {
  if (!now) return false;
  const pick = hint(state)?.pick;
  return !!pick && !(pick.ks?.length ? pick.ks : [pick.k]).includes(kindOf(id));
}

// (the phone's status bar: red while practising, as the banner under it; the page's own colour otherwise)
function themeColor(c) {
  const m = document.querySelector('meta[name="theme-color"]');
  if (!m) return;
  m.dataset.page ??= m.content;
  m.content = c || m.dataset.page;
}
