/* ?3d&style: a panel for trying tile looks on a table in play (not part of the game: js/tiles3d.js loads it only
   when asked). Pick a material and a height, or fine-tune any setting; what you choose is kept in this browser
   (Reset goes back to the game's own look) and Copy puts the settings on the clipboard, to send on. */
const SAVE = "mahjong-coach:tile-style";
// a few more looks to try, on top of the material's own (js/tile-look3d.js)
const MORE = {
  ivory: { name: "Ivory", face: "#f6eeda", deep: "#0b4d36", back: "#1f8a5e", trans: .12, texture: .5, shine: .45, carve: .8, warm: .6, cloud: .3, grain: 0, frost: 0, pearl: 0 },
  blue:  { name: "Blue acrylic", face: "#fbfcfd", deep: "#123f7a", back: "#3f8fe0", trans: .5, texture: .4, shine: .8, carve: .5, warm: .4, cloud: .3, grain: 0, frost: 0, pearl: 0 },
  rose:  { name: "Rose acrylic", face: "#fffaf8", deep: "#a03a5e", back: "#f08aa8", trans: .5, texture: .4, shine: .8, carve: .5, warm: .55, cloud: .3, grain: 0, frost: 0, pearl: 0 },
  black: { name: "Black back", face: "#f8f6f0", deep: "#101112", back: "#34373a", trans: .1, texture: .4, shine: .7, carve: .7, warm: .5, cloud: 0, grain: 0, frost: 0, pearl: 0 },
};
const HEIGHTS = [["Slim", .45], ["Current", .66], ["Tall", .8], ["Chunky", .95]];
const SLIDERS = [
  ["tall", "Height", .3, 1.1], ["trans", "See-through", 0, 1], ["shine", "Shine", 0, 1], ["carve", "Carving", 0, 1],
  ["warm", "Cool to warm", 0, 1], ["texture", "Texture", 0, 1], ["cloud", "Cloudiness", 0, 1], ["tilt", "View angle", 0, 30],
];
const COLOURS = [["face", "Front"], ["back", "Back"], ["deep", "Back edge"]];

