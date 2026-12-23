/* ("ask", a start screen to try on the preview: ?start=ask) A pretend game at a real table, seen from a chair: a
   tilted table with the walls two high, the others' hands standing with their backs to you, and your hand standing in
   front. It plays a 21-second loop on its own, drawn in its own way (CSS 3D, not the game's own tiles), so it looks
   unlike the real game that follows. With 3D on (as it is unless ?no3d), the same table is drawn with the game's own
   solid tiles instead (js/start-table3d.js), and this page's drawn tiles are only kept for when 3D can't start. The Coach sits by your hand and stays quiet unless she's asked: you draw,
   hesitate between two tiles, a small dot comes up on her tile, you tap her, and she only says she can help. Then a
   whole round goes by with her saying nothing. Start new game ends it (js/deal-anim.js deals the real game). */
import { faceSvg } from "./tiles.js";
import { otherCoach } from "./coach-art.js";
import { say } from "./coach.js";
import { table3d } from "./start-table3d.js";

const T = 21;   // seconds, one loop

// tiles: a stack of rounded layers (so the corners stay round from every side), a thin jade-green back under an ivory
// body with a white face; face-down tiles show their cloudy jade back
const CSS = `@property --so{syntax:"<number>";inherits:true;initial-value:1}
.st-gl{position:fixed;left:0;top:0;pointer-events:none}
.st-stage{position:absolute;left:0;top:0;width:390px;height:320px;transform-origin:0 0}
.st-her{position:absolute;left:0;top:0;width:390px;height:110px;transform-origin:0 0}
.st-wide .st-her{left:auto;top:auto;right:max(26px, env(safe-area-inset-right));bottom:calc(24px + env(safe-area-inset-bottom));transform-origin:100% 100%}
.st-wide .st-plane{display:none}
.st-wide .st-bub{left:auto!important;right:6px!important;bottom:118px!important;width:220px;transform-origin:90% 100%!important}
.st-p,.st-p *{transform-style:preserve-3d}
.st-a{position:absolute;left:0;top:0}
.st-t{position:relative;width:var(--w);height:var(--h)}
.st-t>i{position:absolute;inset:0;display:block;border-radius:calc(var(--w) * .17);opacity:var(--so)}
.st-t>.g{background:#1d6d47}
.st-t>.g.e{background:radial-gradient(ellipse 60% 45% at 30% 28%,rgba(255,255,255,.16),transparent 70%),radial-gradient(ellipse 55% 40% at 72% 75%,rgba(0,0,0,.18),transparent 70%),radial-gradient(ellipse 40% 30% at 65% 30%,rgba(140,220,170,.18),transparent 70%),linear-gradient(155deg,#33956a,#1d6d47)}
.st-t>.v{background:#e9e6dc}
.st-t>.f{overflow:hidden;background:linear-gradient(160deg,#fff 30%,#f1efe7);box-shadow:inset 0 0 0 1px rgba(0,0,0,.05),inset 0 -2px 3px rgba(0,0,0,.05)}
.st-t>.f svg{display:block;width:100%;height:100%}
.st-t>.f img{position:absolute;width:170%;left:-35%;top:-23.33%}
.st-t>.s{box-shadow:0 1px 6px 1px rgba(40,30,10,.28)}
.st-bub{position:absolute;margin:0;padding:12px 15px;border-radius:18px 18px 6px 18px;background:#fff;color:#222;font-size:15px;line-height:21px;font-weight:500;box-shadow:0 6px 18px rgba(0,0,0,.1)}
.st-bob{animation:st-bob 3.2s ease-in-out infinite}
@keyframes st-bob{50%{transform:translateY(-4px)}}
.st-dot{position:absolute;right:-5px;top:-5px;width:14px;height:14px;border-radius:50%;background:#f2b632;box-shadow:0 0 0 3px #f2efe8}
.st-tap{position:absolute;left:50%;top:55%;width:44px;height:44px;margin:-22px;border-radius:50%;border:2px solid rgba(20,20,20,.55);background:rgba(20,20,20,.3)}
@media (prefers-reduced-motion: reduce){.st-stage,.st-stage *{animation:none!important}}`;

// (n layers through its thickness: close enough that no gap shows between them, even with the table drawn big)
function tile(w, inner, { h = w * 4 / 3, d = w * 0.6, n = Math.max(6, Math.round(d / 0.8)), shadow = false } = {}) {
  const down = inner == null, L = [];
  for (let i = 0; i < n; i++) {
    const frac = i / (n - 1);
    // face up: green at the bottom 40%, ivory above, the face on top. Face down: the reverse, jade on top
    let cls = down ? (frac < 0.6 ? "v" : "g") : (frac < 0.4 ? "g" : "v");
    if (i === n - 1) cls = down ? "g e" : "f";
    if (i === 0 && shadow) cls += " s";
    L.push(`<i class="${cls}" style="transform:translateZ(${(frac * d).toFixed(1)}px)">${i === n - 1 && !down ? inner : ""}</i>`);
  }
  return `<div class="st-t" style="--w:${w}px;--h:${h.toFixed(1)}px">${L.join("")}</div>`;
}
const tileK = (k, w, o) => tile(w, faceSvg(k), o);

