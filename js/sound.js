// Tile sounds, shared with Mahjong Setup (its js/sound.js): real recordings of tiles, mixing and dice (in sfx/), and until
// they've loaded a made-up clack (a very short burst of filtered noise plus a quick high ping, a little different each time).

let ctx = null;
let enabled = false;   // (until ui.js applies the Sound switch, which starts off)

// On a website the audio can only be started by a tap (unlock). The iPhone app lets it start at once (Capacitor allows
// sound without a tap), so the landing screen's tiles are heard there from the start.
const APP = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
export function setSoundEnabled(on, tapped = false) { enabled = on; if (on && (ctx || APP || tapped)) unlock(); }   // (tapped: turned on by a tap, which may start it)   // (turned on with a tap: that tap lets sound play at once)

// In the iPhone app, pressing a volume button means "I want to hear it" (like Instagram): its native side calls
// volumePressed (ios/App/App/SceneDelegate.swift), and from then on the sound plays as "playback", which the
// silent switch doesn't mute. Until the app is closed and opened again. (The website is never told: it stays "ambient".)
let session = "ambient";
window.volumePressed = () => {
  if (session === "playback") return false;
  session = "playback";
  try { if (navigator.audioSession) navigator.audioSession.type = session; } catch { /* (older iOS) */ }
  return true;
};

// Phones only let a page start sound during a tap, and the first clack plays later (mid-animation). So the
// audio is switched on at the first tap anywhere, with a silent blip. On iPhone it plays as "ambient" sound: quiet
// when the phone's ring/silent switch is on silent, and mixed in with any music rather than stopping it. The
// in-game Sound switch turns it off altogether.
// (An iPhone keeps audio that was started before any tap muted for good, so it's only started here, from a tap.)
function unlock() {
  if (!enabled) return;
  try {
    if (navigator.audioSession) navigator.audioSession.type = session;
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state !== "running") ctx.resume().catch(() => {});
    const b = ctx.createBuffer(1, 1, ctx.sampleRate);
    const src = ctx.createBufferSource();
    src.buffer = b; src.connect(ctx.destination); src.start(0);
    loadAll();
  } catch { /* no audio on this device */ }
  if (ctx && ctx.state === "running") ["touchend", "click", "keydown"].forEach((e) => removeEventListener(e, unlock, true));
}
const listen = () => ["touchend", "click", "keydown"].forEach((e) => addEventListener(e, unlock, true));
listen();
// back from the background (or a call): the phone may have stopped the audio, so the next tap starts it again
document.addEventListener("visibilitychange", () => { if (!document.hidden && ctx && ctx.state !== "running") listen(); });

function audio() {
  if (!enabled || !ctx) return null;   // (not until the first tap)
  try {
    if (ctx.state !== "running") ctx.resume().catch(() => {});   // (suspended, or interrupted by a call or the phone sleeping)
    return ctx;
  } catch { return null; }
}

