// Rendering and input. Drives the bots on timers, asks the coach to review each of your
// decisions, and keeps a snapshot before each one so a coach note can "take it back".
import * as G from "./game.js";
import * as St from "./strategy.js";
import * as Coach from "./coach.js?v=4";   // (bump ?v= when coach.js changes)
import { kindOf, isSuited, RULES } from "./engine.js";
import { coachTileHtml, coachPortraitHtml, setCoachFigure, coachIconHtml, coachPickHtml } from "./coach-art.js?v=2";   // (deal-anim.js imports the same URL: one copy, one chosen coach)
import { dealAnimation, introDeal, cancelDice } from "./deal-anim.js?v=33";   // (bump ?v= when deal-anim.js changes, as phones keep old copies)
import { setSoundEnabled, clack } from "./sound.js";
import * as Snd from "./sound.js";   // (CALL_SOUNDS, WIN_SOUNDS: read from the module so an older cached sound.js can't stop the game loading)
import { tileConfetti } from "./confetti.js";
import { setLang, zh, term, callChar, localize } from "./lang.js";
import { swipeToClose } from "./swipe.js";
import { haptic, NATIVE } from "./native.js";
import { spring } from "./spring.js";
import { tileHtml, backHtml, tileName, WINDS, WIND_EN } from "./tiles.js";

// ?autoplay and ?sandbox are for testing: they save to their own slot so your real game is untouched.
const QS = new URLSearchParams(location.search);
// the preview site (or this computer): where the start screen's other versions (?start=…) can be tried; the public site
// ignores ?start= and always shows its own
const PREVIEW = /localhost|127\.0\.0\.1/.test(location.hostname) || location.pathname.includes("mahjong-coach-preview");
const START = PREVIEW ? QS.get("start") : null;
const dev = { advice: false };   // Developer settings (Settings → Developer): states forced for checking how they look
const TEST = QS.has("autoplay") || QS.has("sandbox") || START !== null;   // (?start=…: trying start screens, js/deal-anim.js)
const KEY = TEST ? "mahjong-coach:test" : "mahjong-coach:v1";
const $ = (id) => document.getElementById(id);
const clone = (o) => JSON.parse(JSON.stringify(o));
// The 3D version (3d.html, js/3d/) moves and draws the tiles itself. On the ordinary page this is always null.
const in3d = () => (window.mahjong3d?.on ? window.mahjong3d : null);

const PREFS = TEST ? "mahjong-coach:test-prefs" : "mahjong-coach:prefs";
// noFlowers: play without the flower and season tiles (on by default; applies from the next hand dealt)
// Cantonese by default. A saved language only counts if it was picked with the Language switch (settings saved
// before that switch was remembered as a choice carry "mandarin" just because it was the old default).
const savedPrefs = loadPrefs();
if (!savedPrefs.langChosen) delete savedPrefs.lang;
if (!savedPrefs.soundChosen) delete savedPrefs.sound;   // (sound starts off; the Sound switch in Settings turns it on. A saved choice counts only if the Sound switch itself was tapped)
const prefs = { showScores: false, autoSort: true, difficulty: "normal", sound: false, noFlowers: true, specialHands: false, lang: "cantonese", coach: "liqingzhao", rollDealer: true, ...savedPrefs };
if (prefs.coach === "guanyin") prefs.coach = "liqingzhao";   // Li Qingzhao replaced Guanyin as the coach
setCoachFigure(prefs.coach);  // Li Qingzhao or Grandma on the Coach tile and in the coach panel
Coach.setVoice(prefs.coach);  // ...and in her bubbles
// specialHands: seven pairs and thirteen orphans also win (off by default: a win is always four sets and a pair)
RULES.special = prefs.specialHands;
setLang(prefs.lang);
// never been here (or ?start=offer): at the table's first step (the dice, if there are dice) the coach offers to teach you
let offerTour = START === "offer" || START === "offer-page" || (START === null && !savedPrefs.learnTaken && !load());   // (she keeps offering, each new start with no saved game, until you open the walkthrough)
const firstVisit = !load() || START !== null;  // no saved game: start with the face-down pile and a "Start new game" button (?start=…: every time, on the test save)
let state = (START === null && load()) || G.createGame({ noFlowers: prefs.noFlowers, points: prefs.showScores });   // (?start=…: always a fresh game)
state.points = prefs.showScores;  // Scores on = playing with points (a win needs points); off = any complete hand wins
G.refreshNames(state);
let notes = [];            // coach notes this session; `snapshot` = state before your move
let history = [];          // Undo: { state, notes, moves } before each of your moves this hand, latest last
let moves = [];            // the hand summary: each of your decisions this hand, { type, ok, away }
let tookBack = 0;          // moves undone or taken back this hand
let summarized = null;     // the result the coach has already summed up
let selected = null;       // tile id raised in your hand
let extra = [];            // more of the same tile raised with it, to set down four of a kind as a kong
let dealing = false;       // the shuffle-and-deal animation is playing: nothing else moves
let diceBar = null;        // the dice start screen's words in the white box: { say, btn }
let diceSeats = null;      // the dice start screen: the circles say You, 1, 2, 3 ("before" the roll; "after": the dealer's is red)
let handDown = false;      // the dice start screen: your tiles lie face down until the game starts
/* Sound during play (the user's choice): only your pung, chow or kong (the tiles snapping together: three quick clacks)
   and your Mahjong (a tile set down, then a short rattle, as the hand is laid out). Everything else is silent. */
// (which version of each: picked on sounds.html while we compare them, kept on this device)
const soundPick = (key, all, dflt) => { try { const v = localStorage.getItem(key); return all[v] ? v : dflt; } catch { return dflt; } };
const callSound = () => { const all = Snd.CALL_SOUNDS; if (all) all[soundPick("mahjong-coach:call-sound", all, "clacks")].play(); else clack(0, 0.45); };
const winSound = () => { const all = Snd.WIN_SOUNDS; if (all) all[soundPick("mahjong-coach:win-sound", all, "rattle")].play(); else clack(0, 0.6); };
let announce = null;       // a bot just called a peng / chow / kong: shown in the white box until you press Continue
let epoch = 0;             // bumps to cancel pending bot timers (take-back, new game)
let pane = { open: false, view: "list", id: null, hint: null, held: false };   // held: she stays large while it's open
let bubbleTimer = 0;
let lastDrawn = null;
let nudge = null;          // { id, html }: why a call you tried isn't possible (cleared on the next discard)
let callPick = [];         // tiles you've tapped from your hand to call the discard with
// Your own tile order when Autosort is off (tile ids, left to right). Saved per browser.
const ORDER = TEST ? "mahjong-coach:test-order" : "mahjong-coach:order";
let myOrder = (() => { try { return JSON.parse(localStorage.getItem(ORDER)) || []; } catch { return []; } })();
function saveOrder() { try { localStorage.setItem(ORDER, JSON.stringify(myOrder)); } catch { /* storage unavailable */ } }
function loadPrefs() { try { return JSON.parse(localStorage.getItem(PREFS)) || {}; } catch { return {}; } }
function savePrefs() { try { localStorage.setItem(PREFS, JSON.stringify(prefs)); } catch { /* storage unavailable */ } }
// ?autoplay plays your seat too (with occasional deliberate mistakes) — for testing the flow.
const AUTO = QS.has("autoplay");

/* ---------------- persistence (this browser only) ---------------- */

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    return s && s.version === 1 && s.players ? s : null;
  } catch { return null; }
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* storage unavailable */ }
}

/* ---------------- game loop ---------------- */

/* A winning tile (drawn, or thrown by someone) wins for you straight away: no Mahjong button to press. */
function canAutoWin() {
  if (myTurn()) { const o = G.actOptions(state, 0); return !!(o.tsumo && o.tsumo.legal); }
  return G.claimPendingFor(state, 0) && !!state.claim.options[0].win;
}
function autoWin() {
  if (myTurn()) act({ type: "tsumo" }); else claim({ type: "win" });
  celebrateSoon(celebrate);
}
/* The confetti comes a beat after the win, once the winning hand has settled on screen (and not at all if
   the hand has moved on by then, say New game was pressed). */
const CONFETTI_DELAY = 600;
function celebrateSoon(burst) {
  const hand = state.handNo;
  setTimeout(() => {
    const r = state.result;
    if (state.handNo === hand && state.phase === "over" && r && r.type !== "draw" && r.winner === 0) burst();
  }, CONFETTI_DELAY);
}
/* Your win: tiles from your winning hand burst out of the winning tile (the big one in the white box). */
function celebrate() {
  const el = document.querySelector("#bar .inplay .tile") || document.querySelector("#hand .won-tile");
  const me = state.players[0];
  tileConfetti(el ? el.getBoundingClientRect() : null, [...me.hand.map(kindOf), ...me.melds.flatMap((m) => m.tiles.map(kindOf))]);
}

function delay() {
  const ph = state.phase;
  if (!AUTO && canAutoWin()) return 450;  // a moment to see the tile arrive, then the win
  if (ph === "draw") return state.current === 0 ? 280 : 260;
  if (AUTO && ph !== "over") return 120;
  if (ph === "act") return state.current === 0 ? null : practice ? 1400 : 720;
  if (ph === "claim") return G.claimPendingFor(state, 0) ? null : 1000;
  if (AUTO && ph === "over") return 600;
  return null;
}

function schedule() {
  if (dealing || announce) return;  // nothing moves while a hand is dealt, or until you've seen another player's call
  const my = ++epoch;
  const d = delay();
  if (d === null) return;
  setTimeout(() => { if (my === epoch) tick(); }, d);
}

function botsRespond() {
  for (const q of Object.keys(state.claim.options)) {
    if (+q !== 0 && !state.claim.responses[q]) G.respond(state, +q, practice ? { type: "pass" } : St.botClaim(state, +q, state.claim.options[q], prefs.difficulty));
  }
}

function autoMove() {
  if (myTurn()) {
    const o = G.actOptions(state, 0);
    let a = St.botAct(state, 0, o);
    if (Math.random() < 0.3) { const h = state.players[0].hand; a = { type: "discard", id: h[Math.floor(Math.random() * h.length)] }; }
    if (a.type === "tsumo") return act({ type: "tsumo" });
    if (a.type === "kong") return act({ type: "kong", k: a.k, kongType: a.kongType });
    return act(a);
  }
  const o = state.claim.options[0];
  let r = St.botClaim(state, 0, o);
  if (Math.random() < 0.4) r = o.pung && Math.random() < 0.5 ? { type: "pung" } : { type: "pass" };
  return claim(r);
}

function tick() {
  const ph = state.phase;
  if (AUTO && (myTurn() || G.claimPendingFor(state, 0))) return autoMove();
  if (AUTO && ph === "over") { (state.noFlowers = prefs.noFlowers, G.nextHand(state)); return update(); }
  if (canAutoWin()) return autoWin();
  if (ph === "draw") G.drawTurn(state);
  else if (ph === "act" && state.current !== 0 && practice) {
    // (practice: each throws the tile the script gives them, never winning or calling)
    const p = state.current, t = PRACTICE_THROWS[practice.step];
    if (t?.p === p) practice.step++;
    const a = St.botAct(state, p, G.actOptions(state, p), prefs.difficulty);
    G.discard(state, p, t?.p === p ? practiceGive(p, t.k) : a.type === "discard" ? a.id : state.players[p].hand.at(-1));
    if (t?.p === p && t.call) setTimeout(() => practiceSay(t.call[0] === t.k
      ? `You have two of these. Tap them to take it and make a ${term("peng")}: three of a kind.`
      : `${state.players[3].name} sits right before you, so you can take their tile for a run. Tap your 7 and 8 Bamboo.`), 400);
  }
  else if (ph === "act" && state.current !== 0) {
    const p = state.current;
    const a = St.botAct(state, p, G.actOptions(state, p), prefs.difficulty);
    if (a.type === "tsumo") G.tsumo(state, p);
    else if (a.type === "kong") G.declareKong(state, p, a.k, a.kongType);
    else G.discard(state, p, a.id);
  } else if (ph === "claim") {
    botsRespond();
    if (!G.claimPendingFor(state, 0)) resolveClaims();
  }
  update();
}

function update() {
  render();
  save();
  schedule();
  guideStep();
  sayHelpLine();
}

/* The guided first hand (a game started from the "tip" start screen): in your first few turns the coach says a
   little more (what a winning hand is, to watch the discards, how to take one), then steps back to her usual
   tips. Her real tips always come first: a guide line waits while one is showing. */
let guide = START === "tip" ? { hand: null, turns: 0, turnKey: null, said: new Set() } : null;
function guideStep() {
  if (!guide || dealing || AUTO) return;
  if (guide.hand === null) guide.hand = state.handNo;
  if (state.handNo !== guide.hand || state.phase === "over") { guide = null; return; }
  if (myTurn()) {
    const key = state.wall.length;
    if (guide.turnKey !== key) { guide.turnKey = key; guide.turns++; }
  }
  const b = $("bubble");
  if (!b.hidden && b.dataset.id !== "guide") return;  // a real tip is showing
  const tell = (id, text) => {
    if (guide.said.has(id)) return false;
    guide.said.add(id);
    showBubble({ id: "guide", bubble: text }, 14000);
    return true;
  };
  if (myTurn() && guide.turns === 1) tell("goal", Coach.say("Let's start with the goal: four sets and a pair. A set is three in a row in one suit, or three the same.", "Listen carefully: four sets and a pair. A set is three in a row in one suit, or three the same."));
  else if (!myTurn() && guide.turns === 1 && state.phase !== "claim") tell("watch", Coach.say("Now let's watch what the others throw away. If one finishes a set for you, you can take it.", "Now, eyes on what the others throw away. If one finishes a set for you, take it."));
  else if (G.claimPendingFor(state, 0) && !state.claim.options[0].none) tell("take", "You can take this tile. Tap the tiles in your hand it makes a set with, then Call.");
  else if (myTurn() && guide.turns >= 3 && tell("done", Coach.say("That's all you need to begin. I'll stay close and help when I can.", "That's all you need. Go on, play! I'll tell you if you go wrong."))) guide = null;
}

/* ("Learn to play", preview only) After the walkthrough the game plays as usual. */

/* After the walkthrough, one line from her: tap her for help (said once the table is showing). */
let helpLinePending = false;
function sayHelpLine() {
  if (!helpLinePending || (dealing && !document.body.classList.contains("dice-seated"))) return;
  const line = typeof helpLinePending === "string" ? helpLinePending : "If you need any help, just tap me.";
  helpLinePending = false;
  if (practice) return void setTimeout(() => practice && practiceSay(line), 600);   // (practice: it stays up until your discard)
  setTimeout(() => showBubble({ id: "help", bubble: line }, line.length > 40 ? 14000 : 8000), 600);
}

/* Stuck: when it's your move, the page is on screen and in front, and you haven't touched anything for a while,
   she offers to help (once per move). */
const STUCK_MS = 30000;
let lastInput = Date.now(), moveKey = "", moveStart = Date.now(), stuckSaid = "";
["pointerdown", "keydown"].forEach((t) => addEventListener(t, () => { lastInput = Date.now(); }, true));
setInterval(() => {
  const claim = G.claimPendingFor(state, 0) && !state.claim.options[0].none;
  const key = myTurn() || claim ? `${state.handNo}:${state.wall.length}:${state.phase}:${state.players[0].hand.length}` : "";
  if (key !== moveKey) { moveKey = key; moveStart = Date.now(); }
  if (!key || key === stuckSaid || dealing || AUTO || practice || handDown || pane.open || !$("settings").hidden || !$("bubble").hidden) return;
  if (document.visibilityState !== "visible" || !document.hasFocus()) return;
  if (Date.now() - Math.max(lastInput, moveStart) < STUCK_MS) return;
  stuckSaid = key;
  showBubble({ id: "help", bubble: "Not sure what to do? Tap me for help." }, 15000);
}, 1000);

/* ---------------- your moves ---------------- */

function myTurn() { return state.phase === "act" && state.current === 0; }

function act(action) {
  const before = clone(state);
  remember(before, action.type !== "tsumo");
  const n = Coach.reviewAct(before, action);
  haptic(action.type === "tsumo" ? "win" : "firm");
  if (action.type === "tsumo") winSound(); else if (action.type === "kong") callSound();
  if (action.type === "discard") {
    G.discard(state, 0, action.id);
    moves.push({ type: "discard", ok: !n, away: Coach.distance(state) });
    if (practice && !practice.told) { practice.told = true; setTimeout(() => practiceSay("Now the others do the same: draw a tile, then discard one."), 500); }
    else if (practice && practice.step === PRACTICE_WAIT) setTimeout(() => practiceSay("You're one tile away from winning! Your 2 and 3 Circles need a 1 or a 4 Circles. Now wait for one to show up."), 500);
    else if (practice) { practice.line = null; clearTimeout(bubbleTimer); hideBubble(); }
  }
  else if (action.type === "tsumo") G.tsumo(state, 0);
  else if (action.type === "kong") G.declareKong(state, 0, action.k, action.kongType);
  selected = null; extra = [];
  nudge = null;
  pane.hint = null;
  addNote(n, before);
  update();
}

