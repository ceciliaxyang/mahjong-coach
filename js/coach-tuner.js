/* ?tune: sliders for the start screen's Coach tile, to try her angle live. They set --lc-lean (her lean left or
   right, css/style.css) and --lc-face-max (how far she turns to face you, in degrees, js/tiles3d.js) and --lc-turn (how far she turns about her
   long side, in degrees, js/tiles3d.js) on the page, and
   are kept between visits on this device so a reload keeps them. Not part of the game: only loaded with ?tune. */
const KEY = "coach-tuner";
const DEFAULTS = { lean: 0, face: 19, turn: 3 };
const root = document.documentElement;
let v = { ...DEFAULTS };
try { Object.assign(v, JSON.parse(localStorage.getItem(KEY) || "{}")); } catch { /* none saved */ }

const apply = () => {
  root.style.setProperty("--lc-lean", `${v.lean}deg`);
  root.style.setProperty("--lc-face-max", `${v.face}`);
  root.style.setProperty("--lc-turn", `${v.turn}`);
  try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* private browsing: not kept */ }
  out.textContent = `Tilt ${v.lean}° · Toward you ${v.face}° · Turn ${v.turn}°`;
};

const panel = document.createElement("div");
panel.className = "coach-tuner";
panel.innerHTML = `<style>
  .coach-tuner { position: fixed; z-index: 99999; left: 12px; top: 12px; width: 240px; padding: 12px 14px; border-radius: 14px;
    background: rgba(255, 255, 255, .94); box-shadow: 0 6px 24px rgba(0, 0, 0, .18); font: 13px/1.3 system-ui, sans-serif; color: #222; }
  .coach-tuner b { display: block; margin-bottom: 8px; font-size: 14px; }
  .coach-tuner label { display: block; margin: 8px 0 2px; }
  .coach-tuner label span { float: right; font-variant-numeric: tabular-nums; color: #666; }
  .coach-tuner input { width: 100%; }
  .coach-tuner .row { display: flex; gap: 8px; margin-top: 10px; }
  .coach-tuner button { flex: 1; padding: 6px; border: 0; border-radius: 8px; background: #222; color: #fff; font: inherit; }
  .coach-tuner button.light { background: #e6e3dc; color: #222; }
  .coach-tuner output { display: block; margin-top: 8px; color: #666; font-size: 12px; }
</style>
<b>Coach tile angle</b>
<label>Tilt ↺ left · right ↻ <span data-v="lean"></span></label>
<input type="range" data-k="lean" min="-20" max="20" step="0.5">
<label>Turned toward you <span data-v="face"></span></label>
<input type="range" data-k="face" min="0" max="45" step="1">
<label>Turn on her long side <span data-v="turn"></span></label>
<input type="range" data-k="turn" min="-60" max="60" step="1">
<div class="row"><button class="light" data-act="reset">Reset</button><button data-act="copy">Copy values</button></div>
<output></output>`;
const out = panel.querySelector("output");
for (const input of panel.querySelectorAll("input")) {
  const k = input.dataset.k, label = panel.querySelector(`[data-v="${k}"]`);
  const show = () => { input.value = v[k]; label.textContent = `${v[k]}°`; };
  show();
  input.addEventListener("input", () => { v[k] = +input.value; label.textContent = `${v[k]}°`; apply(); });
  panel.addEventListener("tuner-reset", show);
}
panel.querySelector('[data-act="reset"]').addEventListener("click", () => { v = { ...DEFAULTS }; panel.dispatchEvent(new Event("tuner-reset")); apply(); });
panel.querySelector('[data-act="copy"]').addEventListener("click", async (e) => {
  try { await navigator.clipboard.writeText(out.textContent); e.target.textContent = "Copied"; } catch { e.target.textContent = "See below"; }
  setTimeout(() => (e.target.textContent = "Copy values"), 1200);
});
// (taps on the panel don't reach the start screen under it)
for (const ev of ["click", "pointerdown", "touchstart"]) panel.addEventListener(ev, (e) => e.stopPropagation());
document.body.append(panel);
apply();
