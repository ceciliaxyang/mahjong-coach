/* ?tune: sliders for the Coach tile, to try her place and angle live. Not part of the game: only loaded with ?tune.
   Start screen: --lc-lean (her lean, css/style.css), --lc-face-max (how far she turns to face you) and --lc-turn
   (how far she turns about her long side), the last two in degrees, js/tiles3d.js.
   In play: --coach-dx / --coach-dy (moves her and her bubble, px), --coach-lean (her lean, css/style.css),
   --coach-tip (tipped towards you) and --coach-turn (about her long side), degrees, js/tiles3d.js.
   Set on the page and kept on this device, so a reload keeps them; Reset goes back to the game's own. */
const KEY = "coach-tuner";
const root = document.documentElement, css = getComputedStyle(root);
const own = (name, d) => { const n = parseFloat(css.getPropertyValue(name)); return isNaN(n) ? d : n; };   // (the layout's own, before the tuner sets any)
const DEFAULTS = { lean: own("--lc-lean", 0), face: 10, turn: 3, gx: own("--coach-dx", 0), gy: own("--coach-dy", 0), glean: own("--coach-lean", -5), gtip: own("--coach-tip", 0), gturn: own("--coach-turn", 0) };
const SLIDERS = [
  ["Start screen"],
  ["lean", "Tilt ↺ left · right ↻", -20, 20, 0.5, "°"],
  ["face", "Turned toward you", -45, 45, 1, "°"],
  ["turn", "Turn on her long side", -60, 60, 1, "°"],
  ["In play"],
  ["gx", "Move left · right", -120, 120, 1, "px"],
  ["gy", "Move up · down", -200, 120, 1, "px"],
  ["glean", "Tilt ↺ left · right ↻", -20, 20, 0.5, "°"],
  ["gtip", "Turned toward you", -45, 45, 1, "°"],
  ["gturn", "Turn on her long side", -60, 60, 1, "°"],
];
let v = { ...DEFAULTS };
try { Object.assign(v, JSON.parse(localStorage.getItem(KEY) || "{}")); } catch { /* none saved */ }

const panel = document.createElement("div");
panel.className = "coach-tuner";
panel.innerHTML = `<style>
  .coach-tuner { position: fixed; z-index: 99999; left: 12px; top: 12px; width: 250px; max-height: calc(100vh - 24px); overflow: auto;
    padding: 10px 14px 12px; border-radius: 14px; background: rgba(255, 255, 255, .95); box-shadow: 0 6px 24px rgba(0, 0, 0, .18);
    font: 13px/1.3 system-ui, sans-serif; color: #222; }
  .coach-tuner .top { display: flex; align-items: center; justify-content: space-between; gap: 10px; font-weight: 600; font-size: 14px; }
  .coach-tuner .fold { border: 0; background: #e6e3dc; border-radius: 8px; padding: 3px 10px; font: inherit; color: #222; }
  .coach-tuner.folded { width: auto; }
  .coach-tuner.folded .body { display: none; }
  .coach-tuner h4 { margin: 12px 0 0; font-size: 12px; text-transform: uppercase; letter-spacing: .04em; color: #888; }
  .coach-tuner label { display: block; margin: 7px 0 1px; }
  .coach-tuner label span { float: right; font-variant-numeric: tabular-nums; color: #666; }
  .coach-tuner input { width: 100%; margin: 0; }
  .coach-tuner .row { display: flex; gap: 8px; margin-top: 12px; }
  .coach-tuner .row button { flex: 1; padding: 6px; border: 0; border-radius: 8px; background: #222; color: #fff; font: inherit; }
  .coach-tuner .row button.light { background: #e6e3dc; color: #222; }
  .coach-tuner output { display: block; margin-top: 8px; color: #666; font-size: 12px; }
</style>
<div class="top">Coach tile<button class="fold">Hide</button></div>
<div class="body">${SLIDERS.map(([k, name, min, max, step]) => name === undefined ? `<h4>${k}</h4>`
  : `<label>${name} <span data-v="${k}"></span></label><input type="range" data-k="${k}" min="${min}" max="${max}" step="${step}">`).join("")}
<div class="row"><button class="light" data-act="reset">Reset</button><button data-act="copy">Copy values</button></div>
<output></output></div>`;
const out = panel.querySelector("output");
const unit = Object.fromEntries(SLIDERS.filter((s) => s.length > 1).map((s) => [s[0], s[5]]));
const text = () => `Start: tilt ${v.lean}°, toward you ${v.face}°, turn ${v.turn}° · In play: move ${v.gx}px, ${v.gy}px, tilt ${v.glean}°, toward you ${v.gtip}°, turn ${v.gturn}°`;
const apply = () => {
  root.style.setProperty("--lc-lean", `${v.lean}deg`);
  root.style.setProperty("--lc-face-max", `${v.face}`);
  root.style.setProperty("--lc-turn", `${v.turn}`);
  root.style.setProperty("--coach-dx", `${v.gx}px`);
  root.style.setProperty("--coach-dy", `${v.gy}px`);
  root.style.setProperty("--coach-lean", `${v.glean}deg`);
  root.style.setProperty("--coach-tip", `${v.gtip}`);
  root.style.setProperty("--coach-turn", `${v.gturn}`);
  try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* private browsing: not kept */ }
  out.textContent = text();
};
const label = (k) => panel.querySelector(`[data-v="${k}"]`);
const show = () => panel.querySelectorAll("input").forEach((input) => { const k = input.dataset.k; input.value = v[k]; label(k).textContent = `${v[k]}${unit[k]}`; });
panel.querySelectorAll("input").forEach((input) => input.addEventListener("input", () => {
  const k = input.dataset.k; v[k] = +input.value; label(k).textContent = `${v[k]}${unit[k]}`; apply();
}));
panel.querySelector('[data-act="reset"]').addEventListener("click", () => { v = { ...DEFAULTS }; show(); apply(); });
panel.querySelector('[data-act="copy"]').addEventListener("click", async (e) => {
  try { await navigator.clipboard.writeText(text()); e.target.textContent = "Copied"; } catch { e.target.textContent = "See below"; }
  setTimeout(() => (e.target.textContent = "Copy values"), 1200);
});
// folds to a small tab, out of the way of the table (kept folded or open on this device)
const fold = panel.querySelector(".fold");
const setFold = (f) => { panel.classList.toggle("folded", f); fold.textContent = f ? "Show" : "Hide"; try { localStorage.setItem(KEY + "-folded", f ? "1" : ""); } catch { /* not kept */ } };
fold.addEventListener("click", () => setFold(!panel.classList.contains("folded")));
try { if (localStorage.getItem(KEY + "-folded")) setFold(true); } catch { /* none saved */ }
// (taps on the panel don't reach the game under it)
for (const ev of ["click", "pointerdown", "touchstart"]) panel.addEventListener(ev, (e) => e.stopPropagation());
document.body.append(panel);
show();
apply();