/* Resolve the open claim; if another player called a set, keep it on screen until you press Continue. */
function resolveClaims() {
  const before = state.players.map((pl) => pl.melds.length);
  const from = state.lastDiscard?.from;
  G.resolveClaims(state);
  if (AUTO) return;
  for (const q of [1, 2, 3]) {
    if (state.players[q].melds.length > before[q]) {
      const m = state.players[q].melds[state.players[q].melds.length - 1];
      announce = { q, type: m.type, k: kindOf(m.claimed), from, tiles: m.tiles.map(kindOf) };
    }
  }
}

function claim(resp) {
  if (!G.claimPendingFor(state, 0)) return;
  if (resp.type === "pass" && practiceCall()) return practiceSay("Let's take this one.", true);
  const before = clone(state);
  remember(before, resp.type !== "win");
  const n = Coach.reviewClaim(before, resp);
  nudge = null;
  callPick = [];
  if (resp.type !== "pass") haptic(resp.type === "win" ? "win" : "firm");
  if (resp.type === "win") winSound(); else if (resp.type !== "pass") callSound();
  G.respond(state, 0, resp);
  if (practice && (resp.type === "pung" || resp.type === "chow")) setTimeout(() => practice && practiceSay(`After a ${term(resp.type === "pung" ? "peng" : "chow")}, it's your turn again. Throw away a tile you don't need.`), 500);
  // a real choice (you could have taken it, and didn't win with it) counts towards the summary
  if (!before.claim.options[0].none && resp.type !== "win") moves.push({ type: "claim", ok: !n, away: Coach.distance(state) });
  botsRespond();
  resolveClaims();
  pane.hint = null;
  addNote(n, before);
  update();
}

/* Calling is up to you: nothing tells you a peng, chow or kong is possible. Tap tiles in your hand to lift
   them and Continue turns into Call. If it isn't a real call, a short line says why. Mahjong only appears
   when you can actually win. */
const nudgeKey = () => `${state.handNo}:${state.phase}:${state.current}:${state.lastDiscard?.id ?? ""}:${state.wall.length}`;
function say(html) { nudge = { key: nudgeKey(), html }; render(); }
const tx = (k) => tileHtml(k, { size: "xs" });
// a curved arrow turning back, for Undo and Take it back
const UNDO_ICON = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>`;

function callPicked() {
  const ld = state.lastDiscard;
  const o = state.claim.options[0];
  const k = kindOf(ld.id);
  const ks = callPick.map(kindOf).sort((a, b) => a - b);
  if (ks.length < 2) return say(`A call needs two tiles from your hand to go with ${tx(k)} (three for a kong). Tap one more.`);
  const same = ks.every((x) => x === k);
  if (same && ks.length === 2) return o.pung ? claim({ type: "pung" }) : say(`You can't peng this tile.`);
  if (same && ks.length === 3) return o.kong ? claim({ type: "kong" }) : say(`There are no tiles left to replace a kong with, so you can't kong now. Pick two for a peng instead.`);
  const run = [...ks, k].sort((a, b) => a - b);
  const isRun = ks.length === 2 && run.every((x) => x < 27 && Math.floor(x / 9) === Math.floor(k / 9)) && run[1] === run[0] + 1 && run[2] === run[1] + 1;
  if (!isRun) {
    if (ks.length === 2 && !isSuited(k)) return say(`Winds and dragons can't make a run. Pick two ${tx(k)} for a peng.`);
    return say(`Those don't make a set with ${tx(k)}. A peng is two more ${tx(k)}${isSuited(k) ? `; a chow is two tiles that run with it, like ${runExample(k)}` : ""}.`);
  }
  if (ld.from !== 3) return say(`That's a chow, and you can only chow the player right before you (${state.players[3].name}). From ${state.players[ld.from].name} you can only peng (three of a kind), kong (four of a kind) or win.`);
  return claim({ type: "chow", chow: ks });
}
/* The call button is named after the set your lifted tiles make with the discard: Peng (two more of it),
   Kong (three more) or Chow (two that run with it). Anything else, or just one tile so far, stays "Call". */
function callLabel() {
  const k = kindOf(state.lastDiscard.id);
  const ks = callPick.map(kindOf).sort((a, b) => a - b);
  // each with its Chinese character, in the tiles' brush font, and its name in the chosen language:
  // 碰 Pèng, 杠 Gàng, 吃 Chī (Mandarin) or 碰 Pung, 槓 Kong, 吃 Chow (Cantonese)
  const label = (t) => `<span class="call-zh">${callChar(t)}</span>${term(t, true)}`;
  if (ks.length >= 2 && ks.every((x) => x === k)) return ks.length === 2 ? label("peng") : label("kong");
  if (ks.length === 2 && isSuited(k)) {
    const run = [...ks, k].sort((a, b) => a - b);
    if (run.every((x) => Math.floor(x / 9) === Math.floor(k / 9)) && run[1] === run[0] + 1 && run[2] === run[1] + 1) return label("chow");
  }
  return "Call";
}
function mahjongOnDiscard() {
  if (!state.claim.options[0].win) return;
  const burst = celebrateFrom(kindOf(state.lastDiscard.id));
  claim({ type: "win" });
  celebrateSoon(burst);
}
function mahjongOnTurn(from = null) {
  const o = G.actOptions(state, 0);
  if (!(o.tsumo && o.tsumo.legal)) return;
  const burst = celebrateFrom(null, from);
  act({ type: "tsumo" });
  celebrateSoon(burst);
}
/* Your win: tiles from your hand burst out of the Mahjong button as confetti. Where the button is has to be
   measured before the win re-renders the bar, so this measures first and returns the burst to fire after. */
function celebrateFrom(extra = null, from = null) {
  const btn = from || document.querySelector("#bar .btn.red");
  const rect = btn ? btn.getBoundingClientRect() : null;
  const me = state.players[0];
  const kinds = [...me.hand.map(kindOf), ...me.melds.flatMap((m) => m.tiles.map(kindOf)), ...(extra !== null ? [extra] : [])];
  return () => tileConfetti(rect, kinds);
}
function runExample(k) {
  const n = k % 9;
  const pair = n <= 6 ? [k + 1, k + 2] : [k - 2, k - 1];
  return pair.map((x) => tileHtml(x, { size: "xs" })).join("");
}

function addNote(n, before) {
  if (!n || practice) return;   // (practice: her own lines instead)
  n.snapshot = before;
  n.read = false;
  notes.push(n);
  showBubble(n);
  const c = $("coach");
  c.classList.remove("alert");
  void c.offsetWidth;
  c.classList.add("alert");
  if (pane.open) { pane.view = "note"; pane.id = n.id; n.read = true; }
}

/* Undo: the state before each of your moves this hand (and how many coach notes there were then). A win isn't
   kept as a step, so Undo never takes back a win. */
function remember(before, undoable) {
  if (undoable) history.push({ state: before, notes: notes.length, moves: moves.length });
}
function undo() {
  const h = history.pop();
  if (!h || dealing) return;
  epoch++;  // cancel any bot move still waiting
  state = clone(h.state);
  notes = notes.slice(0, h.notes);
  moves = moves.slice(0, h.moves);
  tookBack++;
  announce = null; selected = null; extra = []; callPick = []; nudge = null; pane.hint = null;
  resultClosed = false; resultAsked = false;
  hideBubble();
  update();
}

function takeBack(id) {
  announce = null;
  const i = notes.findIndex((x) => x.id === id);
  if (i < 0) return;
  const n = notes[i];
  // Undo steps from this move on are gone too
  const hi = history.findIndex((h) => h.state === n.snapshot);
  if (hi >= 0) { moves = moves.slice(0, history[hi].moves); history = history.slice(0, hi); }
  tookBack++;
  epoch++;
  state = clone(n.snapshot);
  notes = notes.slice(0, i);
  selected = null; extra = [];
  closePane();
  hideBubble();
  update();
}

/* ---------------- rendering ---------------- */

// Default: the latest move stacked and centered. If that would push your "You" label below the bottom of the
// window, use the compact one-row version instead (72px shorter). Checked after every render and on resize.
const PHONE = window.matchMedia("(max-width: 600px)");
// phones held sideways: everything on one screen (see the matching block at the end of style.css)
const LANDSCAPE = window.matchMedia("(orientation: landscape) and (max-height: 500px) and (min-width: 601px)");
LANDSCAPE.addEventListener("change", () => render());
let sheetMinH = 0;
// a new screen size, or a new hand, starts the steady height over
// (sheetFloor: the height the start screen measured the sheet would need, kept until that game is under way)
let sheetFloor = 0;
function resetSheetHeight() { sheetMinH = sheetFloor; $("sheet").style.minHeight = sheetFloor ? `${sheetFloor}px` : ""; }
window.addEventListener("resize", () => { sheetMinH = 0; $("sheet").style.minHeight = ""; if (PHONE.matches) placeSheet(); });
function placeSheet() {
  const sheet = $("sheet"), bar = $("bar"), me = $("me"), plate = $("mePlate"), felt = document.querySelector(".felt"), center = document.querySelector(".center");
  if (PHONE.matches) {
    if (bar.parentElement !== sheet) { sheet.prepend(bar); sheet.append(me); }
    if (plate.parentElement !== sheet) sheet.prepend(plate);  // "You" label sits at the top of the sheet
    // Steady height: the sheet never shrinks back between turns. If a turn needs more room (a longer
    // prompt, extra called sets) it grows once and stays at that height, so the floating buttons don't bob.
    // (the end-of-hand screen doesn't count: it can be taller for a moment without keeping the next hand's sheet tall)
    if (state.phase !== "over" && sheet.offsetHeight > sheetMinH) { sheetMinH = sheet.offsetHeight; sheet.style.minHeight = `${sheetMinH}px`; }
    // the sheet's full height (even while tucked away): the coach's sheet is at least this tall, so it covers it
    document.documentElement.style.setProperty("--sheet-full", `${sheet.offsetHeight}px`);
    // While the sheet is open the page doesn't scroll, so the table (every player's tiles) always stays in view;
    // to see what's behind the sheet, collapse it. Collapsed, the page scrolls if the table is still too tall.
    const open = !sheet.classList.contains("collapsed");
    document.documentElement.classList.toggle("lock-scroll", open);
    if (open && scrollY) scrollTo(0, 0);
    if (!open) {
      // collapsed: show down to just below your row of tiles (which now sits right under the compass)
      const peek = Math.round(me.offsetTop + me.offsetHeight + 16);
      sheet.style.setProperty("--sheet-peek", `${peek}px`);
      document.documentElement.style.setProperty("--sheet-h", `${peek}px`);
      if (!tableByHand) growTable(peek);
    } else {
      if (!tableByHand) shrinkTable();
      sheet.style.removeProperty("--sheet-peek");
      document.documentElement.style.setProperty("--sheet-h", `${sheet.offsetHeight}px`);
    }
  } else if (bar.parentElement === sheet) {
    shrinkTable();
    document.documentElement.classList.remove("lock-scroll");
    felt.append(bar);
    center.append(me);
    me.append(plate);
  }
}
PHONE.addEventListener("change", () => render());

/* Phones, sheet dragged down: the discards take the biggest tile size (up to 1.4× your hand's, 36px at most) at
   which every one of them still fits between the top of the pile and the floating buttons above the sheet.
   Worked out from the pile's width and count, not measured, so it's right before the tiles have grown. */
function growPool(peek) {
  const pool = $("discards"), handTile = $("hand").querySelector(".tile"), fab = document.querySelector(".fab");
  if (!pool || !handTile) return;
  const cs = getComputedStyle(pool), root = getComputedStyle(document.documentElement);
  const colGap = parseFloat(cs.columnGap) || 0, rowGap = parseFloat(cs.rowGap) || 0;
  const tileR = parseFloat(root.getPropertyValue("--tile-r")) || 1.5, depth = parseFloat(root.getPropertyValue("--depth")) || .35;
  const base = handTile.getBoundingClientRect().width, width = pool.clientWidth, n = pool.children.length;
  const top = pool.getBoundingClientRect().top + scrollY;
  const limit = innerHeight - peek - 17 - (fab ? fab.offsetHeight : 40) - 12;  // 12px clear of the buttons
  let best = base;
  for (let w = Math.min(base * 1.4, 36); w > base; w -= 1) {
    const cols = Math.max(1, Math.floor((width + colGap) / (w + colGap)));
    const rows = Math.ceil(n / cols);
    if (top + rows * (w * (tileR + depth) + 1) + (rows - 1) * rowGap <= limit) { best = w; break; }
  }
  pool.style.setProperty("--dw", `${Math.floor(best)}px`);
}

/* Phones, sheet dragged down: the whole table grows into the room it gave up. All three opponents' tiles grow to
   one size, the biggest (up to 1.6x) at which the side columns still end above the floating buttons and the player
   opposite's hidden tiles fit in one row across the whole table (their row reaches over the tops of the side columns,
   which start just below it), with their flowers and called sets on a row below; the discards fit in what's left (growPool). The sizes are
   worked out with the end layout in place, then set from where they were, so they grow in step with the sheet. */
let tableByHand = false;  // true while a drag (or its settle) sets the table's sizes itself, frame by frame
function growTable(peek, apply = true) {
  const table = $("table"), pool = $("discards"), center = document.querySelector(".center"), fab = document.querySelector(".fab");
  const leftSeat = document.querySelector(".seat-left");
  if (!table || !pool || !center || !leftSeat) return;
  const rootCs = getComputedStyle(document.documentElement);
  const base = parseFloat(rootCs.getPropertyValue("--opp")) || 18;
  const gap = parseFloat(rootCs.getPropertyValue("--tgap")) || 2;
  const limit = innerHeight - peek - 17 - (fab ? fab.offsetHeight : 40) - 12;  // 12px clear of the buttons
  const VARS = ["--side-w", "--top-w", "--pull", "--drop"];
  const was = VARS.map((v) => table.style.getPropertyValue(v)).concat(pool.style.getPropertyValue("--dw"));
  const wasRoomy = table.classList.contains("roomy"), wasMeasuring = table.classList.contains("measuring");
  table.classList.add("measuring", "roomy");  // no transitions while trying sizes
  const n = table.querySelectorAll(".seat-top .backs .tile").length || 13;
  const tableGap = parseFloat(getComputedStyle(table).columnGap) || 8;
  // One size for all three opponents: the biggest (up to 1.6x) at which the player opposite's hidden tiles fit in one row
  // across the whole table (over the tops of the side columns, which start just below it) and the side columns still end
  // above the buttons.
  const tryW = (w) => {
    table.style.setProperty("--side-w", `${w}px`);
    table.style.setProperty("--top-w", `${w}px`);
    const pull = leftSeat.getBoundingClientRect().width + tableGap;
    table.style.setProperty("--pull", `${pull}px`);
    const backs = table.querySelector(".seat-top .backs");
    const drop = backs ? backs.getBoundingClientRect().bottom - table.getBoundingClientRect().top + 10 : 0;
    table.style.setProperty("--drop", `${drop}px`);
    if (n * w + (n - 1) * gap > center.clientWidth + 2 * pull) return false;
    const tiles = [...table.querySelectorAll(".seat-left .tile, .seat-right .tile")];
    return !tiles.length || Math.max(...tiles.map((t) => t.getBoundingClientRect().bottom)) + scrollY <= limit;
  };
  let w = Math.floor(base * 1.6);
  while (w > base && !tryW(w)) w--;
  if (w <= base) tryW(base);
  growPool(peek);
  const end = VARS.map((v) => table.style.getPropertyValue(v)).concat(pool.style.getPropertyValue("--dw"));
  // back to where they were (nothing set = the normal layout), then on to the new sizes, animated with the sheet
  const put = (vals) => {
    VARS.forEach((v, i) => (vals[i] ? table.style.setProperty(v, vals[i]) : table.style.removeProperty(v)));
    vals[4] ? pool.style.setProperty("--dw", vals[4]) : pool.style.removeProperty("--dw");
  };
  put(was);
  if (!apply) {  // just finding out: leave everything as it was
    if (!wasRoomy) table.classList.remove("roomy");
    if (!wasMeasuring) table.classList.remove("measuring");
    return end.map((v) => parseFloat(v) || 0);
  }
  void table.offsetWidth;
  table.classList.remove("measuring");
  put(end);
}

/* While you drag the sheet, the table's sizes follow it: at 0 (open) everything is its normal size, at 1 (tucked
   away) the sizes growTable works out, and in between in proportion. Set directly each frame (no transitions). */