let noise = null;
function noiseBuffer(a) {
  if (noise) return noise;
  noise = a.createBuffer(1, Math.floor(a.sampleRate * 0.05), a.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
  return noise;
}

/* The made-up clack: one tile knocking another, `at` seconds from now, `vol` 0–1. */
function synth(at = 0, vol = 0.5) {
  const a = audio();
  if (!a) return;
  played++;
  const t = a.currentTime + at;
  const out = a.createGain();
  out.gain.value = vol * 0.35;
  out.connect(a.destination);

  const knock = a.createBufferSource();
  knock.buffer = noiseBuffer(a);
  knock.playbackRate.value = 0.8 + Math.random() * 0.5;
  const band = a.createBiquadFilter();
  band.type = "bandpass";
  band.frequency.value = 2200 + Math.random() * 1600;
  band.Q.value = 3;
  knock.connect(band).connect(out);
  knock.start(t);

  const ping = a.createOscillator();
  ping.type = "triangle";
  ping.frequency.value = 2600 + Math.random() * 1400;
  const pg = a.createGain();
  pg.gain.setValueAtTime(0.25, t);
  pg.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
  ping.connect(pg).connect(out);
  ping.start(t);
  ping.stop(t + 0.05);
}

/* One tile set down, `at` seconds from now, `vol` 0–1: a real recording once they've loaded. */
export function clack(at = 0, vol = 0.5) {
  if (!audio()) return;
  if (!bufs[TILES[0]]) return synth(at, vol);
  if (at > 0) setTimeout(() => tile(vol), at * 1000); else tile(vol);
}

/* The rattle of many tiles being mixed: `count` clacks of the real mixing spread over `seconds`, louder in the middle
   (no more than about 14 a second, as fast as real hands mix). */
export function shuffleRattle(seconds = 1, count = 40) {
  if (!audio()) return;
  const real = !!bufs[MIX], n = real ? Math.max(1, Math.min(count, Math.round(seconds * 14))) : count;
  for (let i = 0; i < n; i++) {
    const p = real ? (i + Math.random()) / n : Math.random(), v = 0.25 + Math.sin(p * Math.PI) * 0.45 * (real ? 0.5 + Math.random() * 0.5 : Math.random());
    if (real) setTimeout(() => rub(Math.min(0.8, v * 1.3)), p * seconds * 1000); else synth(p * seconds, v);
  }
}

/* ── Real recordings (T-STUDIO's mahjong sound pack: commercial use allowed, the files themselves not to be passed on) ──
   tile(): one tile set down. die(): one knock of a die, cut from recordings of real dice. rub(): one clack of the tiles being mixed, cut from a recording of real mixing, so the
   mixing can be played as fast or as slow as the tiles on screen are moving (each call is one clack). */
let base = "sfx/";
export function setSoundFiles(path) { base = path; }
const TILES = ["mahjong_tile_1", "mahjong_tile_2", "mahjong_tile_3", "mahjong_tile_4"], MIX = "shuffle_the_mahjong_tiles", DICE = ["roll_two_dice_1", "roll_two_dice_2", "roll_two_dice_3"],
  FEW = ["place_mahjong_tiles_A_few_tiles_1", "place_mahjong_tiles_A_few_tiles_2"];
const bufs = {}, asked = {};
function loadAll() {
  const a = audio(); if (!a) return;
  for (const name of [...TILES, MIX, ...DICE, ...FEW]) {
    if (asked[name]) continue;
    asked[name] = true;
    fetch(base + name + ".mp3").then((r) => r.arrayBuffer()).then((b) => new Promise((ok, no) => a.decodeAudioData(b, ok, no))).then((buf) => {
      const d = buf.getChannelData(0); let i = 0; while (i < d.length && Math.abs(d[i]) < 0.02) i++;
      buf.lead = Math.max(0, i / buf.sampleRate - 0.005);   // (its quiet start, skipped)
      if (name === MIX || DICE.includes(name) || FEW.includes(name)) buf.clacks = clacksIn(buf);
      bufs[name] = buf;
    }).catch(() => { asked[name] = false; });
  }
}
// where each clack starts in a recording: a sudden jump in loudness (5 ms at a time)
function clacksIn(buf) {
  const d = buf.getChannelData(0), hop = Math.floor(buf.sampleRate * 0.005), env = [], on = [];
  for (let i = 0; i + hop <= d.length; i += hop) { let m = 0; for (let j = i; j < i + hop; j++) { const x = Math.abs(d[j]); if (x > m) m = x; } env.push(m); }
  for (let k = 2, last = -9; k < env.length; k++) if (env[k] > 0.04 && env[k] > (env[k - 1] + env[k - 2]) * 0.8 && k - last >= 5) { on.push(k * hop / buf.sampleRate); last = k; }
  return on.map((t, i) => [Math.max(0, t - 0.003), Math.min(0.16, (on[i + 1] || buf.duration) - t + 0.06)]);   // (from, how long)
}
let played = 0;
function play(buf, from, len, vol, rate = 1) {
  const a = audio(); if (!a || !buf) return;
  played++;
  const t = a.currentTime + 0.005, s = a.createBufferSource(), g = a.createGain();
  s.buffer = buf; s.playbackRate.value = rate;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.002);
  if (len) { g.gain.setValueAtTime(vol, t + Math.max(0.004, len - 0.03)); g.gain.linearRampToValueAtTime(0, t + len); }
  s.connect(g).connect(a.destination); s.start(t, from, len ? len + 0.01 : undefined);
}
/* A tile set down. Never quite the same twice: one of the four single-tile recordings or one of the clacks cut from
   the recordings of a few tiles being put down, not the one just played, each a little higher or
   lower and louder or softer */