export function panel({ LOOKS, now, apply }) {
  const looks = { ...LOOKS, ...MORE };
  let o = { ...now };
  try { const s = JSON.parse(localStorage.getItem(SAVE)); if (s && s.face) o = { ...now, ...s }; } catch { /* the game's own look */ }

  const css = document.createElement("style");
  css.textContent = `
    .ts { position: fixed; left: 8px; right: 8px; top: calc(8px + env(safe-area-inset-top)); z-index: 900; max-width: 420px; margin: 0 auto;
      font: 500 13px/1.3 -apple-system, system-ui, sans-serif; color: #1d2a24; background: rgba(255, 255, 252, .94); border-radius: 14px;
      box-shadow: 0 6px 24px rgba(0, 0, 0, .22), 0 0 0 1px rgba(0, 0, 0, .06); -webkit-backdrop-filter: blur(10px); backdrop-filter: blur(10px); }
    .ts.low { top: auto; bottom: calc(8px + env(safe-area-inset-bottom)); }
    .ts.shut { left: 50%; right: auto; transform: translateX(-50%); max-width: none; margin: 0; }   /* (clear of the corners' buttons and compass) */
    .ts.shut .ts-top { padding: 4px; }
    .ts.shut .ts-body, .ts.shut .ts-move { display: none; }
    .ts-top { display: flex; align-items: center; gap: 6px; padding: 6px 6px 6px 12px; }
    .ts-top b { flex: 1; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .ts button { font: inherit; color: inherit; border: 0; border-radius: 999px; padding: 6px 11px; background: #e9ece4; cursor: pointer; white-space: nowrap; }
    .ts button[aria-pressed="true"] { background: #1f8a5e; color: #fff; }
    .ts-body { padding: 0 10px 10px; max-height: min(46vh, 380px); overflow-y: auto; overscroll-behavior: contain; }
    .ts-row { display: flex; gap: 6px; overflow-x: auto; padding: 2px 0 8px; scrollbar-width: none; }
    .ts-row::-webkit-scrollbar { display: none; }
    .ts h4 { margin: 4px 0 4px; font-size: 11px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; color: #6b766f; }
    .ts label { display: grid; grid-template-columns: 96px 1fr 38px; align-items: center; gap: 8px; padding: 3px 0; }
    .ts label output { text-align: right; font-variant-numeric: tabular-nums; color: #6b766f; }
    .ts input[type=range] { width: 100%; accent-color: #1f8a5e; margin: 0; }
    .ts-cols { display: flex; gap: 14px; padding: 6px 0 2px; }
    .ts-cols label { display: flex; gap: 6px; }
    .ts input[type=color] { width: 34px; height: 26px; padding: 0; border: 1px solid rgba(0, 0, 0, .15); border-radius: 6px; background: none; }
    .ts details summary { cursor: pointer; padding: 6px 0; font-weight: 700; }
    .ts-end { display: flex; gap: 6px; padding-top: 8px; align-items: center; }
    .ts-end span { color: #6b766f; font-size: 12px; }
  `;
  document.head.append(css);

  const el = document.createElement("div"); el.className = "ts";
  const chip = (text, on) => `<button type="button" aria-pressed="${on}">${text}</button>`;
  el.innerHTML = `
    <div class="ts-top"><b>Tile style</b><button type="button" class="ts-move">Move</button><button type="button" class="ts-hide">Hide</button></div>
    <div class="ts-body">
      <h4>Material</h4><div class="ts-row ts-looks">${Object.entries(looks).map(([k, l]) => `<button type="button" data-k="${k}" aria-pressed="false">${l.name}</button>`).join("")}</div>
      <h4>Height</h4><div class="ts-row ts-tall">${HEIGHTS.map(([n, v]) => `<button type="button" data-v="${v}" aria-pressed="false">${n}</button>`).join("")}</div>
      <details><summary>Fine-tune</summary>
        ${SLIDERS.map(([k, n, a, b]) => `<label>${n}<input type="range" data-k="${k}" min="${a}" max="${b}" step="${k === "tilt" ? 1 : .01}"><output></output></label>`).join("")}
        <div class="ts-cols">${COLOURS.map(([k, n]) => `<label><input type="color" data-k="${k}">${n}</label>`).join("")}</div>
      </details>
      <div class="ts-end"><button type="button" class="ts-reset">Reset</button><button type="button" class="ts-copy">Copy settings</button><span></span></div>
    </div>`;
  document.body.append(el);
  const $$ = (s) => [...el.querySelectorAll(s)], note = el.querySelector(".ts-end span");
  const KEYS = ["face", "deep", "back", "trans", "texture", "shine", "carve", "warm", "cloud", "grain", "frost", "pearl"];
  const same = (l) => KEYS.every((k) => l[k] === o[k]);

  function show(save = true) {
    apply(o);
    $$(".ts-looks button").forEach((b) => b.setAttribute("aria-pressed", same(looks[b.dataset.k])));
    $$(".ts-tall button").forEach((b) => b.setAttribute("aria-pressed", Math.abs(+b.dataset.v - o.tall) < .005));
    $$("input[type=range]").forEach((i) => { i.value = o[i.dataset.k]; i.nextElementSibling.textContent = i.dataset.k === "tilt" ? `${o.tilt}°` : Math.round(o[i.dataset.k] * 100); });
    $$("input[type=color]").forEach((i) => { i.value = o[i.dataset.k]; });
    note.textContent = "";
    if (save) try { localStorage.setItem(SAVE, JSON.stringify(o)); } catch { /* storage unavailable */ }
  }
  el.addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.k) { o = { ...o, ...looks[b.dataset.k] }; show(); }
    else if (b.dataset.v) { o.tall = +b.dataset.v; show(); }
    else if (b.matches(".ts-move")) el.classList.toggle("low");
    else if (b.matches(".ts-hide")) { b.textContent = el.classList.toggle("shut") ? "Tile style" : "Hide"; el.querySelector("b").hidden = el.classList.contains("shut"); }
    else if (b.matches(".ts-reset")) { o = { ...now }; show(false); try { localStorage.removeItem(SAVE); } catch { /* storage unavailable */ } }
    else if (b.matches(".ts-copy")) {
      const { name, ...rest } = o, text = JSON.stringify(rest);
      (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => { note.textContent = "Copied"; }, () => { prompt("Tile settings", text); });
    }
  });
  el.addEventListener("input", (e) => {
    const i = e.target; if (!i.dataset.k) return;
    o[i.dataset.k] = i.type === "color" ? i.value : +i.value; show();
  });
  show(false);
}