function tableRange(peek) {
  const rootCs = getComputedStyle(document.documentElement);
  const opp = parseFloat(rootCs.getPropertyValue("--opp")) || 18;
  const handTile = $("hand").querySelector(".tile");
  const dw = handTile ? handTile.getBoundingClientRect().width : opp;
  const end = growTable(peek, false) || [opp, opp, 0, 0, dw];
  if (!end[4]) end[4] = dw;
  return { from: [opp, opp, 0, 0, dw], to: end };
}
function tableAt(range, p) {
  const table = $("table"), pool = $("discards");
  if (!table || !pool || !range) return;
  p = Math.max(0, Math.min(1, p));
  table.classList.add("measuring");
  table.classList.toggle("roomy", p > 0.001);
  const v = range.from.map((a, i) => a + (range.to[i] - a) * p);
  ["--side-w", "--top-w", "--pull", "--drop"].forEach((name, i) => table.style.setProperty(name, `${v[i].toFixed(2)}px`));
  pool.style.setProperty("--dw", `${v[4].toFixed(2)}px`);
}
function shrinkTable() {
  const table = $("table");
  table?.classList.remove("roomy");
  ["--side-w", "--top-w", "--pull", "--drop"].forEach((v) => table?.style.removeProperty(v));
  $("discards")?.style.removeProperty("--dw");
}

/* Bottom sheet grabber: tap to collapse/expand, or drag it down/up. */
function setSheet(collapsed) {
  const sheet = $("sheet");
  sheet.classList.toggle("collapsed", collapsed);
  $("sheetGrab").setAttribute("aria-expanded", String(!collapsed));
  $("sheetGrab").setAttribute("aria-label", collapsed ? "Show your hand" : "Collapse your hand");
  placeSheet();
}
/* The sheet follows your finger. Drag it by its grabber, by the compass at its top, or anywhere once it's tucked
   away. Past either end it stretches a little and resists. Let go and it springs open or closed, chosen by where
   it is and how fast it was moving (a flick is enough), carrying that speed into the spring. A tap toggles it.
   The floating buttons (New game, Settings, the Coach) ride along with its top edge. */
{
  const sheet = $("sheet"), grab = $("sheetGrab");
  const riders = () => [...document.querySelectorAll(".fab, .coach, .bubble")];
  let lastPeek = 0;   // the tucked-away height, measured last time it was tucked away
  let g = null;       // the drag in progress
  let settle = null;  // the spring after a release
  const collapsed = () => sheet.classList.contains("collapsed");
  // how far the sheet travels down to tuck away (estimated from the open layout until it has been measured)
  const travel = () => {
    const peek = collapsed() ? parseFloat(sheet.style.getPropertyValue("--sheet-peek")) || lastPeek
      : lastPeek || 36 + $("mePlate").offsetHeight + 24 + $("hand").offsetHeight + 16;
    return Math.max(0, sheet.offsetHeight - peek);
  };
  const rubber = (x, max) => (x < 0 ? x * 0.3 : x > max ? max + (x - max) * 0.3 : x);
  // draw the sheet at `pos` (0 = open, travel = tucked away); the riders sit `pos - rest` from where CSS puts them
  const draw = (pos, rest) => {
    sheet.style.transition = "none";
    sheet.style.transform = `translateY(${pos}px)`;
    riders().forEach((r) => { r.style.transition = "none"; if (r.classList.contains("fab")) r.style.translate = `0 ${pos - rest}px`; else r.style.setProperty("--ride", `${pos - rest}px`); });   // (moved up and down only: CSS keeps the coach's nudge to the left)
  };
  const release = () => {
    sheet.style.transform = ""; sheet.style.transition = "";
    riders().forEach((r) => { r.style.removeProperty("--ride"); r.style.translate = ""; r.style.transition = ""; });
  };
  // the table's sizes, open to tucked away, for this drag (worked out once, when it starts)
  let range = null, rangeMax = 1;
  const startSizing = () => {
    if (range) return;
    rangeMax = travel() || 1;
    range = tableRange(sheet.offsetHeight - rangeMax);
    tableByHand = true;
  };
  const sizeTo = (pos) => tableAt(range, pos / rangeMax);
  function settleTo(toCollapsed, from, velocity) {
    startSizing();
    if (toCollapsed !== collapsed()) setSheet(toCollapsed);
    if (toCollapsed) lastPeek = parseFloat(sheet.style.getPropertyValue("--sheet-peek")) || lastPeek;
    const target = toCollapsed ? travel() : 0;
    draw(from, target); sizeTo(from);
    settle = spring({ from, to: target, velocity, stiffness: 420, damping: 36,
      onUpdate: (v) => { draw(v, target); sizeTo(v); },
      onDone: () => {
        settle = null; release();
        // hand the sizes back: placeSheet sets the exact end sizes (the same as where the drag left them)
        range = null; tableByHand = false;
        $("table").classList.remove("measuring");
        placeSheet();
      } });
  }
  const begin = (e) => {
    if (!PHONE.matches || e.button > 0 || sheet.classList.contains("away")) return;
    const from = settle ? settle.value : collapsed() ? travel() : 0;
    settle?.stop(); settle = null;
    g = { id: e.pointerId, y0: e.clientY, from, rest: from, max: travel(), moved: false, pos: from, samples: [[e.timeStamp, e.clientY]] };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e) => {
    if (!g || e.pointerId !== g.id) return;
    const dy = e.clientY - g.y0;
    if (!g.moved && Math.abs(dy) < 6) return;
    g.moved = true;
    g.pos = rubber(g.from + dy, g.max);
    g.samples.push([e.timeStamp, e.clientY]);
    if (g.samples.length > 6) g.samples.shift();
    draw(g.pos, g.rest);
    startSizing(); sizeTo(g.pos);
  };
  const end = (e) => {
    if (!g || e.pointerId !== g.id) return;
    const d = g; g = null;
    if (!d.moved) return settleTo(!collapsed(), d.from, 0);  // a tap
    // the finger's speed over its last tenth of a second, in px per second (held still before letting go = 0)
    d.samples.push([e.timeStamp, e.clientY]);
    const recent = d.samples.filter(([t]) => e.timeStamp - t <= 100);
    const [t0, y0] = recent[0], [t1, y1] = recent[recent.length - 1];
    const v = t1 > t0 ? ((y1 - y0) / (t1 - t0)) * 1000 : 0;
    const projected = d.pos + v * 0.2;  // where a flick would carry it
    settleTo(projected > d.max / 2, d.pos, v);
  };
  [grab, sheet].forEach((el) => {
    el.addEventListener("pointerdown", (e) => {
      if (el === sheet && e.target.closest("#sheetGrab")) return;  // the grabber handles its own
      // the sheet itself only drags while tucked away, or by the compass at its top
      if (el === sheet && !collapsed() && !e.target.closest("#mePlate")) return;
      begin(e);
    });
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
  });
  // keyboard (Enter or Space on the grabber) still toggles it
  grab.addEventListener("click", (e) => { if (e.detail === 0) settleTo(!collapsed(), collapsed() ? travel() : 0, 0); });
}

// a tile's 3D edge as a share of its width, read from --depth in style.css
const DEPTH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--depth")) || 0.35;
function fitLayout() {
  const bar = $("bar"), hand = $("hand"), center = document.querySelector(".center");
  if (!bar || !hand) return;
  try { fitLayoutInner(bar, hand, center); } finally { keepSayClear(bar); matchCoachToHand(hand); markPlateOverTiles(); }
}
/* Computer and iPad: the Coach tile is the same size as your hand's tiles (css/style.css, --coach-hand), following
   them as they shrink to fit. (Phones set their own size.) */
function matchCoachToHand(hand) {
  const w = hand.querySelector(".tile")?.offsetWidth;
  if (w) document.documentElement.style.setProperty("--coach-hand", `${w}px`);
}
/* The one-row prompt has the tile in play pinned to its middle: the words on the left wrap before they reach it
   (a 24px gap), instead of running underneath it. */
function keepSayClear(bar) {
  bar.style.removeProperty("--say-max");
  const say = bar.querySelector(".say"), play = bar.querySelector(".inplay");
  if (!bar.classList.contains("compact") || !say || !play || getComputedStyle(play).position !== "absolute") return;   // (only where it's pinned to the middle)
  const p = play.getBoundingClientRect(), s = say.getBoundingClientRect();
  if (!p.width || !s.width) return;
  bar.style.setProperty("--say-max", `${Math.max(120, Math.floor(p.left - s.left - 24))}px`);
}
/* Desktop: the floating "You" label gets its pill only when it sits over your tiles (or called sets). */
function markPlateOverTiles() {
  const plate = $("mePlate");
  if (!plate) return;
  if (PHONE.matches || LANDSCAPE.matches) { plate.classList.remove("on-tiles"); return; }
  plate.classList.remove("on-tiles");
  const p = plate.getBoundingClientRect();
  const over = [...document.querySelectorAll("#hand .tile, #meExposed .tile")].some((t) => {
    const r = t.getBoundingClientRect();
    const bottom = r.bottom + r.width * DEPTH + 1;  // include the tile's 3D edge
    return r.left < p.right && r.right > p.left && r.top < p.bottom && bottom > p.top;
  });
  plate.classList.toggle("on-tiles", over);
}
function fitLayoutInner(bar, hand, center) {
  bar.classList.remove("compact");  // measure with the centred, stacked layout
  center?.style.removeProperty("--lg-max");
  if (PHONE.matches) return;  // phones: always stacked, in the sheet
  // sideways: your hand is pinned to the bottom and the box has a set height; stacked and centred if it fits, else one row
  if (LANDSCAPE.matches) { if (bar.scrollHeight > bar.clientHeight + 1) bar.classList.add("compact"); return; }
  // The floating buttons along the bottom (New game, Settings, You, Coach) may cover at most 20% of your tiles
  // (their height including the 3D edge), measured with the page scrolled to the top.
  const buttonsTop = Math.min(...[".fab", "#mePlate", "#coach"].map((sel) => document.querySelector(sel)?.getBoundingClientRect().top ?? innerHeight), innerHeight);
  const fits = () => {
    const rects = [...hand.querySelectorAll(".tile")].map((t) => t.getBoundingClientRect());
    if (!rects.length) return true;
    const h = rects[0].height + rects[0].width * DEPTH + 1;
    const bottom = Math.max(...rects.map((r) => r.bottom + r.width * DEPTH + 1)) + window.scrollY;
    return Math.round(bottom - buttonsTop) <= h * 0.2;
  };
  // 1. keep the centred, stacked box if that fits; 2. otherwise the shorter left/right box;
  // 3. if even that is too tall, shrink the tiles a little at a time until it fits
  if (fits()) return;
  bar.classList.add("compact");
  if (fits()) return;
  let w = hand.querySelector(".tile")?.getBoundingClientRect().width ?? 56;
  while (w > 36 && !fits()) { w -= 2; center.style.setProperty("--lg-max", `${w}px`); }
  // a very short window where even 36px tiles don't clear the buttons: keep full-size tiles (scroll to see them)
  if (!fits()) center.style.removeProperty("--lg-max");
}
window.addEventListener("resize", () => fitLayout());
// the "You" label is fixed, so scrolling can move your tiles under it (or out from under it)
window.addEventListener("scroll", () => markPlateOverTiles(), { passive: true });

function render() {
  if (practice && state.handNo !== practice.hand) endPractice();   // (it stays through the win, until a new game starts)
  $("practiceTag").hidden = !practice;
  document.body.classList.toggle("in-practice", !!practice);   // (she stays at the table when the practice hand is won)
  if (state.phase === "over" && state.result && state.result !== heldResult) {
    heldResult = state.result;
    // (practice: she stays, and closes it with her own line, not the one-tile-away one)
    if (practice && !AUTO) setTimeout(() => practice && practiceSay("You did it! That's a whole hand, start to finish. The next game is for real."), 1200);
    // the coach sums up the hand, once the win (and its confetti) or the result has had its moment
    const r = state.result;
    if (!AUTO) setTimeout(() => {
      if (state.result !== r || summarized === r) return;
      summarized = r;
      const handNotes = notes.filter((x) => x.handNo === state.handNo && x.kind !== "summary");
      addNote(Coach.summaryNote(state, moves, handNotes, tookBack), null);
      render();
    }, r.type !== "draw" && r.winner === 0 ? 2200 : RESULT_HOLD + 400);
    if (state.result.type === "draw" || state.result.winner !== 0) {
      resultHeld = true;
      setTimeout(() => { resultHeld = false; render(); }, RESULT_HOLD);
    }
  }
  // where the tile(s) in the white box sit right now: a discard that leaves the box flies from there
  const boxRects = new Map([...document.querySelectorAll("#bar [data-fly-id]")].map((e) => [+e.dataset.flyId, e.getBoundingClientRect()]));
  freshDiscards = [];
  const pileBefore = pileRects();
  renderStatus();
  renderSettings();
  for (const p of [1, 2, 3]) renderSeat(p);
  renderPools();
  renderMe();
  renderBar();
  renderCoach();
  renderPane();
  renderModal();
  placeSheet();
  fitLayout();
  if (in3d()) return in3d().drawn(freshDiscards);
  // an opponent's discard that has just come into the white box (for you to call or let go) is thrown there from
  // their hand; it leaves the box for the pile later, from wherever it then is
  const ldBox = state.lastDiscard;
  if (ldBox && ldBox.from !== 0 && !boxRects.has(ldBox.id) && document.querySelector(`#bar [data-fly-id="${ldBox.id}"]`)) {
    flyToBox(ldBox.id, seatTileRect(ldBox.from), true);
  }
  flyDiscards(boxRects);
  slidePile(pileBefore);
}

/* Where each pile entry sits on screen, keyed by what it is: the wall, a kind (Autosort on: one entry per kind) or
   a tile (Autosort off). Taken before the pile is redrawn, so slidePile can move each entry on from there. */
function pileKey(el) {
  if (el.classList.contains("wall")) return "wall";
  const first = +String(el.dataset.tileId || el.querySelector("[data-tile-id]")?.dataset.tileId || "").split(" ")[0];
  return Number.isNaN(first) ? null : prefs.autoSort ? `k${kindOf(first)}` : `t${first}`;
}
function pileRects() {
  const m = new Map();
  for (const el of $("discards")?.children || []) { const k = pileKey(el); if (k) m.set(k, el.getBoundingClientRect()); }
  return m;
}
/* When a discard slots in between tiles already in the pile, the ones after it slide over (and down to the next row
   if they wrap) to make room, in time with the throw, instead of jumping. */