let lastTile = "";
export function tile(vol = 0.5) {
  const pool = [];
  for (const n of TILES) if (bufs[n]) pool.push([n, bufs[n], bufs[n].lead, 0]);
  for (const n of FEW) if (bufs[n]) bufs[n].clacks.forEach(([from, len], i) => pool.push([n + i, bufs[n], from, len]));
  if (!pool.length) return synth(0, vol);   // (until the recordings have loaded)
  let pick = pool[Math.floor(Math.random() * pool.length)];
  if (pick[0] === lastTile && pool.length > 1) pick = pool[(pool.indexOf(pick) + 1) % pool.length];
  lastTile = pick[0];
  play(pick[1], pick[2], pick[3], vol * (0.85 + Math.random() * 0.3), 0.9 + Math.random() * 0.2);
}
export function rub(vol = 0.5) {
  const buf = bufs[MIX]; if (!buf || !buf.clacks.length) return;
  const [from, len] = buf.clacks[Math.floor(Math.random() * buf.clacks.length)];
  play(buf, from, len, vol, 0.95 + Math.random() * 0.1);
}
export function die(vol = 0.5) {
  const buf = bufs[DICE[Math.floor(Math.random() * DICE.length)]];
  if (!buf || !buf.clacks.length) return tile(vol * 0.7);
  const [from, len] = buf.clacks[Math.floor(Math.random() * buf.clacks.length)];
  play(buf, from, len, vol, 0.95 + Math.random() * 0.1);
}


/* ── The big moments in play: your pung/chow/kong and your Mahjong ──
   Each has a few versions to compare (sounds.html); ui.js plays the chosen one. All from the real recordings: SET is
   a few tiles laid down in a little cluster (about a second), SLAM is several tiles put down at once, firmly. */
const SET = FEW[1], SLAM = FEW[0];
// one recording from `from` seconds (its quiet start skipped by default), `len` seconds long (whole if 0) with a fade
// out of `fade`, `at` seconds from now
function rec(name, { vol = 0.7, rate = 1, from = null, len = 0, fade = 0.03, at = 0 } = {}) {
  const buf = bufs[name];
  if (!buf) return false;
  const go = () => {
    const a = audio(); if (!a) return;
    played++;
    const t = a.currentTime + 0.005, s = a.createBufferSource(), g = a.createGain();
    s.buffer = buf; s.playbackRate.value = rate;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.003);
    if (len) { g.gain.setValueAtTime(vol, t + Math.max(0.004, len - fade)); g.gain.linearRampToValueAtTime(0, t + len); }
    s.connect(g).connect(a.destination); s.start(t, from ?? buf.lead, len ? len + 0.01 : undefined);
  };
  if (at > 0) setTimeout(go, at * 1000); else go();
  return true;
}
export const CALL_SOUNDS = {
  clacks: { name: "Three clacks (now)", play: () => [0, 0.07, 0.15].forEach((t, i) => clack(t, 0.42 - i * 0.05)) },
  set: { name: "Set laid down", play: () => rec(SET, { vol: 0.85 }) || clack(0, 0.5) },
  slam: { name: "Slam", play: () => rec(SLAM, { vol: 0.95 }) || clack(0, 0.6) },
  slamset: { name: "Slam, then the set settles", play: () => (rec(SLAM, { vol: 0.95 }) && rec(SET, { vol: 0.45, rate: 1.1, at: 0.12 })) || clack(0, 0.6) },
  low: { name: "Deep slam", play: () => rec(SLAM, { vol: 1, rate: 0.82 }) || clack(0, 0.6) },
};
export const WIN_SOUNDS = {
  rattle: { name: "Tile and a short rattle (now)", play: () => { clack(0, 0.6); setTimeout(() => shuffleRattle(0.55, 8), 90); } },
  reveal: { name: "Hand laid down, then a slam", play: () => (rec(SET, { vol: 0.8 }) && rec(SLAM, { vol: 1, at: 0.42 })) || clack(0, 0.6) },
  pushed: { name: "Slam, then the tiles pushed in", play: () => (rec(SLAM, { vol: 1 }) && rec(MIX, { vol: 0.75, from: 2.2, len: 1.3, fade: 0.5, at: 0.18 })) || clack(0, 0.6) },
  big: { name: "Deep slam, set, and a long rattle", play: () => (rec(SLAM, { vol: 1, rate: 0.85 }) && rec(SET, { vol: 0.5, at: 0.2 }) && rec(MIX, { vol: 0.6, from: 4.8, len: 1.8, fade: 0.9, at: 0.45 })) || clack(0, 0.6) },
};