function build() {
  const kfs = [];
  let kn = 0;
  // an animation from a list of [time, css] points, looping every T seconds
  const anim = (points) => {
    const name = `st-q${++kn}`, pts = points.slice().sort((a, b) => a[0] - b[0]);
    if (pts[0][0] > 0) pts.unshift([0, pts[0][1]]);
    if (pts.at(-1)[0] < T) pts.push([T, pts[0][1]]);
    kfs.push(`@keyframes ${name}{${pts.map(([t, c]) => `${(t / T * 100).toFixed(2)}%{${c};animation-timing-function:cubic-bezier(.4,0,.2,1)}`).join("")}}`);
    return `animation:${name} ${T}s infinite both`;
  };
  // a tile's moves: [time it arrives, transform, opacity, how long the move takes]
  const moves = (steps, d = 0.6) => {
    const pts = [];
    let prev = steps[0];
    pts.push([0, `transform:${prev[1]};--so:${prev[2]}`]);
    for (const s of steps.slice(1)) {
      const dd = s[3] ?? d;
      pts.push([Math.max(0, s[0] - dd), `transform:${prev[1]};--so:${prev[2]}`]);
      pts.push([s[0], `transform:${s[1]};--so:${s[2]}`]);
      prev = s;
    }
    return anim(pts);
  };
  const window2 = (a, b, on, off) => anim([[0, off], [a - 0.3, off], [a, on], [b, on], [b + 0.4, off]]);

  const P = 360, W = 20, H = W * 4 / 3, D = W * 0.6;
  const at = (x, y, z = 0, rz = 0) => `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,${z}px) rotateZ(${rz}deg)`;
  const els = [];
  const stand = (inner, tilt = -80) => `<div style="transform-origin:50% 100%;transform:translateY(${-H}px) rotateX(${tilt}deg)">${inner}</div>`;
  // the others' hands, faces to them (you see their green backs)
  for (let i = 0; i < 13; i++) {
    els.push(`<div class="st-a" style="transform:${at(P / 2 + (i - 6.5) * (W + 1) + W, 20, 0, 180)}">${stand(tileK(1, W))}</div>`);
    els.push(`<div class="st-a" style="transform:${at(22, 62 + i * (W + 1), 0, 90)}">${stand(tileK(1, W))}</div>`);
    els.push(`<div class="st-a" style="transform:${at(P - 22, 62 + i * (W + 1) + W, 0, -90)}">${stand(tileK(1, W))}</div>`);
  }
  // the walls, two high, face down
  for (let i = 0; i < 8; i++) for (const z of [0, D]) {
    const s = (j) => P / 2 + (j - 4) * (W + 1);
    const t = tile(W, null, { shadow: z === 0 });
    els.push(`<div class="st-a" style="transform:${at(s(i), 72, z)}">${t}</div>`);
    els.push(`<div class="st-a" style="transform:${at(s(i), P - 72 - H, z)}">${t}</div>`);
    els.push(`<div class="st-a" style="transform:${at(62, s(i) + 2, z, 90)}">${t}</div>`);
    els.push(`<div class="st-a" style="transform:${at(P - 62 - H + W, s(i) + 2, z, 90)}">${t}</div>`);
  }
  // throws: each flies from its player and lands in front of them, face up, and stays until the loop starts again
  const DW = 24, mid = P / 2;
  const discard = (k, [x, y], rz, [fx, fy], t) => {
    els.push(`<div class="st-a" style="${moves([[0, at(fx, fy, 50, rz), 0], [t, at(fx, fy, 50, rz), 1, 0.15], [t + 0.7, at(x, y, 0, rz), 1, 0.7], [T - 0.7, at(x, y, 0, rz), 0, 0.5]])}">${tileK(k, DW, { shadow: true })}</div>`);
  };
  // round one: the three of them throw; you draw, wonder, ask her; round two: they throw, you draw and throw, she says nothing
  discard(27, [mid + 52, mid - 30], 90, [P - 30, mid], 1.4);         // right: East wind
  discard(31, [mid - 20, mid - 58], 180, [mid, 30], 2.8);            // across: Red dragon
  discard(9, [mid - 70, mid - 10], -90, [30, mid], 4.2);             // left: 1 Circle
  discard(30, [mid - 30, mid + 30], 0, [mid + 120, P - 20], 12.0);   // yours: the North wind
  discard(16, [mid + 52, mid + 2], 90, [P - 30, mid], 13.6);         // right: 8 Circles
  discard(28, [mid + 8, mid - 58], 180, [mid, 30], 14.8);            // across: South wind
  discard(20, [mid - 70, mid + 18], -90, [30, mid], 16.0);           // left: 3 Bamboo
  discard(0, [mid - 2, mid + 30], 0, [P - 10, P - 20], 18.2);        // yours: the 1 Character you drew, straight away

  const HAND = [1, 2, 3, 10, 11, 12, 13, 13, 24, 25, 31, 31, 30];
  const HW = 22, hx = (s) => 14 + s * (HW + 1), HY = P - 6;
  const hand = [];
  const handTile = (inner, steps) => hand.push(`<div class="st-a" style="${moves(steps)}">${stand(inner, -64)}</div>`);
  const still = (s) => [[0, at(hx(s), HY), 1], [T - 0.7, at(hx(s), HY), 0, 0.5]];
  HAND.forEach((k, i) => {
    if (i <= 8) return handTile(tileK(k, HW), still(i));
    // the 8 Bamboo: you think about it
    if (i === 9) return handTile(tileK(k, HW), [[0, at(hx(9), HY), 1], [6.9, at(hx(9), HY - 12), 1, 0.3], [7.6, at(hx(9), HY), 1, 0.3], [T - 0.7, at(hx(9), HY), 0, 0.5]]);
    if (i === 10 || i === 11) return handTile(tileK(k, HW), [[0, at(hx(i), HY), 1], [12.6, at(hx(i + 1), HY), 1, 0.5], [T - 0.7, at(hx(i + 1), HY), 0, 0.5]]);
    // the North wind: you think about it too, then (once you've asked her) you pick it and it goes
    handTile(tileK(k, HW), [[0, at(hx(12), HY), 1], [8.0, at(hx(12), HY - 12), 1, 0.3], [8.7, at(hx(12), HY), 1, 0.3], [11.2, at(hx(12), HY - 14), 1, 0.4], [12.0, at(hx(12), HY - 40, 40), 0, 0.4], [T - 0.7, at(hx(12), HY - 40, 40), 0, 0.1]]);
  });
  // your draws: the 9 Bamboo at 5.6 (it slots in at 12.6); the 1 Character at 17.4, thrown at 18.2
  handTile(tileK(26, HW), [[0, at(hx(13) + 6, HY - 60, 30), 0], [5.6, at(hx(13) + 6, HY), 1, 0.6], [12.6, at(hx(10), HY), 1, 0.5], [T - 0.7, at(hx(10), HY), 0, 0.5]]);
  handTile(tileK(0, HW), [[0, at(hx(13) + 6, HY - 60, 30), 0], [17.0, at(hx(13) + 6, HY - 60, 30), 0, 0.1], [17.5, at(hx(13) + 6, HY), 1, 0.5], [18.2, at(hx(13) + 6, HY - 40, 40), 0, 0.4]]);

  const scene = `<div class="st-p" style="position:absolute;left:15px;top:12px;width:${P}px;height:${P}px;transform:translateY(-22px) scale(.8) perspective(520px) rotateX(48deg)">
<div class="st-a st-plane" style="width:${P}px;height:${P}px;border-radius:14px;background:#e9e5da"></div>
${els.join("")}${hand.join("")}
</div>`;
  // her: resting all along; a small dot when she has a thought (6.8); your tap (8.9); her answer (9.3 to 12.0)
  const ASK = [9.3, 12.0];
  const fig = `img/${otherCoach() === "grandma" ? "li-qingzhao" : "grandma"}/fig.png`;
  const her = tile(60, `<img src="${fig}" alt="">`, { h: 90, d: 24, n: 16 });
  const line = say("Not sure which tile to throw? I can help with that.", "Stuck, dear? Grandma can help you pick.");
  const coachTile = `<div class="st-p" style="transform:perspective(700px) rotateX(12deg) rotateY(-22deg)">${her}</div>`;
  const herHtml = `<p class="st-bub" style="left:20px;right:100px;bottom:34px;transform-origin:85% 100%;${window2(ASK[0], ASK[1], "opacity:1;transform:none", "opacity:0;transform:scale(.7)")}">${line}</p>
<div style="position:absolute;right:20px;bottom:6px;${window2(ASK[0], ASK[1], "transform:translateY(-10px) scale(1.06)", "transform:none")}">
<div class="st-bob"><div class="st-coach" style="width:60px;height:90px"></div></div>
<span class="st-dot" style="${anim([[0, "opacity:0;transform:scale(0)"], [6.4, "opacity:0;transform:scale(0)"], [6.8, "opacity:1;transform:scale(1)"], [8.9, "opacity:1;transform:scale(1)"], [9.2, "opacity:0;transform:scale(0)"]])}"></span>
<span class="st-tap" style="${anim([[0, "opacity:0;transform:scale(.5)"], [8.4, "opacity:0;transform:scale(.5)"], [8.7, "opacity:1;transform:scale(.85)"], [9.1, "opacity:1;transform:scale(.75)"], [9.7, "opacity:0;transform:scale(1.9)"]])}"></span>
</div>`;
  return { css: kfs.join("\n"), scene, herHtml, coachTile, fig };
}