function slidePile(before) {
  if (!before.size || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const easing = getComputedStyle(document.documentElement).getPropertyValue("--ease").trim() || "ease-out";
  for (const el of $("discards").children) {
    const was = before.get(pileKey(el));
    if (!was) continue;  // new to the pile: it's the one being thrown
    const now = el.getBoundingClientRect(), dx = was.left - now.left, dy = was.top - now.top;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
    if (Math.abs(dy) < 2) {
      el.animate([{ transform: `translate(${dx}px, 0)` }, { transform: "none" }], { duration: 420, easing });
      continue;
    }
    // wrapping to the next row goes the short way: it slides on out past the end of its row, fading, and in from
    // the start of the next, rather than cutting diagonally back across the pile
    const step = now.width + 4;
    el.animate([
      { transform: `translate(${dx}px, ${dy}px)`, opacity: 1 },
      { transform: `translate(${dx + step * 0.6}px, ${dy}px)`, opacity: 0, offset: 0.45 },
      { transform: `translate(${-step * 0.6}px, 0)`, opacity: 0, offset: 0.55 },
      { transform: "none", opacity: 1 },
    ], { duration: 460, easing: "ease-in-out" });
  }
}

/* A new discard flies into the discard pile: from the white box if it was showing there (your discard, or one
   you just passed on), otherwise from the player who threw it. The tile in the pile stays hidden until it lands. */
let freshDiscards = [];  // [{ id, from }] added to the pile in this render
// Each discard lies a little crooked in the pile (in the order they were thrown; the sorted pile stays tidy). The
// tilt comes from the tile's id, so it's the same every time the pile is drawn.
const tiltOf = (id) => (((id * 7919) % 97) / 96 - 0.5) * 2.6;   // -1.3° to 1.3°
const rand = (a, b) => a + Math.random() * (b - a);

/* A discard is thrown onto the pile: it leaves the white box (your discard, or one you could have called) or a tile
   in that player's row, rises in an arc that's higher the further it goes and turns a little in the air, its shadow
   spreading and fading as it climbs. It touches down just short of its place (the clack, and a tap in the app, come
   then), skids the rest of the way and settles, slightly crooked. Speed, height and spin vary a little every time. */
function flyDiscards(boxRects) {
  if (!freshDiscards.length || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  for (const { id, from } of freshDiscards) {
    const target = document.querySelector(`#discards [data-tile-id~="${id}"] .tile, #discards .tile[data-tile-id="${id}"]`);
    if (!target) continue;
    const to = target.getBoundingClientRect();
    let src = boxRects.get(id);
    if (!src || !src.width) {
      // from one of that player's tiles (any one: a hand letting go), or the middle of your hand
      const r = from === 0 ? $("hand").getBoundingClientRect() : seatTileRect(from);
      if (!r || !r.width) continue;
      src = { left: r.left + r.width / 2 - to.width / 2, top: r.top + r.height / 2 - to.height / 2, width: to.width, height: to.height };
    }
    const tidy = prefs.autoSort;
    const endRot = tidy ? 0 : tiltOf(id);
    // centre to centre, so the tile can turn about its middle
    const sx = src.left + src.width / 2, sy = src.top + src.height / 2, tx = to.left + to.width / 2, ty = to.top + to.height / 2;
    const dist = Math.hypot(tx - sx, ty - sy);
    if (dist < 2) continue;
    const ux = (tx - sx) / dist, uy = (ty - sy) / dist;
    const skid = Math.min(10, 3 + dist * 0.02) * rand(0.8, 1.2);      // how far it slides after touching down
    const lx = tx - ux * skid, ly = ty - uy * skid;                   // where it touches down
    const lift = Math.min(70, 12 + dist * 0.16) * rand(0.85, 1.15);  // the arc's height
    const spin = rand(6, 14) * (Math.random() < 0.5 ? -1 : 1);        // the turn in the air, mostly unwound on landing
    const fly = Math.min(620, 300 + dist * 0.45) * rand(0.92, 1.08);  // ms in the air
    const slide = 150 + skid * 8;                                    // ms skidding and settling
    const sc = src.width / to.width;

    const ghost = target.cloneNode(true);
    ghost.classList.remove("fresh", "last");
    ghost.removeAttribute("data-tile-id");
    Object.assign(ghost.style, { position: "fixed", left: `${to.left}px`, top: `${to.top}px`, margin: "0", zIndex: 41, pointerEvents: "none", rotate: "" });
    ghost.style.setProperty("--w", `${to.width}px`);  // keep the pile's tile size outside the pile
    // its shadow on the table: a soft round patch under the tile (a gradient, not a blur filter)
    const shadow = document.createElement("span");
    shadow.className = "fly-shadow";
    Object.assign(shadow.style, { left: `${tx - to.width * 0.6}px`, top: `${to.bottom - to.width * 0.2}px`, width: `${to.width * 1.2}px`, height: `${to.width * 0.5}px` });
    document.body.append(shadow, ghost);
    // Autosort on, and one of this kind is already in the pile: that tile stays where it is (the new one lands on
    // it) and its count goes up when the new one touches down. Otherwise the pile's new tile waits for the flight.
    const stack = target.closest(".dstack"), already = stack ? stack.dataset.tileId.split(" ").length - 1 : 0;
    const badge = already ? stack.querySelector(".dcount") : null;
    if (!already) target.style.visibility = "hidden";
    else if (badge) {
      badge.classList.remove("bump");
      // (.dx: the phone layout leaves out the ×)
      if (already > 1) badge.innerHTML = `<span class="dx">×</span>${already}`; else badge.style.visibility = "hidden";
    }

    // Phones: a place in the pile that's under the bottom sheet. The tile flies over the sheet only while it's leaving
    // it (from the white box); once clear of the sheet's top edge it goes behind the sheet, so it lands under the
    // sheet's edge rather than on top of it and then vanishing.
    const sheetTop = PHONE.matches ? $("sheet").getBoundingClientRect().top : Infinity;
    const hidden = to.bottom + to.width * DEPTH > sheetTop;
    let behindAt = hidden && sy + src.height / 2 < sheetTop ? 0 : null;   // (an opponent's discard starts clear of it)
    // the flight, sampled into keyframes: forward motion eases off a little; the arc is a parabola
    const N = 22, frames = [], shade = [], total = fly + slide;
    for (let i = 0; i <= N; i++) {
      const u = i / N, f = 1 - Math.pow(1 - u, 1.6), h = 4 * u * (1 - u);
      const x = sx + (lx - sx) * f, y = sy + (ly - sy) * f;
      const s = sc + (1 - sc) * f;
      if (hidden && behindAt === null && y - lift * h + (to.height / 2 + to.width * DEPTH) * s * (1 + 0.08 * h) < sheetTop) behindAt = u * fly;
      frames.push({ offset: (u * fly) / total, transform: `translate(${(x - tx).toFixed(2)}px, ${(y - ty - lift * h).toFixed(2)}px) rotate(${(endRot * f + spin * Math.sin(Math.PI * u) * (1 - 0.25 * u)).toFixed(2)}deg) scale(${(s * (1 + 0.08 * h)).toFixed(3)})` });
      shade.push({ offset: (u * fly) / total, transform: `translate(${(x - tx).toFixed(2)}px, ${(y - ty + lift * h * 0.12).toFixed(2)}px) scale(${(s * (1 + 0.5 * h)).toFixed(3)})`, opacity: (0.9 - 0.65 * h).toFixed(3) });
    }
    // the skid: decelerating to rest, with a last small wobble of the turn
    const S = 8;
    for (let i = 1; i <= S; i++) {
      const u = i / S, f = 1 - Math.pow(1 - u, 2.4);
      const x = lx + (tx - lx) * f, y = ly + (ty - ly) * f;
      const wob = spin * 0.08 * Math.sin(Math.PI * u) * (1 - u);
      frames.push({ offset: (fly + u * slide) / total, transform: `translate(${(x - tx).toFixed(2)}px, ${(y - ty).toFixed(2)}px) rotate(${(endRot + wob).toFixed(2)}deg) scale(1)` });
      shade.push({ offset: (fly + u * slide) / total, transform: `translate(${(x - tx).toFixed(2)}px, ${(y - ty).toFixed(2)}px) scale(1)`, opacity: (0.9 * (1 - u)).toFixed(3) });  // the tile's own shadow takes over
    }
    if (hidden) setTimeout(() => { ghost.style.zIndex = 19; shadow.style.zIndex = 19; }, behindAt ?? fly / 2);   // (the sheet is 20)
    ghost.style.transformOrigin = "50% 50%";
    const opts = { duration: total, easing: "linear", fill: "both" };
    ghost.animate(frames, opts).finished.then(() => {
      ghost.remove(); shadow.remove();
      target.style.visibility = "";
    });
    shadow.animate(shade, opts);
    // touchdown: a clack as loud as the throw was long, and (your own throws, in the app) a light tap
    setTimeout(() => {
      if (from === 0) haptic();
      if (badge && badge.isConnected) {  // the count goes up as it lands
        badge.innerHTML = `<span class="dx">×</span>${already + 1}`;
        badge.style.visibility = "";
        void badge.offsetWidth;  // restart the pop
        badge.classList.add("bump");
      }
    }, fly);
  }
}

// Settings menu: each row is a switch bound to a saved preference
function renderSettings() {
  $("sortBtn").setAttribute("aria-checked", String(prefs.autoSort));
  $("scoresBtn").setAttribute("aria-checked", String(prefs.showScores));
  $("flowersBtn").setAttribute("aria-checked", String(!prefs.noFlowers));  // on = playing with flowers
  $("dealerBtn").setAttribute("aria-checked", String(!!prefs.rollDealer));
  $("specialBtn").setAttribute("aria-checked", String(prefs.specialHands));
  $("soundBtn").setAttribute("aria-checked", String(prefs.sound));
  setSoundEnabled(prefs.sound);
  document.querySelectorAll("[data-diff]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.diff === prefs.difficulty)));
  document.querySelectorAll("[data-lang]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.lang === prefs.lang)));
  document.querySelectorAll("[data-coach]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.coach === prefs.coach)));
}
function toggleSettings(open = $("settings").hidden) {
  $("settings").hidden = !open;
  document.body.classList.toggle("settings-open", open);
  if (open) { clearTimeout(bubbleTimer); hideBubble(); }   // (a coach bubble would sit over the menu)
  // the menu opens upward from the button: it never runs off the top of the screen (it scrolls instead)
  // (phones show it as a bottom sheet instead, sized in the CSS)
  if (open) $("settings").style.maxHeight = matchMedia("(max-width: 600px)").matches || LANDSCAPE.matches ? "" : `${Math.max(200, $("settingsBtn").getBoundingClientRect().top - 8 - 12)}px`;
  $("settingsBtn").setAttribute("aria-expanded", String(open));
}

function renderStatus() {
  if (!$("status")) return; // the current layout has no status row
  const me = G.seatWind(state, 0);
  $("status").innerHTML = [
    `<span class="scope">${WIND_EN[state.prevailing]} round</span>`,
    `<span class="scope">Hand ${state.handNo}</span>`,
    `<span class="scope">${G.liveTiles(state)} tiles left</span>`,
    `<span class="scope">You're ${WIND_EN[me]}${me === 0 ? " (dealer)" : ""}</span>`,
    `<span class="scope">Min ${state.minFan} fan to win</span>`,
  ].join("");
}

// Whose turn it is: the player drawing / discarding, and that same player while their discard waits on
// the others (Continue or a call). Your label only lights up on your own turn. Nobody once the hand is over.
function turnHolder() {
  if (state.phase === "act" || state.phase === "draw") return state.current;
  if (state.phase === "claim") return state.lastDiscard?.from ?? null;
  return null;
}

// (the dice start screen, until the roll: on computers the players are shown by name only, no wind circles; on
// phones the compass circles say You, 1, 2, 3. After the roll the winds and names come in, the dealer's red)
const diceDealer = (p) => diceSeats === "after" && p === state.dealer;
let windsIn = false;   // (true for the one render where they come in: each number turns into its wind, East first)
// (they start once the result's words have risen in: 450ms, then 110ms apart)
const windIn = (sw) => (windsIn ? ` wind-in" style="--d:${450 + sw * 110}ms` : "");

function plateHtml(p) {
  const pl = state.players[p];
  const sw = G.seatWind(state, p);
  const on = diceSeats ? diceDealer(p) : turnHolder() === p;
  // a bot that's drawing or deciding shows thinking dots instead of its wind; the wind comes back once it moves
  const thinking = !dealing && p !== 0 && state.current === p && (state.phase === "draw" || state.phase === "act");   // (not before the game starts)
  const name = p === 0 ? "You" : pl.name;
  const pts = prefs.showScores ? `<span class="pts">${pl.score}</span>` : "";
  const title = `${name}: ${WIND_EN[sw]} seat${sw === 0 ? ", dealer" : ""}`;
  return `<div class="who ${p === 0 ? "mine" : ""} ${diceSeats === "before" ? "names-only" : ""} ${diceDealer(p) ? "dice-dealer" : ""}" title="${title}">
    <div class="plate circle ${on ? "on" : ""} ${thinking ? "thinking" : ""}${windIn(sw)}">${thinking
      ? `<span class="dots" role="img" aria-label="${zh(WINDS[sw])}, thinking"><i></i><i></i><i></i></span>`
      : `<span class="wind">${zh(WINDS[sw])}</span>`}</div>
    <span class="pname">${name}${pts}</span>
  </div>`;
}

/* Phones (Figma 2350:25132): all four players together at the top of the bottom sheet, as a compass of wind
   circles placed where each player sits: you at the bottom, the player opposite on top, the others either side. */
function compassHtml() {
  const pos = ["b", "r", "t", "l"];
  const circles = [0, 1, 2, 3].map((p) => {
    const pl = state.players[p], sw = G.seatWind(state, p);
    // (on the dice start screen the circles say You, 1, 2, 3, and after the roll the dealer's is red)
    const on = diceSeats ? diceDealer(p) : turnHolder() === p;
    const thinking = !dealing && p !== 0 && state.current === p && (state.phase === "draw" || state.phase === "act");   // (not before the game starts)
    const name = p === 0 ? "You" : pl.name;
    const title = `${name}: ${WIND_EN[sw]} seat${sw === 0 ? ", dealer" : ""}${prefs.showScores ? `, ${pl.score} points` : ""}`;
    return `<span class="plate circle c-${pos[p]} ${on ? "on" : ""} ${thinking ? "thinking" : ""}${windIn(sw)}" title="${title}" role="img" aria-label="${title}">${thinking
      ? `<span class="dots"><i></i><i></i><i></i></span>` : diceSeats === "before" ? `<span class="wind seat-num">${p === 0 ? "You" : p}</span>`
      : windsIn ? `<span class="glyph-swap"><span class="wind seat-num old">${p === 0 ? "You" : p}</span><span class="wind new">${zh(WINDS[sw])}</span></span>`
      : `<span class="wind">${zh(WINDS[sw])}</span>`}</span>`;
  }).join("");
  // the label names whoever's turn it is (you when nobody's: between hands)
  const who = diceSeats === "after" ? state.dealer : turnHolder() ?? 0;
  const pts = prefs.showScores ? `<span class="pts">${state.players[who].score}</span>` : "";
  // (the dice start screen: no name under the circles until the roll, as they already say who's who)
  return `<div class="compass"><div class="compass-ring">${circles}</div><span class="pname${windsIn ? " name-in" : ""}${diceSeats === "before" ? " held" : ""}">${who === 0 ? "You" : state.players[who].name}${pts}</span></div>`;
}

function meldsHtml(pl, size) {
  const melds = pl.melds.map((m) => {
    const tiles = m.tiles.map((id, i) => {
      const k = kindOf(id);
      // a concealed kong keeps its ends face down during play; when the hand is over all four are shown
      const hidden = m.concealed && (i === 0 || i === 3) && state.phase !== "over";
      return tileHtml(k, { size, cls: hidden ? "face-down" : "" });
    });
    return `<span class="meld" title="${m.concealed ? "Concealed kong" : m.type === "pung" ? "peng" : m.type}">${tiles.join("")}</span>`;
  });
  const fl = pl.flowers.length ? `<span class="flowers">${pl.flowers.map((id) => tileHtml(kindOf(id), { size })).join("")}</span>` : "";
  return melds.join("") + fl;
}

function renderSeat(p) {
  const pl = state.players[p];
  const el = document.querySelector(`.seat[data-p="${p}"]`);
  // when this player has won, their tiles turn face up (in their winning groups), the winning tile outlined
  const r = state.phase === "over" && state.result;
  const won = r && r.type !== "draw" && r.winner === p;
  const backs = won
    ? wonGroups(pl, r).flat().map(({ k, id }) => tileHtml(k, { size: "xs", cls: id === r.tile ? "won-tile" : "" })).join("")
    : Array.from({ length: pl.hand.length }, () => backHtml("xs")).join("");
  // one line per player, like a real table: called sets and flowers face-up first, then the face-down hand
  el.innerHTML = `${plateHtml(p)}<div class="line">${meldsHtml(pl, "xs")}<span class="backs" title="${pl.hand.length} tiles in hand">${backs}</span></div>`;
}

// discards already on screen, so only a newly thrown tile plays the drop-in animation
const shownDiscards = new Set();
let shownHand = 0;

// One shared discard area, tiles upright at your hand's size, in the order they were thrown.
// The tile still in play (waiting on Continue or a call) sits in the action bar instead, and joins
// the area once everyone has passed.
function renderPools() {
  if (shownHand !== state.handNo) {
    // new hand, page load or take-back: whatever is already on the table just appears
    shownDiscards.clear();
    shownHand = state.handNo;
    state.players.forEach((pl) => pl.discards.forEach((d) => shownDiscards.add(d.id)));
  }
  const ld = state.lastDiscard;
  // the discard stays in the white box only while you decide whether to call it; otherwise it goes straight to the pile
  const inPlay = state.phase === "claim" && ld && !ld.robbing && G.claimPendingFor(state, 0) ? ld.id : null;
  const all = [];
  state.players.forEach((pl, p) => pl.discards.forEach((d, i) => {
    if (!d.taken && d.id !== inPlay) all.push({ ...d, from: p, order: d.n ?? i * 4 + p });
  }));
  for (const d of all) if (!shownDiscards.has(d.id)) freshDiscards.push({ id: d.id, from: d.from });
  all.sort((a, b) => a.order - b.order);
  const lastShown = all.length ? all[all.length - 1].id : null;
  $("discards").classList.toggle("grouped", prefs.autoSort);
  // The wall always comes first: a face-down tile with the number of tiles left to draw.
  const left = G.liveTiles(state);
  const wall = `<span class="dstack wall" role="img" title="${left} tiles left in the wall" aria-label="${left} tiles left in the wall">${backHtml("lg")}<span class="dcount">${left}</span></span>`;
  if (!prefs.autoSort) {
    // Autosort off: every tile in the order it was thrown
    $("discards").innerHTML = wall + all.map((d) => {
      const fresh = !shownDiscards.has(d.id);
      shownDiscards.add(d.id);
      return tileHtml(kindOf(d.id), { size: "lg", cls: `${d.id === lastShown ? "last" : ""}` }).replace('<span class="tile', `<span data-tile-id="${d.id}" style="rotate: ${tiltOf(d.id).toFixed(2)}deg" class="tile`);
    }).join("");
    return;
  }
  // Autosort on: one tile per kind, in suit order, with a count when more than one is out,
  // so you can see at a glance how many of each tile are gone (there are 4 of each).
  const groups = new Map();
  for (const d of all) {
    const k = kindOf(d.id);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(d.id);
  }
  $("discards").innerHTML = wall + [...groups.keys()].sort((a, b) => a - b).map((k) => {
    const ids = groups.get(k);
    const unseen = ids.filter((id) => !shownDiscards.has(id));
    ids.forEach((id) => shownDiscards.add(id));
    const isNewKind = unseen.length === ids.length;   // first of its kind: the tile drops in
    const bumped = unseen.length && !isNewKind;        // another of a kind already out: the count pops (as the tile lands)
    const n = ids.length;
    const tile = tileHtml(k, { size: "lg", title: false, cls: `${ids.includes(lastShown) ? "last" : ""}` });
    const label = `${tileName(k)}: ${n} discarded`;
    return `<span class="dstack" data-tile-id="${ids.join(" ")}" title="${label}" role="img" aria-label="${label}">${tile}${n > 1 ? `<span class="dcount ${bumped ? "bump" : ""}"><span class="dx">×</span>${n}</span>` : ""}</span>`;
  }).join("");
}



// Autosort on: suit and number order, so a drawn tile slots straight into place (the rise animation
// marks it). Off: your own order, with any new tile (drawn or claimed) added at the right end.
function handOrder(hand) {
  const sorted = hand.slice().sort((a, b) => kindOf(a) - kindOf(b) || a - b);
  if (prefs.autoSort) return sorted;
  const kept = myOrder.filter((id) => hand.includes(id));
  const ids = [...kept, ...sorted.filter((id) => !kept.includes(id))];
  if (ids.length !== myOrder.length || ids.some((id, i) => id !== myOrder[i])) { myOrder = ids; saveOrder(); }
  return ids;
}

/* Your concealed tiles split into the winning hand's groups (sets, then the pair), each tile with its id so the
   winning one can be marked. Special hands (seven pairs, thirteen orphans) group as pairs / one row. */
function wonGroups(pl, r) {
  const left = pl.hand.slice();
  const take = (k) => {
    // the winning tile goes in the first group that needs its kind, so it's always shown
    let i = left.findIndex((id) => id === r.tile && kindOf(id) === k);
    if (i < 0) i = left.findIndex((id) => kindOf(id) === k);
    return { k, id: left.splice(i, 1)[0] };
  };
  const arr = r.arrangement;
  let groups;
  if (arr && !arr.special) {
    groups = arr.sets.map((st) => (st.type === "pung" ? [st.k, st.k, st.k] : [st.k, st.k + 1, st.k + 2]));
    groups.push([arr.pair, arr.pair]);
  } else if (arr && arr.special === "sevenPairs") {
    const ks = [...new Set(pl.hand.map(kindOf))].sort((a, b) => a - b);
    groups = ks.map((k) => [k, k]);
  } else {
    groups = [pl.hand.map(kindOf).sort((a, b) => a - b)];
  }
  const out = groups.map((g) => g.map(take));
  if (left.length) out.push(left.map((id) => ({ k: kindOf(id), id })));  // anything unexpected still shows
  return out;
}

/* One sentence for a win: "Player 1 drew 5 Circles and got Mahjong." / "You took Player 3's 6 Bamboo and got Mahjong!" */
function winSay(p, selfDraw, from, k) {
  const who = p === 0 ? "You" : `<b>${state.players[p].name}</b>`;
  const whose = selfDraw ? "" : from === 0 ? "your" : `<b>${state.players[from].name}</b>'s`;
  return `${who} ${selfDraw ? "drew" : `took ${whose}`} <b>${tileName(k)}</b> and got Mahjong${p === 0 ? "!" : "."}`;
}

function renderMe() {
  const pl = state.players[0];
  $("mePlate").innerHTML = PHONE.matches || LANDSCAPE.matches ? compassHtml() : plateHtml(0);
  $("meExposed").innerHTML = meldsHtml(pl, "md");
  const live = myTurn();
  const hand = pl.hand.slice();
  const drawn = state.drawn !== null && state.current === 0 && hand.includes(state.drawn) ? state.drawn : null;
  const ids = handOrder(hand);
  if (selected !== null && !ids.includes(selected)) { selected = null; extra = []; }
  extra = extra.filter((id) => ids.includes(id));
  if (!G.claimPendingFor(state, 0)) callPick = [];
  callPick = callPick.filter((id) => ids.includes(id));
  const picking = G.claimPendingFor(state, 0) && !state.lastDiscard.robbing;
  const isNew = drawn !== null && drawn !== lastDrawn;
  lastDrawn = drawn;
  const el = $("hand");
  // your win: the hand laid out in its winning groups, the winning tile (drawn or taken) with a thin dark outline
  const r = state.phase === "over" && state.result;
  if (r && r.type !== "draw" && r.winner === 0) {
    el.classList.remove("live", "spread", "manual");
    el.classList.add("won");
    el.innerHTML = wonGroups(pl, r).map((g) => `<span class="won-group">${g.map(({ k, id }) =>
      tileHtml(k, { size: "lg", cls: id === r.tile ? "won-tile" : "" })).join("")}</span>`).join("");
    return;
  }
  el.classList.remove("won");
  el.classList.toggle("live", live || picking);
  el.innerHTML = ids.map((id) => tileHtml(kindOf(id), {
    size: "lg", id, button: true,
    cls: `${id === selected || extra.includes(id) ? "sel" : ""} ${callPick.includes(id) ? "picked" : ""} ${id === drawn && isNew ? "new" : ""} ${handDown ? "back" : ""}`,
  })).join("");
  el.classList.toggle("manual", !prefs.autoSort);
  // a full hand (13 or 14 tiles) lines up with the white box's left and right edges
  el.classList.toggle("spread", ids.length >= 13);
  el.style.setProperty("--n", ids.length);  // lets CSS cap the stretched gaps
  // not `disabled`: with Autosort off you can rearrange tiles while others play
  el.querySelectorAll(".tile").forEach((b) => { b.setAttribute("aria-disabled", String(!live && !picking)); b.setAttribute("aria-pressed", String(b.dataset.id == selected || extra.includes(+b.dataset.id))); });
}

const seenInPlay = new Set();
const arrive = (key) => { key = `${state.handNo}:${key}`; return seenInPlay.has(key) ? "" : (seenInPlay.add(key), "arrive"); };

function renderBar() {
  const bar = $("bar");
  bar.classList.toggle("dice-bar", !!diceBar);
  if (!diceBar) bar.classList.remove("dice-first");
  if (diceBar) bar.classList.toggle("solo", !diceBar.say);   // (the dice spot counts as the tile in play)
  // the dice start screen: its words, and Roll the dice, in the white box (the dice land where the tile in play goes)
  if (diceBar) {
    // (the first step, Roll the dice: a red button)
    // (on phones the words and button sit in the middle of the box until the dice are thrown)
    const { say, btn, out, held, enter } = diceBar;
    const first = diceSeats === "before" && !!btn;
    bar.classList.toggle("dice-first", first);
    bar.classList.remove("dice-leaving");
    bar.innerHTML = `<div class="act-left"><div class="say${out ? " out" : ""}${enter ? " rise-in" : ""}"><span>${say}</span></div><div class="inplay"><span class="dice-spot"></span></div></div>
      <div class="act-right">${btn ? `<button type="button" class="btn${first ? " red" : ""}${enter ? " rise-in" : ""}" data-dice-roll>${btn}</button>`
        : held ? `<button type="button" class="btn red held" tabindex="-1" aria-hidden="true">${held}</button>` : ""}</div>`;
    return;
  }
  let say = "", play = "";
  const btns = [];
  if (announce) {
    const a = announce;
    const who = state.players[a.q].name;
    const fromWho = a.from === 0 ? "your discard" : `${state.players[a.from].name}'s discard`;
    const what = a.type === "pung" ? "peng" : a.type;
    say = `<b>${who}</b> called a <b>${what}</b> of <b>${tileName(a.k)}</b> from ${fromWho}.`;
    play = a.tiles.map((k) => tileHtml(k, { size: "lg" })).join("");
    btns.push(`<button type="button" class="btn" data-ann-ok>Continue</button>`);
  } else if (myTurn()) {
    // name the tile you just drew (it's still in your hand), so you don't have to hunt for it
    const justDrew = state.drawn !== null && state.drawn !== undefined && state.players[0].hand.includes(state.drawn);
    say = selected !== null ? `Discard your <b>${tileName(kindOf(selected))}</b>,<span class="say-more"> or choose a different tile.</span>`
      : state.afterClaim ? "Now discard a tile."
      : justDrew ? `You just drew <b>${tileName(kindOf(state.drawn))}</b>. Tap a tile to pick your discard.`
      : "Your turn. Tap a tile to pick your discard.";
    if (selected !== null) {
      // the tiles you picked show in the tile-in-play spot. Only Discard throws one; tapping a tile puts it back
      play = [selected, ...extra].map((id) => { const k = kindOf(id); return `<button type="button" class="inplay-pick" data-act="putback" data-id="${id}" aria-label="Put ${tileName(k)} back in your hand">${tileHtml(k, { size: "lg", title: false, cls: arrive(`s${id}`) }).replace('<span class="tile', `<span data-fly-id="${id}" class="tile`)}</button>`; }).join("");
      if (!extra.length) btns.push(`<button type="button" class="btn" data-act="discard">Discard</button>`);
    }
    const o = G.actOptions(state, 0);
    // Kong appears once the set is in the box: all four lifted from your hand, or (for a peng you've set down)
    // the fourth tile, which goes beside Discard
    const kg = kongReady(o);
    const kongBtn = `<button type="button" class="btn" data-act="kong"><span class="call-zh">${callChar("kong")}</span>${term("kong", true)}</button>`;
    if (kg?.type === "concealed") { say = `Press Kong<span class="say-more"> to set down all four.</span>`; btns.push(kongBtn); }
    else if (kg) { say = "Press Kong to add it to your peng, or Discard."; btns.unshift(kongBtn); }
    else if (extra.length) say = `Lift all four<span class="say-more"> to set them down as a kong.</span>`;
    if (o.tsumo && o.tsumo.legal) {
      // a winning hand: Mahjong is the only button (no discarding)
      // like a win off a discard: the tile that won it shows in the tile-in-play spot (the one you just drew)
      say = "You got Mahjong!";
      play = "";
      if (state.drawn !== null && state.drawn !== undefined) {
        const k = kindOf(state.drawn);
        say = winSay(0, true, null, k);
        play = tileHtml(k, { size: "lg", cls: arrive(`w${state.drawn}`) });
      }
      btns.length = 0;  // no button: the win happens by itself a moment later
    }
  } else if (G.claimPendingFor(state, 0)) {
    const ld = state.lastDiscard;
    const k = kindOf(ld.id);
    const who = state.players[ld.from].name;
    const o = state.claim.options[0];
    say = `<b>${who}</b> ${ld.robbing ? `is adding <b>${tileName(k)}</b> to a kong` : `discarded <b>${tileName(k)}</b>`}.${ld.robbing ? "" : `<span class="say-more"> Continue or add tiles to call it.</span>`}`;
    if (o.win) say = winSay(0, false, ld.from, k);
    // the set you're forming: the discard plus every tile you've lifted, in order (tap one of yours to drop it)
    const set = [{ k, id: null }, ...callPick.map((id) => ({ k: kindOf(id), id }))].sort((a, b) => a.k - b.k || (a.id === null ? -1 : 1));
    play = set.map((t) => t.id === null
      ? tileHtml(t.k, { size: "lg", cls: arrive(`d${ld.id}`) }).replace('<span class="tile', `<span data-fly-id="${ld.id}" class="tile`)
      : `<button type="button" class="inplay-pick" data-unpick="${t.id}" aria-label="Put back ${tileName(t.k)}">${tileHtml(t.k, { size: "lg", title: false, cls: `mine ${arrive(`m${ld.id}-${t.id}`)}` })}</button>`).join("");
    // one button: Continue, which becomes Call once you've lifted tiles from your hand
    // after any call that doesn't work, Call becomes Undo: it puts the lifted tiles back in your hand
    // (when the discard wins it for you, Mahjong is the only button)
    const undo = nudge && nudge.key === nudgeKey();
    if (!o.win) btns.push(undo && callPick.length
      ? `<button type="button" class="btn" data-undo-call>${UNDO_ICON}Undo</button>`
      : callPick.length
      ? `<button type="button" class="btn" data-call>${callLabel()}</button>`
      : `<button type="button" class="btn" data-claim="pass">Continue</button>`);
  } else if (state.phase === "over" && (resultClosed || resultHeld || !cardShown())) {
    // the results card was closed: say how the hand ended and offer the card again (a secondary grey button;
    // the main next step is the New game button, which turns black while the hand is over)
    const r = state.result;
    const who = r.winner === 0 ? "You" : `<b>${state.players[r.winner]?.name}</b>`;
    const got = r.winner === 0 ? "You got Mahjong!" : `${who} got Mahjong.`;  // no exclamation mark when someone else wins
    if (r.type === "draw") say = "It's a draw.";
    else if (r.tile === null || r.tile === undefined) say = got;
    else {
      // the same words and tile as when the win came up: the tile drawn, or the discard it was won off
      const k = kindOf(r.tile);
      say = winSay(r.winner, r.selfDraw, r.from, k);
      play = tileHtml(k, { size: "lg" });
    }
    const mine = r.type !== "draw" && r.winner === 0;
    if (mine) {
      // your win: playing for points, the points are one tap away (that card has Start new game); otherwise start over
      btns.push(prefs.showScores
        ? `<button type="button" class="btn" data-open-result>View points</button>`
        : `<button type="button" class="btn" data-new-game>Start new game</button>`);
    } else if (prefs.showScores) {
      if (!resultHeld) btns.push(`<button type="button" class="btn light" data-open-result>${r.type === "draw" ? "See result" : "View winning hand"}</button>`);
    } else if (!resultHeld) {
      // playing without points there's no results card: your winning hand is laid out below, and another
      // player's is face up at their seat
      btns.push(`<button type="button" class="btn" data-new-game>Start new game</button>`);
    }
  } else if (state.phase === "claim" && state.lastDiscard?.robbing) {
    // someone adding to a kong can still be robbed: show it while the others decide
    const ld = state.lastDiscard;
    const k = kindOf(ld.id);
    const who = ld.from === 0 ? "You" : state.players[ld.from].name;
    say = `<b>${who}</b> ${ld.from === 0 ? "are" : "is"} adding <b>${tileName(k)}</b> to a kong.`;
    play = tileHtml(k, { size: "lg", cls: arrive(`d${ld.id}`) });
  }
  // a finished discard needs no words: it flies into the discard pile (see flyDiscards)
  const why = nudge && nudge.key === nudgeKey();
  // just words, no tile or button: the compact box centres them instead of setting them to the left
  bar.classList.toggle("solo", !play && !btns.length);
  // when the hand is over, starting a new game is the main thing to do: the New game button turns black
  // (playing without points the white box has its own Start new game, so this one stays quiet)
  const overMain = state.phase === "over" && prefs.showScores && !(state.result && state.result.type !== "draw" && state.result.winner === 0);
  $("newBtn").classList.toggle("primary", overMain);
  document.body.classList.toggle("hand-over", state.phase === "over");
  // ...but stays once it has summed the hand up, so you can read how you did
  document.body.classList.toggle("has-summary", state.phase === "over" && notes.some((x) => x.kind === "summary" && x.handNo === state.handNo));
  $("newBtn").classList.toggle("light", !overMain);
  // Undo: anything of yours to take back this hand (not after you've won)
  const won = state.phase === "over" && state.result && state.result.type !== "draw" && state.result.winner === 0;
  $("undoBtn").hidden = !history.length || dealing || won;  // only there once there's a move to take back
  bar.innerHTML = `<div class="act-left">
      <div class="say ${why ? "nudge" : ""}" ${why ? 'role="status"' : ""}>${why ? nudge.html : say}</div>
      <div class="inplay">${play}</div>
    </div>
    <div class="act-right">${btns.join("")}</div>`;
}

/* ---------------- coach chathead + pane ---------------- */

function unread() { return notes.filter((n) => !n.read).length; }

function renderCoach() {
  const c = $("coach");
  const av = $("coachAv");
  if (av) av.outerHTML = coachTileHtml();  // first render: draw the floating Coach tile
  // a new note flips the coach to the red seal (instead of a number badge)
  const u = unread();
  // opened while she had advice, she stays large until the sheet closes, then shrinks back
  c.classList.toggle("has-note", u > 0 || dev.advice || (pane.open && pane.held));
  $("coach").setAttribute("aria-label", u ? `Coach: ${u} new note${u > 1 ? "s" : ""}` : "Open coach");
}

function showBubble(n, ms = 6000) {
  const b = $("bubble");
  b.textContent = n.bubble;
  b.dataset.id = n.id;
  delete b.dataset.key;
  // her own lines (not a note): she stays her resting size, so the bubble sits down on her, not on her grown size
  b.classList.toggle("rest", ["guide", "offer", "help", "dice", "practice"].includes(n.id));
  b.hidden = false;
  b.style.animation = "none"; void b.offsetWidth; b.style.animation = "";
  clearTimeout(bubbleTimer);
  bubbleTimer = setTimeout(() => { hideBubble(); guideStep(); }, ms);   // (a guide line waiting on this tip comes next)
}
function hideBubble() { $("bubble").hidden = true; }

function openNote(id) {
  const n = notes.find((x) => x.id === id);
  if (!n) return openList();
  notes.forEach((x) => { x.read = true; });  // only the latest tip matters: older ones won't come back
  pane = { ...pane, open: true, view: "note", id };
  hideBubble();
  render();
  $("paneBody").scrollTop = 0;  // always open at the top
}
function openList() {
  pane = { ...pane, open: true, view: "list", id: null };
  hideBubble();
  render();
  $("paneBody").scrollTop = 0;  // always open at the top
}
function closePane() {
  if (pane.view === "tour") { pane.view = "list"; tourModule?.then((m) => m.stopWalkthrough()); }   // (the walkthrough in it ends, as if skipped)
  pane.open = false; pane.held = false; render();
}

/* A call's set in the green box: one row, your own tiles a little see-through, the name of the tile taken under it. */
function setTilesHtml(set, k) {
  return `<div class="pick-set"><span class="pick-set-row">${set.map((x) => tileHtml(x.k, { size: "md", cls: x.mine ? "mine" : "" })).join("")}</span><span class="sub">${tileName(k)}</span></div>`;
}

function renderPane() {
  const el = $("pane");
  el.classList.toggle("open", pane.open);
  el.setAttribute("aria-hidden", String(!pane.open));
  if (!pane.open) return;
  if (pane.view === "tour") return;   // (the walkthrough is in it: js/learn.js draws it)
  // the panel's header shows the coach in place of the word "Coach"
  const pav = $("paneAv");
  if (pav && !pav.firstChild) pav.outerHTML = coachPortraitHtml().replace('class="coach-portrait"', 'id="paneAv" class="coach-portrait head"');
  const body = $("paneBody");
  // every card ends with how far you are from winning, unless the hand is over, and your hand as four sets and
  // a pair, an empty tile numbered 1, 2, … for each tile still missing (Figma 2467:40844)
  const foot = (skip = null) => {
    // once the hand is over: nothing if you won, otherwise how close you ended up
    const over = state.phase === "over";
    if (over && (!state.result || (state.result.type !== "draw" && state.result.winner === 0))) return "";
    const groups = Coach.awayShape(state, skip);
    let gap = 0;
    const shape = groups ? `<div class="foot-shape" aria-hidden="true">${groups.map((g) => `<span class="fs-tiles">${
      g.tiles.map((k) => (k === null ? `<span class="tile fs empty"><span>${++gap}</span></span>` : tileHtml(k, { size: "fs", title: false }))).join("")}</span>`).join("")}</div>` : "";
    let line = over ? Coach.awayNote(state).replace(/^You're /, "You ended ") : Coach.awayNote(state);
    // at the end of a hand, if you were closer at some point, say how close (Coach Copy v12)
    const best = over && moves.length ? Math.min(...moves.map((m) => m.away)) : null;
    if (best !== null && best >= 0 && best < Coach.distance(state)) line += ` The closest you got during this game was ${best + 1} tile${best === 0 ? "" : "s"} away.`;
    return `<div class="pane-foot"><p>${line}</p>${shape}</div>`;
  };
  if (pane.view === "note") {
    const n = notes.find((x) => x.id === pane.id);
    if (!n) { pane.view = "list"; return renderPane(); }
    const cmp = n.compare ? `<div class="compare">
      <div class="compare-card mine"><span class="lbl">${n.compare.mine.label}</span>${tileHtml(n.compare.mine.k, { size: "md" })}<span class="sub">${n.compare.mine.sub || tileName(n.compare.mine.k)}</span></div>
      <div class="compare-card best"><span class="lbl">${n.compare.best.label}</span>${tileHtml(n.compare.best.k, { size: "md" })}<span class="sub">${n.compare.best.sub || tileName(n.compare.best.k)}</span></div>
    </div>` : "";
    const setCard = n.set ? `<div class="compare single"><div class="compare-card best"><span class="lbl">${n.set.label}</span>${setTilesHtml(n.set.tiles, n.set.k)}</div></div>` : "";
    const canUndo = n.snapshot && n.handNo === state.handNo;
    body.innerHTML = `<h3>${n.title}</h3>${cmp}${setCard}${n.html}${foot()}
      <div class="pane-actions">
        ${canUndo ? `<button type="button" class="btn light" data-undo="${n.id}">${UNDO_ICON}Take it back</button>` : ""}
        <button type="button" class="btn" data-close>Got it</button>
      </div>`;
    return;
  }
  // One level only: the panel shows either the tip the coach just raised (the note view above) or, when you
  // ask, "Here's what I'd do". Notes aren't kept in a list.
  const yourMove = !diceBar && (myTurn() || G.claimPendingFor(state, 0));   // (the dice: your tiles are still face down)
  const h = pane.hint || (yourMove ? Coach.hint(state) : null);
  // one tile, or every equally good tile side by side, each with its name under it
  const ks = h?.pick ? (h.pick.ks || (h.pick.k !== undefined ? [h.pick.k] : [])) : [];
  // a call: the whole set in one row (your tiles a little see-through), named after the tile you'd take
  const pickTiles = h?.pick?.set
    ? setTilesHtml(h.pick.set, h.pick.k)
    : ks.length ? `<div class="pick-tiles">${ks.map((k) => `<span class="pick-tile">${tileHtml(k, { size: "md" })}<span class="sub">${tileName(k)}</span></span>`).join("")}</div>` : "";
  const pickCard = h?.pick ? `<div class="compare single"><div class="compare-card best"><span class="lbl">${h.pick.label}</span>${pickTiles}</div></div>` : "";
  const action = h?.win ? `<button type="button" class="btn red" data-pane-mahjong>Mahjong</button>` : `<button type="button" class="btn" data-close>Got it</button>`;
  const suggestion = h ? `<h3>${h.title}</h3>${pickCard}${h.html}${foot(h.pick?.k ?? null)}<div class="pane-actions">${action}</div>` : "";
  // not your move: one quiet line so the panel isn't empty
  body.innerHTML = h ? suggestion : `<p class="empty">${diceBar ? "Roll the dice first. Once the game starts, I'm here for every move." : "It's not your turn yet. I'll speak up if I spot something."}</p>${diceBar ? "" : foot()}`;
}

/* The walkthrough (js/learn.js). Finishing it turns Extra help on. `midGame`: from her sheet, back to the game after. */
// (loaded ahead, when it may be wanted, so a tap opens it at once: Safari's Back only counts history steps a tap made)
let tourModule = null;
const loadTour = () => (tourModule ||= import("./learn.js?v=22"));
// `inPane`: inside her panel (her first-visit offer; ?start=offer-page: its own screen, as from Settings)
async function runTour(midGame = false, inPane = false) {
  offerOpen = false;
  if (!prefs.learnTaken) { prefs.learnTaken = true; savePrefs(); }   // (opened once: her first-visit offer stops)
  const m = await loadTour();
  inPane = false;   // (phones too now: the walkthrough is a page of its own, Figma 2679:98193)
  if (inPane) { pane = { ...pane, open: true, view: "tour", id: null, hint: null }; hideBubble(); render(); }
  const how = await m.walkthrough({ midGame, mount: inPane ? $("paneBody") : null });
  if (inPane && pane.view === "tour") { pane.view = "list"; closePane(); }
  // finished: back at the table with no dice to roll: your hand face up, and your turn to throw a tile away
  if (how === "done" && diceSkip) {
    // (said once the hand is face up)
    helpLinePending = "In every round, you need to discard a tile you don't want. If you need help picking a tile, tap me.";
    rigPractice();
    diceSkip(); return how;
  }
  // (from Settings, mid-game: finishing still goes to the practice hand, in a new game whose dice it skips)
  if (how === "done") { practiceNext = true; newGame(); return how; }
  if (how !== "back") { helpLinePending = true; sayHelpLine(); }
  if (midGame) render();
  return how;
}

/* (first visit) Her offer, in her bubble at the table's first step: tapping it opens the walkthrough over the table. */
let offerOpen = false;   // her offer is standing (shown, and the walkthrough not taken yet)
function offerTourNow() {
  if (!offerTour) return;
  offerTour = false;
  offerOpen = true;
  loadTour();
  // (it stays up while the dice wait: rolling them, or taking the walkthrough, puts it away)
  setTimeout(() => { if (offerOpen) showBubble({ id: "offer", bubble: "First time playing? I can teach you." }, 1e9); }, 500);
}

/* ---------------- modals ---------------- */

let resultClosed = false;
let resultAsked = false;  // the card was asked for (View points, See their hand)
// The results card comes up by itself only for another player's win (or a draw) when playing for points.
// Your own win never pops it up: the white box shows it, with View points when playing for points.
const cardShown = () => resultAsked || (prefs.showScores && !(state.result && state.result.type !== "draw" && state.result.winner === 0));  // the results card was closed to look at the table (the bar can bring it back)
// When someone else wins (or the wall runs out), the table holds for a moment first, showing who won and the
// tile that did it, before the results card comes up. (Your own win already pauses: you tap Mahjong.)
const RESULT_HOLD = 1500;
let resultHeld = false;
let heldResult = state.phase === "over" ? state.result : null;  // a hand already over on load shows its card at once

function renderModal() {
  const m = $("modal");
  const card = $("modalCard");
  if (dealing) { m.hidden = true; return; }  // the results card steps away while the next hand is dealt
  if (state.phase !== "over" || resultClosed || resultHeld || !cardShown()) { m.hidden = true; return; }
  m.hidden = false;
  card.innerHTML = resultHtml();
}

function handGroups(p, arr) {
  const pl = state.players[p];
  const groups = pl.melds.map((m) => m.tiles.map(kindOf));
  if (arr && !arr.special) {
    for (const s of arr.sets) groups.push(s.type === "pung" ? [s.k, s.k, s.k] : [s.k, s.k + 1, s.k + 2]);
    groups.push([arr.pair, arr.pair]);
  } else {
    groups.push(pl.hand.map(kindOf).sort((a, b) => a - b));
  }
  if (pl.flowers.length) groups.push(pl.flowers.map(kindOf));
  return `<div class="groups">${groups.map((g) => `<span class="group">${g.map((k) => tileHtml(k, { size: "sm" })).join("")}</span>`).join("")}</div>`;
}

const CLOSE_ICON = `<svg width="14" height="14" viewBox="0 0 18 18" fill="none"><path d="M1.5 1.5L16.5 16.5M16.5 1.5L1.5 16.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`;

function resultHtml() {
  const r = state.result;
  let head, lede, body = "";
  if (r.type === "draw") {
    head = "It's a draw";
    lede = "The wall ran out before anyone won. The dealer keeps the deal.";
  } else {
    const w = state.players[r.winner];
    head = r.winner === 0 ? "You won!" : `${w.name} won`;
    const how = r.selfDraw ? "Self-drawn" : `Off ${r.from === 0 ? "your" : state.players[r.from].name + "'s"} discard`;
    // playing without points: just how the hand was won and its groups, no fan or payments
    lede = !prefs.showScores ? how : `${how} · ${r.fan} fan · ${r.selfDraw ? `${r.points} from each player` : `${r.points * 2} from ${r.from === 0 ? "you" : state.players[r.from].name}`}`;
    body = handGroups(r.winner, r.arrangement) + (!prefs.showScores ? "" :
      `<ul class="fan-list">${r.items.map(([n, f]) => `<li><span>${n}</span><span>${f}</span></li>`).join("")}<li class="total"><span>Total${r.fan === 13 ? " (limit)" : ""}</span><span>${r.fan} fan</span></li></ul>`);
  }
  const delta = r.delta || [0, 0, 0, 0];
  const scores = state.players.map((pl, i) => `<div class="score-cell"><b>${pl.name}</b>${prefs.showScores ? `<span>${pl.score}</span>` : ""}
    <em class="${delta[i] > 0 ? "up" : delta[i] < 0 ? "down" : ""}">${delta[i] > 0 ? "+" : ""}${delta[i] || "–"}</em></div>`).join("");
  // for now a finished hand always leads to a fresh game (a "next hand" that carries scores on may come later)
  return `<button type="button" class="icon-btn modal-close" data-close-result aria-label="Close">${CLOSE_ICON}</button>
    <h2>${head}</h2><p class="lede">${lede}</p>${body}${prefs.showScores ? `<div class="scores">${scores}</div>` : ""}
    <div class="btns">
      <button type="button" class="btn" data-new-game>Start new game</button>
    </div>`;
}

/* ---------------- events ---------------- */

// (practice mode) a tile she wouldn't throw: it shakes and she says so
function practiceNo(id, el) {
  if (!practice || id === selected || extra.includes(id)) return false;
  const pick = Coach.hint(state)?.pick;
  if (!pick || (pick.ks?.length ? pick.ks : [pick.k]).includes(kindOf(id))) return false;
  haptic();
  el.animate([{ translate: "0" }, { translate: "-5px 0" }, { translate: "5px 0" }, { translate: "-3px 0" }, { translate: "0" }], { duration: 320 });
  practiceSay("I wouldn't pick that one.", true);
  return true;
}

// (the X on the Practice mode label: out of practice, into a real game)
document.querySelector(".practice-exit").addEventListener("click", () => newGame());

$("hand").addEventListener("click", (e) => {
  const b = e.target.closest(".tile");
  if (dragJustEnded) return;
  if (b && G.claimPendingFor(state, 0) && !state.lastDiscard.robbing) {
    if (state.claim.options[0].win) return;  // the discard wins it for you: the only move is Mahjong
    const id = +b.dataset.id;
    const want = practiceCall();
    if (want && !callPick.includes(id) && !want.includes(kindOf(id))) {
      b.animate([{ translate: "0" }, { translate: "-5px 0" }, { translate: "5px 0" }, { translate: "-3px 0" }, { translate: "0" }], { duration: 320 });
      return practiceSay("I wouldn't pick that one.", true);
    }
    const adding = !callPick.includes(id) && callPick.length < 3, from = b.getBoundingClientRect();
    callPick = callPick.includes(id) ? callPick.filter((x) => x !== id) : callPick.length < 3 ? [...callPick, id] : callPick;
    nudge = null;
    haptic();
    render();
    if (adding) flyToBox(id, from);
    return;
  }
  if (!b || !myTurn()) return;
  const wins = G.actOptions(state, 0).tsumo;
  if (wins && wins.legal) return;  // a winning hand: the only move is Mahjong
  const id = +b.dataset.id;
  if (practiceNo(id, b)) return;
  if (id === selected || extra.includes(id)) putBack(id);
  // more of the tile you've lifted go up with it, but only when you hold all four (a kong you can declare)
  else if (selected !== null && kindOf(id) === kindOf(selected) && G.actOptions(state, 0).kongs.some((x) => x.type === "concealed" && x.k === kindOf(id))) extra.push(id);
  else { selected = id; extra = []; }
  const picked = selected === id || extra.includes(id), from = b.getBoundingClientRect();
  haptic();
  render();
  if (picked) flyToBox(id, from);
});

/* Where one of an opponent's tiles is (a random one from their hand, as if it's the one they let go of). */
function seatTileRect(p) {
  const seat = document.querySelector(`.seat[data-p="${p}"]`);
  if (!seat) return null;
  const shown = (t) => t.getClientRects().length > 0;   // (a tile the layout hides, e.g. the portrait prototype's just-drawn tile, is skipped)
  const backs = [...seat.querySelectorAll(".tile.back")].filter(shown), row = backs.length ? backs : [...seat.querySelectorAll(".tile")].filter(shown);
  const r = row.length ? row[Math.floor(Math.random() * row.length)].getBoundingClientRect() : seat.getBoundingClientRect();
  return r.width ? r : null;
}

/* A tile you pick from your hand travels up into the white box (the tile to discard, or one you're adding to a
   call): it lifts off your row in a small arc, growing to the box's size, and settles there. */
function flyToBox(id, from, thrown = false) {
  if (in3d() || !from?.width || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const el = document.querySelector(`#bar [data-fly-id="${id}"], #bar [data-unpick="${id}"] .tile`);
  if (!el) return;
  el.classList.remove("arrive");  // this flight replaces its little drop-in
  const to = el.getBoundingClientRect();
  if (!to.width) return;
  const dx = from.left + from.width / 2 - (to.left + to.width / 2), dy = from.top + from.height / 2 - (to.top + to.height / 2);
  const dist = Math.hypot(dx, dy);
  if (dist < 2) return;
  const sc = from.width / to.width;
  const lift = (thrown ? Math.min(60, 12 + dist * 0.14) : Math.min(36, 8 + dist * 0.08)) * rand(0.85, 1.15);
  const turn = rand(2, 5) * (dx > 0 ? 1 : -1);  // leans a little into the direction it's travelling
  const N = 16, frames = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N, f = 1 - Math.pow(1 - u, 2.2), h = 4 * u * (1 - u);
    // a touch past its place at the very end, then back: it settles rather than stops
    const over = u > 0.85 ? Math.sin(((u - 0.85) / 0.15) * Math.PI) * 0.02 : 0;
    frames.push({ offset: u, transform: `translate(${(dx * (1 - f)).toFixed(2)}px, ${(dy * (1 - f) - lift * h).toFixed(2)}px) rotate(${(turn * Math.sin(Math.PI * u)).toFixed(2)}deg) scale(${((sc + (1 - sc) * f) * (1 + over)).toFixed(3)})` });
  }
  el.style.transformOrigin = "50% 50%";
  const duration = Math.min(thrown ? 560 : 460, 280 + dist * 0.4);
  el.animate(frames, { duration, easing: "linear", fill: "backwards" });
}

/* The kong your lifted tiles make: all four of a kind you hold, or one tile that matches a peng you've set down. */
function kongReady(o) {
  if (selected === null) return null;
  const k = kindOf(selected);
  if (extra.length === 3) return o.kongs.find((x) => x.type === "concealed" && x.k === k) || null;
  if (!extra.length) return o.kongs.find((x) => x.type === "add" && x.k === k) || null;
  return null;
}
/* Put one lifted tile back in your hand. */
function putBack(id) {
  if (extra.includes(id)) extra = extra.filter((x) => x !== id);
  else if (id === selected) selected = extra.length ? extra.shift() : null;
}

$("bar").addEventListener("click", (e) => {
  if (announce && e.target.closest("[data-ann-ok]")) { announce = null; return update(); }
  if (e.target.closest("[data-open-result]")) return openResult();
  if (e.target.closest("#bar [data-new-game]")) return newGame();
  const a = e.target.closest("[data-act]");
  if (a && myTurn()) {
    if (a.dataset.act === "discard" && selected !== null) act({ type: "discard", id: selected });
    if (a.dataset.act === "putback") { putBack(+a.dataset.id); render(); }
    if (a.dataset.act === "kong") {
      const kg = kongReady(G.actOptions(state, 0));
      if (kg) act({ type: "kong", k: kg.k, kongType: kg.type });
    }
    if (a.dataset.act === "mahjong") mahjongOnTurn();
    return;
  }
  if (!G.claimPendingFor(state, 0)) return;
  const un = e.target.closest("[data-unpick]");
  if (un) { callPick = callPick.filter((id) => id !== +un.dataset.unpick); nudge = null; return render(); }
  if (e.target.closest("[data-call]")) return callPicked();
  if (e.target.closest("[data-undo-call]")) { callPick = []; nudge = null; return render(); }
  if (e.target.closest("[data-mahjong]")) return mahjongOnDiscard();
  if (e.target.closest("[data-claim=pass]")) return claim({ type: "pass" });
});

$("coach").addEventListener("click", () => {
  if (pane.open) return closePane();
  // while her "I can teach you" offer stands (its bubble, or the dice step it came with): tapping her takes it;
  // once the walkthrough has run, she opens her usual panel
  if ((diceBar && offerOpen) || (!$("bubble").hidden && $("bubble").dataset.id === "offer")) { clearTimeout(bubbleTimer); hideBubble(); return runTour(true, START !== "offer-page"); }
  // the dice: nothing to advise yet (your tiles are face down), so she says so in a bubble, like her other lines
  // (tap her again to close it)
  if (diceBar) return toggleDiceBubble();
  pane.held = $("coach").classList.contains("has-note");   // she had advice: she stays large while you read it
  const fresh = notes.filter((n) => !n.read);
  if (fresh.length) return openNote(fresh[fresh.length - 1].id);  // the coach has something new to say: that first
  // otherwise, on your move, "Coach me" means you want help: answer straight away, as "What would you do?" does
  if (!diceBar && (myTurn() || G.claimPendingFor(state, 0))) pane.hint = Coach.hint(state);   // (not during the dice: your tiles are still face down)
  openList();
});
$("bubble").addEventListener("click", () => { if (["guide", "dice"].includes($("bubble").dataset.id)) return hideBubble();
  if ($("bubble").dataset.id === "offer") { clearTimeout(bubbleTimer); hideBubble(); return runTour(true, START !== "offer-page"); }
  if ($("bubble").dataset.id === "help" && diceBar) return toggleDiceBubble();
  if ($("bubble").dataset.id === "help") { clearTimeout(bubbleTimer); if (!diceBar && (myTurn() || G.claimPendingFor(state, 0))) pane.hint = Coach.hint(state); return openList(); }
  pane.held = $("coach").classList.contains("has-note"); openNote(+$("bubble").dataset.id); });
function toggleDiceBubble() {
  const b = $("bubble");
  if (!b.hidden && b.dataset.id === "dice") { clearTimeout(bubbleTimer); return hideBubble(); }
  // (before the roll: roll first; once rolled: Start game)
  const rolled = document.body.classList.contains("dice-rolled");
  showBubble({ id: "dice", bubble: rolled ? "Tap Start game when you're ready. Once it starts, I'm here for every move."
    : "Roll the dice first. Once the game starts, I'm here for every move." });
}
$("paneClose").addEventListener("click", closePane);
// phones: swipe either sheet down to close it
swipeToClose($("pane"), $("paneBody"), closePane);
swipeToClose($("settings"), $("settings"), () => toggleSettings(false), { slideOut: true });
$("paneBody").addEventListener("click", (e) => {
  const u = e.target.closest("[data-undo]");
  if (u) return takeBack(+u.dataset.undo);
  if (e.target.closest("[data-close]")) return closePane();
  // the coach's "You can win" card: its Mahjong button wins, with the confetti bursting from it
  const mj = e.target.closest("[data-pane-mahjong]");
  if (mj) { mahjongOnTurn(mj); return closePane(); }
  if (e.target.closest("[data-hint]")) { pane.hint = Coach.hint(state); render(); }

});

$("modal").addEventListener("click", (e) => {
  if (e.target.closest("[data-open-coach]")) { openList(); return; }
  if (e.target.closest("[data-next]")) startNextHand();
  if (e.target.closest("[data-new-game]")) newGame();
  // close the results card: its X, or a tap on the blurred table around it
  if (state.phase === "over" && (e.target.closest("[data-close-result]") || e.target === $("modal"))) closeResult();
});

function closeResult() { resultClosed = true; resultAsked = false; render(); }
function openResult() { resultClosed = false; resultAsked = true; render(); }

$("settingsBtn").addEventListener("click", (e) => { e.stopPropagation(); toggleSettings(); });
$("undoBtn").addEventListener("click", (e) => { e.stopPropagation(); undo(); });
$("settingsClose").addEventListener("click", (e) => { e.stopPropagation(); toggleSettings(false); $("settingsBtn").focus(); });
document.addEventListener("click", (e) => { if (!$("settings").hidden && !e.target.closest(".settings-wrap")) toggleSettings(false); });
/* Developer settings (index.html #devSettings): on the preview site, locally, or with ?dev */
if (QS.has("dev") || PREVIEW) $("devSettings").hidden = false;
$("devAdviceBtn").addEventListener("click", () => {
  dev.advice = !dev.advice;
  $("devAdviceBtn").setAttribute("aria-checked", String(dev.advice));
  renderCoach();
});
$("devAdviceReplayBtn").addEventListener("click", () => {
  // she goes back to rest, then (once her move back has played) into advice again
  dev.advice = false; $("devAdviceBtn").setAttribute("aria-checked", "true"); renderCoach();
  setTimeout(() => { dev.advice = true; renderCoach(); }, 900);
});
// how much the Coach tile grows with advice (css --coach-grow), remembered on this device while we try sizes
const GROW_KEY = "mahjong-coach:dev-grow";
const setGrow = (v, save) => {
  document.documentElement.style.setProperty("--coach-grow", v);
  $("devGrow").value = v; $("devGrowVal").textContent = `${(+v).toFixed(2).replace(/0$/, "")}× her resting size`;
  if (save) try { localStorage.setItem(GROW_KEY, v); } catch {}
};
{ let g = null; try { g = localStorage.getItem(GROW_KEY); } catch {} if (g) setGrow(g, false); }
$("devGrow").addEventListener("input", (e) => {
  setGrow(e.target.value, true);
  if (!dev.advice) { dev.advice = true; $("devAdviceBtn").setAttribute("aria-checked", "true"); renderCoach(); }   // show it grown
});
// the earlier phone layout, the bottom sheet, instead of the phone layout (js/phone-layout.js): remembered on this
// device, and the page reloads, since the layout is picked as it loads (index.html)
{
  const SHEET_KEY = "mahjong-coach:dev-sheet";
  let on = false; try { on = localStorage.getItem(SHEET_KEY) === "1"; } catch {}
  $("devSheetBtn").setAttribute("aria-checked", String(on));
  $("devSheetBtn").addEventListener("click", () => {
    try { if (on) localStorage.removeItem(SHEET_KEY); else localStorage.setItem(SHEET_KEY, "1"); } catch {}
    const u = new URL(location.href); u.searchParams.delete("phone");
    location.replace(u.href.replace(/=(?=&|$)/g, ""));   // (?sandbox stays ?sandbox, not ?sandbox=)
  });
}
$("devBubbleBtn").addEventListener("click", () => {
  toggleSettings(false);
  showBubble({ id: "dev-sample", bubble: "Keep the 5 Bamboo: it fits two of your runs." });
});
// Learning: the walkthrough, over the table
$("settingsBtn").addEventListener("pointerdown", () => loadTour());
$("tourBtn").addEventListener("click", () => { toggleSettings(false); runTour(true); });
$("sortBtn").addEventListener("click", () => {
  // turning it off starts your own order from the sorted one you were looking at
  if (prefs.autoSort) {
    myOrder = state.players[0].hand.slice().sort((a, b) => kindOf(a) - kindOf(b) || a - b);
    saveOrder();
  }
  prefs.autoSort = !prefs.autoSort;
  savePrefs();
  render();
});

/* Drag to rearrange your hand (Autosort off). Pointer events, so mouse and touch both work.
   A press that doesn't move is still a normal tap (select / discard). */
let drag = null;
let dragJustEnded = false;
$("hand").addEventListener("pointerdown", (e) => {
  const el = e.target.closest(".tile");
  if (!el || prefs.autoSort || e.button > 0) return;
  const tiles = [...$("hand").querySelectorAll(".tile")];
  drag = { el, id: +el.dataset.id, pointerId: e.pointerId, x0: e.clientX, y0: e.clientY, on: false, tiles,
    from: tiles.indexOf(el), to: tiles.indexOf(el), mids: tiles.map((t) => { const r = t.getBoundingClientRect(); return r.left + r.width / 2; }),
    step: tiles.length > 1 ? tiles[1].getBoundingClientRect().left - tiles[0].getBoundingClientRect().left : 0 };
});
$("hand").addEventListener("pointermove", (e) => {
  if (!drag || e.pointerId !== drag.pointerId) return;
  const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
  if (!drag.on) {
    if (Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(dy)) return;
    drag.on = true;
    try { drag.el.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
    drag.el.classList.add("dragging");
    $("hand").classList.add("is-dragging");
  }
  e.preventDefault();
  // the finger's sideways speed (px per second), smoothed, for the glide into place when it lets go
  const now = e.timeStamp, last = drag.last || [now, e.clientX];
  if (now > last[0]) drag.vx = 0.7 * (drag.vx || 0) + 0.3 * ((e.clientX - last[1]) / (now - last[0])) * 1000;
  drag.last = [now, e.clientX];
  drag.el.style.transform = `translate(${dx}px, -12px)`;
  const x = e.clientX;
  let to = 0;
  drag.mids.forEach((m, j) => { if (j !== drag.from && m < x) to++; });
  drag.to = to;
  drag.tiles.forEach((t, j) => {
    if (j === drag.from) return;
    const shift = drag.from < j && j <= to ? -drag.step : to <= j && j < drag.from ? drag.step : 0;
    t.style.transform = shift ? `translateX(${shift}px)` : "";
  });
});
function endDrag(e) {
  if (!drag || (e && e.pointerId !== drag.pointerId)) return;
  const d = drag;
  drag = null;
  if (!d.on) return;
  const ids = d.tiles.map((t) => +t.dataset.id);
  ids.splice(d.to, 0, ids.splice(d.from, 1)[0]);
  myOrder = ids;
  saveOrder();
  dragJustEnded = true;
  setTimeout(() => { dragJustEnded = false; }, 0);
  $("hand").classList.remove("is-dragging");
  const was = d.el.getBoundingClientRect();
  render();
  // The tile glides from where you let go of it into its new place (and settles down from its lift) on a spring
  // that starts at the finger's speed, instead of jumping there.
  const el = $("hand").querySelector(`.tile[data-id="${d.id}"]`);
  if (!el) return;
  const now = el.getBoundingClientRect(), dx = was.left - now.left, dy = was.top - now.top;
  if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
  el.style.transition = "none";
  const put = (p) => { el.style.translate = `${dx * p}px ${dy * p}px`; };
  put(1);
  spring({ from: 1, to: 0, velocity: dx ? -(d.vx || 0) / dx : 0, stiffness: 520, damping: 34, precision: 0.002,
    onUpdate: put, onDone: () => { el.style.translate = ""; el.style.transition = ""; } });
}
$("hand").addEventListener("pointerup", endDrag);
$("hand").addEventListener("pointercancel", endDrag);

document.querySelectorAll("[data-lang]").forEach((b) => b.addEventListener("click", () => {
  prefs.lang = b.dataset.lang;
  prefs.langChosen = true;
  setLang(prefs.lang);
  savePrefs();
  render();
  localize(document.body);  // text already on screen that render() didn't redraw
}));
/* Whatever text appears, from any part of the game, uses the chosen language's spelling of the calls. */
new MutationObserver((list) => {
  for (const m of list) {
    if (m.type === "characterData") localize(m.target.parentNode);
    else m.addedNodes.forEach((n) => localize(n.nodeType === 3 ? n.parentNode : n));
  }
}).observe(document.body, { childList: true, subtree: true, characterData: true });
localize(document.body);
// each Coach choice in Settings shows that coach's face
document.querySelectorAll("[data-ico]").forEach((el) => { el.outerHTML = coachIconHtml(el.dataset.ico); });
document.querySelectorAll("[data-pick]").forEach((el) => { el.innerHTML = coachPickHtml(el.dataset.pick); });
/* Coach: Li Qingzhao or Grandma. Swaps the drawing on the Coach tile and in the coach panel's header straight away. */
function chooseCoach(name) {
  prefs.coach = name;
  setCoachFigure(prefs.coach);
  Coach.setVoice(prefs.coach);
  savePrefs();
  const tile = $("coach").querySelector(".coach-tile");
  if (tile) tile.outerHTML = coachTileHtml();
  const pav = $("paneAv");
  if (pav && pav.firstChild) pav.outerHTML = coachPortraitHtml().replace('class="coach-portrait"', 'id="paneAv" class="coach-portrait head"');
  const landing = document.querySelector(".landing-coach .lc-front");   // (chosen in Settings on the start screen)
  if (landing) landing.innerHTML = coachTileHtml();
  render();
}
document.querySelectorAll("[data-coach]").forEach((b) => b.addEventListener("click", () => chooseCoach(b.dataset.coach)));
document.querySelectorAll("[data-diff]").forEach((b) => b.addEventListener("click", () => {
  prefs.difficulty = b.dataset.diff;
  savePrefs();
  render();
}));
$("soundBtn").addEventListener("click", () => {
  prefs.sound = !prefs.sound;
  prefs.soundChosen = true;
  setSoundEnabled(prefs.sound, true);   // (this tap may start the sound at once)
  if (prefs.sound) clack(0, 0.45);
  savePrefs();
  render();
});
$("flowersBtn").addEventListener("click", () => {
  prefs.noFlowers = !prefs.noFlowers;  // takes effect from the next hand dealt
  savePrefs();
  render();
});
/* Start over: the saved game is forgotten and the page loads again, so it begins as on a first visit, with the start
   screen (your settings and tile order stay) */
$("startOverBtn").addEventListener("click", () => {
  epoch++;   // (no bot moves, and so no save, in between)
  try { localStorage.removeItem(KEY); } catch { /* storage unavailable */ }
  location.reload();
});
$("dealerBtn").addEventListener("click", () => {
  prefs.rollDealer = !prefs.rollDealer;   // takes effect from the next new game
  savePrefs();
  render();
});
$("specialBtn").addEventListener("click", () => {
  prefs.specialHands = !prefs.specialHands;
  RULES.special = prefs.specialHands;  // the rule follows straight away: the Win button and the coach update now
  savePrefs();
  render();
});
$("scoresBtn").addEventListener("click", () => {
  prefs.showScores = !prefs.showScores;
  state.points = prefs.showScores;  // the rule follows straight away: the Win button and the coach update now
  savePrefs();
  save();
  render();
});
// New game starts straight away (Undo and the saved game make a stray tap cheap, so there's no confirm step)
$("newBtn").addEventListener("click", (e) => { e.stopPropagation(); newGame(); });
/* Phones: tuck the bottom sheet away while the pile gathers (so the animation sits in the middle of the
   screen), and open it again just as the tiles are dealt into your hand. */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function dealHooks() {
  if (!PHONE.matches) return {};
  // Phones: the sheet drops fully out of view, the tiles shuffle and deal (yours land where your hand will be),
  // then the sheet rises up behind them; the buttons and labels fade back last.
  const sheet = $("sheet");
  return {
    beforePile: async () => { sheet.classList.add("away"); setSheet(false); await sleep(380); },
    sheetShift: () => sheet.getBoundingClientRect().top - (innerHeight - sheet.offsetHeight),
    afterLand: async () => { sheet.classList.remove("away"); await sleep(420); },
  };
}

/* Start new hand (from the results card): the card goes away, then the same shuffle-and-deal plays into the next hand. */
/* The coach panel slides away first (its .45s transition) so the deal plays on a clear table. */
async function dismissPane() {
  if (!pane.open) return;
  closePane();
  await sleep(450);
}

async function startNextHand() {
  endPractice();
  if (dealing) return;
  dealing = true;
  await dismissPane();
  epoch++;
  announce = null;
  selected = null; extra = [];
  resultClosed = false;
  resultAsked = false;
  $("modal").hidden = true;
  let roundDone = false;
  await (in3d()?.deal || dealAnimation)(() => {
    roundDone = (state.noFlowers = prefs.noFlowers, G.nextHand(state));
    history = []; moves = []; tookBack = 0;
    resetSheetHeight();
    render();
    save();
  }, dealHooks());
  dealing = false;
  if (roundDone) showBubble({ id: 0, bubble: Coach.say(`The wind has turned. On to the ${WIND_EN[state.prevailing]} round.`, `${WIND_EN[state.prevailing]} round now. Sit up straight.`) });
  update();
}

/* The dice step ("Determine dealer" in Settings, or ?start=dice): the hooks deal-anim.js uses to play it in the real
   game's table and white box. useDice says whether a new game starts with it (read when the deal happens, so switching
   it on from the start screen counts). */
// (setDealer: the dice start screen rolled for who is East and deals first)
// (the dice start screen: everyone holds 13 tiles until the dice say who is East, who then takes a 14th from the wall)
let diceGave = null;   // (the tile setDealer last gave East, so rolling again after New game takes it back first)
const holdBack = () => { diceGave = null; const h = state.players[state.dealer].hand; state.wall.unshift(h.splice(Math.floor(Math.random() * h.length), 1)[0]); };
const setDealer = (dealer) => {
  if (diceGave) {   // (a roll again: the last East puts the tile back, so only one player ever holds 14)
    const h = state.players[diceGave.p].hand, i = h.indexOf(diceGave.id);
    if (i >= 0) state.wall.unshift(h.splice(i, 1)[0]);
  }
  Object.assign(state, { dealer, roundStartDealer: dealer, current: dealer });
  diceGave = { p: dealer, id: state.wall[0] };
  state.players[dealer].hand.push(state.wall.shift());
  G.sortHands(state);
  state.log = [`Hand 1. ${state.players[dealer].name} ${dealer === 0 ? "are" : "is"} East and deals.`];
};
// (diceAsk: the dice start screen's words in the white box, with a button if it gives one; resolves when it's pressed.
// "" keeps the box with no words; null gives it back to the game)
// Roll the dice: the words and button fade out as the dice come in (their room kept, so nothing moves), and the
// result then rises in, with Start game
let practiceNext = false;   // (the next new game is the practice hand: see runTour)
let diceSkip = null;   // (set while Roll the dice waits: skips the dice, see runTour)
/* Practice mode (the hand after the walkthrough): only a tile she'd throw can be picked, and after your first
   discard she says what the others do. It lasts until that hand is over. */
let practice = null;   // { hand, told, step }
// (out of practice: her practice line goes too, and she's back to her usual self for the real game)
function endPractice() {
  if (!practice) return;
  practice = null;
  document.body.classList.remove("in-practice");
  if ($("bubble").dataset.id === "practice") { clearTimeout(bubbleTimer); hideBubble(); }
}
// The practice hand: yours (the 14th is the tile you take as East), and what the others throw, in turn. You throw
// the lone tiles; Player 2 throws a Red dragon (you peng it), Player 3 a 9 Bamboo (you chow it with your 7 and 8),
// and once you're one tile away, Players 1 and 2 throw tiles you can't use, then Player 3 throws the 4 Circles that wins it.
const PRACTICE_HAND = [0, 1, 2, 10, 11, 13, 13, 24, 25, 31, 31, 30, 29, 8];
const PRACTICE_THROWS = [{ p: 1, k: 28 }, { p: 2, k: 31, call: [31, 31] }, { p: 1, k: 27 }, { p: 2, k: 33 },
  { p: 3, k: 26, call: [24, 25] }, { p: 1, k: 28 }, { p: 2, k: 32 }, { p: 3, k: 12 }];
const PRACTICE_WAIT = PRACTICE_THROWS.findIndex((t) => t.k === 26) + 1;   // (your discard after the chow: you're one tile away)
// (a tile of kind k for player p to throw: from their hand, or swapped in from the wall or another player's)
function practiceGive(p, k) {
  const pl = state.players[p];
  const own = pl.hand.find((id) => kindOf(id) === k);
  if (own !== undefined) return own;
  const out = pl.hand.find((id) => !PRACTICE_HAND.includes(kindOf(id)) && !PRACTICE_THROWS.some((t) => t.k === kindOf(id))) ?? pl.hand[0];
  for (const arr of [state.wall, ...state.players.filter((x, q) => q !== p && q !== 0).map((x) => x.hand)]) {
    const i = arr.findIndex((id) => kindOf(id) === k);
    if (i < 0) continue;
    const id = arr[i];
    arr[i] = out; pl.hand[pl.hand.indexOf(out)] = id;
    return id;
  }
  return null;
}
// (before the dice are skipped: your 13, then the 14th on top of the wall, which you take as East)
function rigPractice() {
  const me = state.players[0];
  const rest = [...me.hand];
  const keep = PRACTICE_HAND.slice(0, 13).map((k) => { const i = rest.findIndex((id) => kindOf(id) === k); return { k, id: i < 0 ? null : rest.splice(i, 1)[0] }; });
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
  const k = PRACTICE_HAND[13], w = state.wall.findIndex((id) => kindOf(id) === k);
  if (w >= 0) [state.wall[0], state.wall[w]] = [state.wall[w], state.wall[0]];
  else for (const pl of state.players.slice(1)) {
    const i = pl.hand.findIndex((id) => kindOf(id) === k);
    if (i >= 0) { [pl.hand[i], state.wall[0]] = [state.wall[0], pl.hand[i]]; break; }
  }
  practice = { hand: state.handNo, told: false, step: 0 };
}
// (the call she wants you to make on the tile just thrown: the kinds to lift from your hand)
function practiceCall() {
  const t = practice && G.claimPendingFor(state, 0) && PRACTICE_THROWS[practice.step - 1];
  return t?.call && kindOf(state.lastDiscard.id) === t.k ? t.call : null;
}
// (her practice lines stay up until the next one; a quick aside, like "I wouldn't pick that one", gives way to the
// line it interrupted)
function practiceSay(text, aside = false) {
  if (!practice) return;   // (a line still on its way when practice ended)
  clearTimeout(bubbleTimer);
  if (!aside && practice) practice.line = text;
  // (one timer only: an aside's own hide timer, left running, would later hide the line after it)
  showBubble({ id: "practice", bubble: text }, 1e9);
  clearTimeout(bubbleTimer);
  if (aside) bubbleTimer = setTimeout(() => practice?.line ? practiceSay(practice.line) : hideBubble(), 4000);
}
let diceOff = null;   // (stops listening for the last button, if it's still waiting: a new ask replaces it)
const diceAsk = (say, btn = null) => {
  diceOff?.(); diceOff = null;
  const prev = diceBar;
  const out = !!(prev?.out && prev.say === say && !btn);
  diceBar = say === null ? null : { say, btn, out, held: out ? prev.held : null, enter: !!(prev?.out && !out && say) };
  document.body.classList.toggle("dice-asking", !!diceBar);
  render();
  if (btn && diceSeats === "before") { offerTourNow(); sayHelpLine(); }
  if (diceBar?.enter) setTimeout(() => { if (diceBar) diceBar.enter = false; }, 0);   // (it rises in once, not on every render)
  if (!btn) return Promise.resolve();
  return new Promise((resolve) => {
    // (the walkthrough, finished: no dice, straight to your hand and your turn)
    diceSkip = btn === "Roll the dice" ? () => { diceSkip = null; $("bar").removeEventListener("click", on); resolve("skip"); } : null;
    const on = (e) => {
      if (!e.target.closest("[data-dice-roll]")) return;
      diceSkip = null;
      if (offerOpen) { offerOpen = false; if ($("bubble").dataset.id === "offer") hideBubble(); }   // (rolled: her offer goes)
      $("bar").removeEventListener("click", on);
      if (diceSeats !== "before" || !diceBar) return resolve();
      diceBar.out = true; diceBar.held = diceBar.btn;
      $("bar").classList.add("dice-leaving");
      setTimeout(resolve, matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 220);
    };
    $("bar").addEventListener("click", on);
    diceOff = () => $("bar").removeEventListener("click", on);
    if (practiceNext && diceSkip) {   // (the walkthrough, finished from Settings: this new game is the practice hand)
      practiceNext = false;
      helpLinePending = "In every round, you need to discard a tile you don't want. If you need help picking a tile, tap me.";
      rigPractice(); diceSkip();
    }
  });
};
// (New game right after the roll) the result fades out where it is, its room kept, so the first step can rise back in
const diceFadeOut = () => {
  if (!diceBar) return;
  diceBar = { ...diceBar, out: true, held: diceBar.btn, btn: null };
  const risen = [...$("bar").querySelectorAll(".rise-in")];   // (their rise-in would hold them; let go first, so they fade)
  risen.forEach((el) => el.classList.remove("rise-in"));
  if (risen.length) void $("bar").offsetWidth;
  $("bar").classList.add("dice-leaving");
};
// (your tiles face down until the game starts, then turned over one after another, left to right)
const handFaceDown = () => { handDown = true; };
const setDiceSeats = (v) => {
  if (!$("bubble").hidden && $("bubble").dataset.id === "dice") { clearTimeout(bubbleTimer); hideBubble(); }   // (her dice line no longer fits)
  diceSeats = v; windsIn = v === "after"; try { render(); } finally { windsIn = false; } };
const flipHand = async () => {
  const tiles = [...$("hand").querySelectorAll(".tile")];
  await Promise.all(tiles.map(async (t, i) => {
    await t.animate([{ transform: "none" }, { transform: "scaleX(0)" }], { duration: 130, delay: i * 45, easing: "ease-in", fill: "forwards" }).finished;
    t.classList.remove("back");
    await t.animate([{ transform: "scaleX(0)" }, { transform: "none" }], { duration: 150, easing: "ease-out", fill: "forwards" }).finished;
  }));
  handDown = false;
  tiles.forEach((t) => t.getAnimations().forEach((a) => a.cancel()));
};
// Phones, before the coach flies from the start screen to her corner: the sheet (still out of view) is measured with
// what it will hold (the dice step's words, if that's on) and keeps that height, so she and Settings land where they stay
const sheetAhead = (asks) => {
  if (!PHONE.matches) return;
  const sheet = $("sheet"), keep = [diceBar, diceSeats];
  let h = 0;
  for (const [say, btn] of [[null, null], ...asks]) {
    diceBar = say === null ? null : { say, btn, out: false, held: null, enter: false };
    diceSeats = say === null ? null : "before";
    sheetMinH = 0; sheet.style.minHeight = "";
    render();
    h = Math.max(h, sheet.offsetHeight);
  }
  [diceBar, diceSeats] = keep;
  sheetFloor = h;
  // (her corner jumps straight there, without its slide, so the flight aims at where she'll stay)
  const corner = $("coach");
  corner.style.transition = "none";
  resetSheetHeight();
  render();
  corner.offsetHeight;
  requestAnimationFrame(() => { corner.style.transition = ""; });
};
function diceHooks() {
  return { holdBack, setDealer, diceAsk, diceFadeOut, handFaceDown, flipHand, setDiceSeats, sheetAhead, useDice: () => !!prefs.rollDealer && START !== "learn-inline" && START !== "learn",
    walkthrough: runTour };
}

/* A new game plays the shuffle-and-deal transition first (see deal-anim.js); the bots wait until it's done. */
async function newGame() {
  endPractice();   // (practice mode ends here: Start new game)
  // after the dice are rolled (New game shows then): back to "Roll the dice", the same tiles, no new deal
  if (dealing) { cancelDice(); return; }
  dealing = true;
  await dismissPane();
  epoch++;  // cancel any bot move still pending from the old game
  announce = null;
  resultClosed = false;
  resultAsked = false;
  nudge = null;
  selected = null; extra = [];
  closePane();
  render();
  await (in3d()?.deal || dealAnimation)(() => {
    state = G.createGame({ noFlowers: prefs.noFlowers, points: prefs.showScores });
    notes = [];
    history = [];
    moves = []; tookBack = 0;
    resetSheetHeight();
    render();
    save();
  }, { ...dealHooks(), ...diceHooks() });   // ("Determine dealer" on: the dice step follows the deal)
  dealing = false;
  update();
}

document.addEventListener("keydown", (e) => {
  if (e.key === " " && !e.repeat && announce && !e.target.closest?.("input, textarea, .settings")) {
    e.preventDefault(); announce = null; update(); return;
  }
  if (e.key === " " && !e.repeat && G.claimPendingFor(state, 0) && !e.target.closest?.("input, textarea, .settings")) {
    e.preventDefault();
    if (state.claim.options[0].win) mahjongOnDiscard();  // Space wins rather than passing on a winning tile
    else if (callPick.length) callPicked(); else claim({ type: "pass" });
    return;
  }
  if (e.key === "Escape") {
    if (!$("settings").hidden) { toggleSettings(false); $("settingsBtn").focus(); }
    else if (state.phase === "over" && !resultClosed && !dealing) closeResult();
    else if (pane.open) closePane();
  }
});

// The coach has no close button: a click or tap anywhere outside it (other than the coach tile or its bubble) closes it
document.addEventListener("pointerdown", (e) => {
  if (!pane.open) return;
  if (e.target.closest("#pane, #coach, #bubble")) return;
  closePane();
});

if (TEST) window.__mc = { tick, get state() { return state; }, get notes() { return notes; } };

if (window.mahjong3d) window.mahjong3d.game = () => ({ state, announce, dealing });
if (firstVisit && !AUTO) {
  // First visit: the tiles wait face down in the middle until you press "Start new game", then get dealt.
  // Phones: the bottom sheet starts fully off screen and only slides up as the tiles are dealt.
  dealing = true;
  // a coach at random on each visit: the one on the start screen is the one who takes you through the game
  chooseCoach(Math.random() < 0.5 ? "liqingzhao" : "grandma");
  const sh = $("sheet");
  sh.style.transition = "none";  // start off screen without sliding there
  // (phones only: only the phones' deal brings it back, so on a wide window it would stay away if the window is then
  // made narrow)
  if (PHONE.matches) sh.classList.add("away");
  render();
  requestAnimationFrame(() => requestAnimationFrame(() => { sh.style.transition = ""; }));
  (in3d()?.intro || introDeal)(() => render(), { ...dealHooks(), ...diceHooks(), start: START }).then(() => { dealing = false; sheetFloor = 0; document.body.classList.remove("from-landing"); update(); offerTourNow(); });
} else {
  update();
}