/* The start screen: the name, the line, the pretend game and Start new game. Resolves once Start is pressed and
   the start screen has gone (the name and the line slide up off the top, the rest fades). */
export async function askScreen(layer) {
  const { css, scene, herHtml, coachTile, fig } = build();
  const style = document.createElement("style");
  style.textContent = CSS + "\n" + css;
  document.head.append(style);
  const title = document.createElement("h1");
  title.className = "landing-title with-sub";
  title.textContent = "Mahjong Coach";
  title.style.fontSize = "min(96px, 15vw, 12vh)";   // (smaller than the other start screens': room for the table)
  const sub = document.createElement("p");
  sub.className = "landing-sub";
  sub.innerHTML = "Play Hong&nbsp;Kong mahjong with a coach who shows you better moves as you&nbsp;go";
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "btn deal-start";
  btn.textContent = "Start new game";
  const stage = document.createElement("div");
  stage.className = "st-stage";
  const her = document.createElement("div");
  her.className = "st-her";
  her.innerHTML = herHtml;
  layer.append(title, sub, stage, her, btn);
  // the table in the game's own solid tiles; or, if 3D can't start, in this page's own drawn ones
  const slot = her.querySelector(".st-coach"), bub = her.querySelector(".st-bub");
  const flat = () => { stage.innerHTML = scene; slot.innerHTML = coachTile; };
  let solid = null;
  const going = new URLSearchParams(location.search).has("no3d") ? (flat(), null)
    : table3d({ stage, coach: slot, fig, clock: () => bub.getAnimations()[0]?.currentTime })
      .then((t) => { solid = t; }, (e) => { console.warn("start table: no 3D, drawn tiles instead", e); flat(); });
  const started = new Promise((resolve) => btn.addEventListener("click", resolve, { once: true }));
  try { await document.fonts.load('200px "Instrument Serif"'); } catch { /* fine without it */ }
  // the name and the line near the top; the pretend game as big as fits between them and Start new game
  const place = () => {
    title.style.bottom = sub.style.bottom = "auto";
    title.style.top = `calc(${Math.max(48, Math.round(innerHeight * 0.08))}px + env(safe-area-inset-top))`;
    sub.style.top = `${title.getBoundingClientRect().bottom + 12}px`;
    const y0 = sub.getBoundingClientRect().bottom + 8, y1 = btn.getBoundingClientRect().top - 12;
    // computers: the table as big as fits between the line and the button (it only fills about 50 to 320 of its
    // 320px box: the top of the box is air), and she sits in her corner, where she is in the game
    const wide = innerWidth >= 761;
    layer.classList.toggle("st-wide", wide);
    if (wide) {
      const s = Math.max(0.5, Math.min(innerWidth * 0.8 / 390, (y1 - y0) / 270));
      stage.style.transform = `translate(${(innerWidth - 390 * s) / 2}px, ${y0 - 50 * s}px) scale(${s})`;
      her.style.transform = "scale(1.25)";
      return;
    }
    // phones: the table, then her and her bubble under it, together as big as fits
    const s = Math.max(0.5, Math.min(innerWidth / 390, (y1 - y0) / 430, 1.8)), top = y0 + (y1 - y0 - 430 * s) / 2;
    stage.style.transform = `translate(${(innerWidth - 390 * s) / 2}px, ${top}px) scale(${s})`;
    her.style.transform = `translate(${(innerWidth - 390 * s) / 2}px, ${top + 320 * s}px) scale(${s})`;
  };
  place();
  addEventListener("resize", place);
  [title, sub, stage, her, btn].forEach((el, i) => el.animate([{ opacity: 0, translate: "0 12px" }, { opacity: 1, translate: "0 0" }], { duration: 600, delay: i * 120, easing: "cubic-bezier(.2, .7, .2, 1)", fill: "backwards" }));
  await started;
  removeEventListener("resize", place);
  const up = sub.getBoundingClientRect().bottom + 24;
  await Promise.all([
    ...[title, sub].map((el) => el.animate([{ translate: "0 0" }, { translate: `0 ${-up}px` }], { duration: 520, easing: "cubic-bezier(.5, 0, .75, .4)", fill: "forwards" }).finished),
    ...[stage, her, btn].map((el) => el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 400, fill: "forwards" }).finished),
  ]);
  await going; solid?.stop();
  [title, sub, stage, her, btn].forEach((el) => el.remove());
  layer.classList.remove("st-wide");
  style.remove();
}
