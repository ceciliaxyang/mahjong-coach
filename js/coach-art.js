// The coach: Guanyin (v3) is Cecilia's own brush drawing (art/sketch, tuned in art/studio.html), baked with its
// engraving into img/guanyin-sketch.png: 1000 x 750, the sketch's 2000 x 1500 canvas at half size. SKETCH_FRAMES
// say which part of that canvas each place shows, in the sketch's own pixels.
// The drawn-in-code v2 below is no longer shown for Guanyin (Grandma still uses this code); it's kept in
// coach-art-guanyin-v2.js too.
//
// v2, after traditional gongbi paintings. A white hood over black hair, a small gold crown,
// a full face with downcast eyes, and fine blue-grey lines that taper like real brush strokes (drawn thick
// enough to read at button size). A gold halo glows behind her only when the coach has something to say.
// The first portrait is kept in coach-art-guanyin-v1.js.
// Settings → Coach can swap her for Grandma (GRANDMA below), drawn the same way, or for Li Qingzhao: Cecilia's own
// drawing, tuned in art/studio-li-qingzhao.html and baked into img/li-qingzhao/ (LQZ below).

const LINE = "#6f86a1";   // hood and fold lines
const INK = "#141414";    // hair, brows, eyes
const RED = "#c8141c";    // tile red: lips, the dot on her brow, crown jewel, beads
const GOLD = "#c9962b";   // crown and necklace
const SKIN = "#f6e2d0";   // warmer than the hood so her face stands out from it
const SHADE = "#a88c78";  // the fine line around her face, her nose

/* A brush stroke along a cubic curve: it lands thin, swells, then lifts off to a point. */
function cub(p, t) {
  const u = 1 - t;
  return [
    u * u * u * p[0][0] + 3 * u * u * t * p[1][0] + 3 * u * t * t * p[2][0] + t * t * t * p[3][0],
    u * u * u * p[0][1] + 3 * u * u * t * p[1][1] + 3 * u * t * t * p[2][1] + t * t * t * p[3][1],
  ];
}
function brush(p, w, a = 0.2, b = 0.4) {
  const n = 30, L = [], R = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const [x, y] = cub(p, t), [x2, y2] = cub(p, Math.min(1, t + 0.01)), [x0, y0] = cub(p, Math.max(0, t - 0.01));
    let dx = x2 - x0, dy = y2 - y0;
    const l = Math.hypot(dx, dy) || 1;
    dx /= l; dy /= l;
    let f = t < a ? t / a : t > 1 - b ? (1 - t) / b : 1;
    f = Math.pow(Math.max(0, f), 0.6) * (0.82 + 0.18 * Math.sin(Math.PI * t));
    const h = (w * f) / 2;
    L.push([x - dy * h, y + dx * h]);
    R.push([x + dy * h, y - dx * h]);
  }
  return "M" + [...L, ...R.reverse()].map((q) => `${q[0].toFixed(2)} ${q[1].toFixed(2)}`).join(" L") + "Z";
}
const THICK = 1.8;  // lines thickened so they survive at 48px
const st = (p, w, c = LINE, a, b) => `<path d="${brush(p, w * THICK, a, b)}" fill="${c}"/>`;

// The face is widened about its centre line (the paintings show a full, rounded face), the hood a little more.
const FW = 1.12, HW = 1.13;
const X = (x) => 40 + (x - 40) * FW;
const HX = (x) => 40 + (x - 40) * HW;
const P = (pts) => pts.map(([x, y]) => [X(x), y]);
const wide = (d) => d.replace(/(-?\d+\.?\d*) (-?\d+\.?\d*)/g, (m, x, y) => `${X(+x).toFixed(2)} ${y}`);
// A slight three-quarter turn, towards the viewer's left (the Coach tile sits at the right of the table, so she
// looks in at it). Her features move left and the far side of her face narrows; the outline of her face moves
// less, and the hood or hair hardly at all.
const FX = (x) => X(40 + (x - 40) * (x < 40 ? 0.8 : 1) - 2);       // eyes, brows, nose, mouth
const OX = (x) => X(40 + (x - 40) * (x < 40 ? 0.9 : 1.03) - 0.8);  // the face's outline
const PF = (pts) => pts.map(([x, y]) => [FX(x), y]);
const PO = (pts) => pts.map(([x, y]) => [OX(x), y]);
const turned = (map) => (d) => d.replace(/(-?\d+\.?\d*) (-?\d+\.?\d*)/g, (m, x, y) => `${map(+x).toFixed(2)} ${y}`);
const wideF = turned(FX), wideO = turned(OX);

/* Everything but the halo, in an 80x80 box (the robe runs off the bottom). Built once. */
const FIGURE = (() => {
  let f = "";
  f += `<path d="M2 86 C6 72 16 64 30 61 L50 61 C64 64 74 72 78 86Z" fill="#fff"/>`;
  f += `<path d="M40 9 C${HX(29)} 9 ${HX(23.8)} 17.8 ${HX(23)} 28.5 C${HX(22.2)} 39 ${HX(20)} 51 ${HX(12.5)} 61.5 C${HX(19.5)} 64.5 ${HX(25.5)} 71 ${HX(28.5)} 86 L${HX(51.5)} 86 C${HX(54.5)} 71 ${HX(60.5)} 64.5 ${HX(67.5)} 61.5 C${HX(60)} 51 ${HX(57.8)} 39 ${HX(57)} 28.5 C${HX(56.2)} 17.8 ${HX(51)} 9 40 9Z" fill="#fff"/>`;
  f += `<ellipse cx="40" cy="38" rx="15" ry="17" fill="url(#gyShade)"/>`;   // soft shadow inside the hood
  // hair, parted in the middle, falling either side of her face
  f += `<path d="${wideO("M30.4 33.5 C29.8 24.8 34.4 20 40 20 C45.6 20 50.2 24.8 49.6 33.5 C48.4 28.4 45.6 25.8 40.2 26.1 C40 25.3 39.8 25.3 39.6 26.1 C34.4 25.9 31.6 28.4 30.4 33.5Z")}" fill="${INK}"/>`;
  f += `<path d="${wideO("M30.5 31 C29.8 37 30.4 43.5 32.4 47.5 C31.3 42 31.3 37 32.1 31.8Z")}" fill="${INK}"/><path d="${wideO("M49.5 31 C50.2 37 49.6 43.5 47.6 47.5 C48.7 42 48.7 37 47.9 31.8Z")}" fill="${INK}"/>`;
  // neck and a full face with a soft chin, outlined in a fine painted line
  f += `<path d="${wide("M36.4 48 L36.2 56 L44 56 L43.6 48Z")}" fill="${SKIN}"/>`;
  f += `<path d="${wideO("M32 31.8 C31.2 38.5 32 44.5 34.8 48 C36.5 49.9 38.3 50.5 40 50.6 C41.8 50.5 43.6 49.9 45.3 48 C48.1 44.5 48.9 38.5 48.2 31.8 C46.4 29 43.4 27.9 40.1 28.2 C36.7 27.9 33.8 29 32 31.8Z")}" fill="${SKIN}"/>`;
  [[[32.1, 33], [31.5, 40], [32.4, 45.5], [35, 48.3]], [[48.1, 33], [48.7, 40], [47.8, 45.5], [45.2, 48.3]], [[35, 48.3], [37, 50.2], [43, 50.2], [45.2, 48.3]]]
    .forEach((c, i) => { f += st(PO(c), i === 2 ? 0.36 : 0.42, SHADE, 0.15, 0.15); });
  f += `<ellipse cx="${FX(35.6)}" cy="42.6" rx="2.1" ry="1.4" fill="#f0a89c" opacity=".45"/><ellipse cx="${FX(45.3)}" cy="42.4" rx="2.4" ry="1.3" fill="#f0a89c" opacity=".4"/>`;
  // crown on the hood
  f += `<path d="M40 11.6 C42.6 14.2 43.9 17.2 43 20.4 L37 20.4 C36.1 17.2 37.4 14.2 40 11.6Z" fill="${GOLD}"/><path d="M40 13.9 C41.2 15.3 41.5 16.7 41.1 18.2 L38.9 18.2 C38.5 16.7 38.8 15.3 40 13.9Z" fill="#2f6fb0"/><circle cx="40" cy="19.3" r="1.1" fill="${RED}"/>`;
  // brows, downcast eyes (not quite mirror images), nose, lips, the dot on her brow
  f += st(PF([[33.6, 34.1], [35, 33.1], [37, 33.0], [38.7, 33.7]]), 0.42, INK, 0.25, 0.6) + st(PF([[41.4, 33.6], [43, 32.9], [45.1, 33.1], [46.5, 34.2]]), 0.4, INK, 0.25, 0.55);
  f += st(PF([[34.2, 36.6], [35.5, 37.6], [37.3, 37.7], [38.7, 36.9]]), 0.7, INK, 0.18, 0.45) + st(PF([[41.4, 36.8], [42.8, 37.6], [44.6, 37.5], [45.9, 36.6]]), 0.68, INK, 0.18, 0.5);
  f += st(PF([[39.8, 37.4], [39.3, 39.8], [38.7, 41.9], [39.9, 42.9]]), 0.36, SHADE, 0.3, 0.35);
  f += `<path d="${wideF("M37.6 45.9 C38.9 45.2 39.7 45.4 40.1 45.8 C40.5 45.4 41.4 45.2 42.7 45.9 C41.8 47.6 38.6 47.7 37.6 45.9Z")}" fill="${RED}" opacity=".9"/><circle cx="${FX(40.1)}" cy="31.2" r="1" fill="${RED}"/>`;
  // the hood's edges and folds
  f += st([[40, 9.3], [HX(29.5), 9.6], [HX(24.4), 18], [HX(23.6), 28.5]], 0.8, LINE, 0.05, 0.3) + st([[HX(23.6), 29], [HX(22.4), 40], [HX(19.6), 51.5], [HX(12.9), 61.3]], 0.75, LINE, 0.15, 0.45);
  f += st([[40, 9.3], [HX(50.5), 9.6], [HX(55.6), 18], [HX(56.4), 28.5]], 0.7, LINE, 0.05, 0.35) + st([[HX(56.4), 29], [HX(57.6), 40], [HX(60.4), 51.5], [HX(67.1), 61.3]], 0.68, LINE, 0.15, 0.5);
  f += st(PO([[32.4, 24.5], [31.2, 34], [32.2, 47], [35.4, 54]]), 0.7, LINE, 0.3, 0.4) + st(PO([[47.8, 24.5], [49, 34], [48, 47], [44.8, 54.4]]), 0.63, LINE, 0.3, 0.45);
  // necklace with three red beads
  f += st(P([[35.4, 57], [37.6, 60.4], [42.6, 60.4], [44.8, 57]]), 0.5, GOLD, 0.15, 0.15);
  P([[37.6, 60.2], [40.1, 61], [42.6, 60.2]]).forEach(([x, y]) => { f += `<circle cx="${x}" cy="${y + 1.1}" r=".95" fill="${RED}"/>`; });
  return f;
})();

/* Grandma: a smiling Asian grandmother in the same brush-line style and the same 80x80 box. A short silver perm,
   round gold glasses over eyes closed in a smile, rosy cheeks, pearl earrings, and a red jacket (it stands out from
   the green tiles) with a mandarin collar and two cream frog buttons. */
const JACKET = "#b8302f", JACKET_D = "#8c2024", SILVER = "#dcdce2", CURL = "#9c9ca8", CREAM = "#f4e9cf";
const GRANDMA = (() => {
  let f = "";
  // jacket and collar
  f += `<path d="M2 86 C6 71 16 63 30 60 L50 60 C64 63 74 71 78 86Z" fill="${JACKET}"/>`;
  f += st([[30, 61], [20, 64], [11, 71], [6, 84]], 0.5, JACKET_D, 0.2, 0.4) + st([[50, 61], [60, 64], [69, 71], [74, 84]], 0.5, JACKET_D, 0.2, 0.4);
  f += `<path d="M36.2 49 L36 57 L44 57 L43.8 49Z" fill="${SKIN}"/>`;
  f += `<path d="M31.6 56.2 C35 59.4 45 59.4 48.4 56.2 L49.2 61.2 C45.2 64.4 34.8 64.4 30.8 61.2Z" fill="${JACKET_D}"/>`;
  f += st([[40, 63.2], [40.2, 70], [39.8, 78], [40, 86]], 0.45, JACKET_D, 0.1, 0.1);
  [68.5, 76].forEach((y) => {
    f += `<rect x="35.6" y="${y - 0.9}" width="8.8" height="1.8" rx=".9" fill="${CREAM}"/><circle cx="35.4" cy="${y}" r="1.35" fill="${CREAM}"/><circle cx="44.6" cy="${y}" r="1.35" fill="${CREAM}"/>`;
  });
  // the perm: a soft silver cloud of curls round her head, each curl with a grey brush line
  const curls = [[27.8, 37.5, 3.6], [27, 31, 3.9], [29.4, 24.8, 4.1], [34, 19.8, 4.3], [40, 17.8, 4.5], [46, 19.8, 4.3], [50.6, 24.8, 4.1], [53, 31, 3.9], [52.2, 37.5, 3.6]];
  // (turned: a little more of the back of her head shows on the right)
  const HC = (x) => X(x + 0.8 + (x > 40 ? (x - 40) * 0.05 : 0));
  f += `<ellipse cx="${X(40.8)}" cy="30" rx="13.8" ry="12.5" fill="${SILVER}"/>`;
  curls.forEach(([x, y, r]) => { f += `<circle cx="${HC(x)}" cy="${y}" r="${r}" fill="${SILVER}"/>`; });
  curls.forEach(([x, y, r]) => { f += st([[HC(x) - r * 0.6, y + r * 0.3], [HC(x) - r * 0.5, y - r * 0.6], [HC(x) + r * 0.5, y - r * 0.6], [HC(x) + r * 0.55, y + r * 0.2]], 0.32, CURL, 0.2, 0.3); });
  // the near ear with its pearl (the far one is hidden by the turn of her head)
  f += `<ellipse cx="${X(49.2)}" cy="39.6" rx="1.8" ry="2.7" fill="${SKIN}"/>`;
  f += `<circle cx="${X(49.4)}" cy="43.5" r="1.3" fill="#fff" stroke="#c7c2b8" stroke-width=".35"/>`;
  // a round face, fuller at the cheeks, with a fine painted outline
  f += `<path d="${wideO("M32 31 C31 38 32 44.5 35 48 C36.6 49.8 38.3 50.4 40 50.5 C41.7 50.4 43.4 49.8 45 48 C48 44.5 49 38 48 31 C46 28.4 43.2 27.6 40 27.7 C36.8 27.6 34 28.4 32 31Z")}" fill="${SKIN}"/>`;
  [[[32.1, 33], [31.5, 40], [32.4, 45.5], [35, 48.3]], [[47.9, 33], [48.5, 40], [47.6, 45.5], [45, 48.3]], [[35, 48.3], [37, 50.2], [43, 50.2], [45, 48.3]]]
    .forEach((c, i) => { f += st(PO(c), i === 2 ? 0.3 : 0.32, SHADE, 0.15, 0.15); });
  // a fringe of small curls over her forehead
  [[33.6, 28.6, 2.6], [37.4, 27.2, 2.7], [41.2, 26.9, 2.7], [45, 27.6, 2.6], [47.6, 29.6, 2.2]].forEach(([x, y, r]) => {
    const cx = OX(x);
    f += `<circle cx="${cx}" cy="${y}" r="${r}" fill="${SILVER}"/>`;
    f += st([[cx - r * 0.6, y + r * 0.35], [cx - r * 0.5, y - r * 0.55], [cx + r * 0.5, y - r * 0.55], [cx + r * 0.55, y + r * 0.25]], 0.28, CURL, 0.2, 0.3);
  });
  // rosy cheeks, soft grey brows, eyes closed in a smile with laugh lines, glasses
  f += `<ellipse cx="${FX(35)}" cy="43" rx="2.3" ry="1.6" fill="#f0a89c" opacity=".6"/><ellipse cx="${FX(45.6)}" cy="43" rx="2.9" ry="1.6" fill="#f0a89c" opacity=".55"/>`;
  f += st(PF([[34, 33.4], [35.3, 32.6], [37, 32.6], [38.3, 33.2]]), 0.42, CURL, 0.25, 0.5) + st(PF([[41.7, 33.2], [43, 32.6], [44.7, 32.6], [46, 33.4]]), 0.4, CURL, 0.25, 0.5);
  f += st(PF([[34.2, 38.4], [35.2, 36.6], [37.6, 36.6], [38.6, 38.4]]), 0.62, INK, 0.2, 0.25) + st(PF([[41.4, 38.4], [42.4, 36.6], [44.8, 36.6], [45.8, 38.4]]), 0.6, INK, 0.2, 0.25);
  f += st(PF([[33.3, 38.6], [32.6, 39.2], [32.3, 39.8], [32.1, 40.2]]), 0.26, SHADE, 0.2, 0.4) + st(PF([[46.7, 38.6], [47.4, 39.2], [47.7, 39.8], [47.9, 40.2]]), 0.26, SHADE, 0.2, 0.4);
  // glasses: the far lens narrower, and the arm running back to her near ear
  f += `<ellipse cx="${FX(36.2)}" cy="38" rx="3.1" ry="3.7" fill="#fff" fill-opacity=".12" stroke="${GOLD}" stroke-width=".8"/><circle cx="${FX(43.7)}" cy="38" r="3.8" fill="#fff" fill-opacity=".12" stroke="${GOLD}" stroke-width=".8"/>`;
  f += `<path d="M${FX(38.9)} 37.4 C${FX(39.5)} 36.8 ${FX(40.3)} 36.8 ${FX(40.9)} 37.4" fill="none" stroke="${GOLD}" stroke-width=".7"/>`;
  f += `<path d="M${(FX(43.7) + 3.8 * FW).toFixed(2)} 37.2 L${X(48.6)} 37.8" fill="none" stroke="${GOLD}" stroke-width=".7"/>`;
  // nose, laugh lines and a wide smile
  f += st(PF([[39.8, 39.8], [39.2, 41.4], [38.8, 42.5], [39.9, 43.1]]), 0.34, SHADE, 0.3, 0.35);
  f += st(PF([[35.8, 42.6], [35.6, 44.2], [36, 45.4], [36.7, 46.2]]), 0.24, SHADE, 0.3, 0.4) + st(PF([[44.2, 42.6], [44.4, 44.2], [44, 45.4], [43.3, 46.2]]), 0.24, SHADE, 0.3, 0.4);
  f += `<path d="${wideF("M37.4 45.2 C38.6 47.6 41.4 47.6 42.6 45.2 C41.4 46 38.6 46 37.4 45.2Z")}" fill="#b5463c"/>`;
  return f;
})();

const SKETCH = new URL("../img/guanyin-sketch.png?v=4", import.meta.url).href;
const SKETCH_FRAMES = {
  tile: "660 77 684 1026",      // the Coach tile (2:3): as framed in the studio, head near the top, robe below
  portrait: "450 110 1000 1000", // the coach panel: head and shoulders
  icon: "685 360 520 520",       // Settings → Coach: her face
  og: "640 110 720 920",         // the link preview's tile
};
const SKETCH_HEAD = [950, 560];  // where her head is, for the halo

// gradients are referenced by id, so each drawing on the page gets its own
let uid = 0;
// who the coach is: "liqingzhao" (the default) or "grandma" (Settings → Coach). Li Qingzhao replaced Guanyin as the
// coach on 2026-12-06, so a saved "guanyin" means her now; Guanyin's drawing is kept only for the link preview's code
let who = "liqingzhao";
export function setCoachFigure(name) { who = name === "grandma" ? "grandma" : "liqingzhao"; }
/* the coach who isn't chosen (the landing's Coach tile shows her on its back) */
export function otherCoach() { return who === "grandma" ? "liqingzhao" : "grandma"; }
// Li Qingzhao: baked from art/studio-li-qingzhao.html. Every picture is 544 x 704: the Coach tile's face (1 wide,
// 1.5 tall) plus .35 of its width on every side, at 320 px per tile width
const LQZ = new URL("../img/li-qingzhao/", import.meta.url).href, LQZ_V = 3;
const LQZ_FRAMES = { portrait: "130 150 300 300", icon: "160 200 190 190", tile: "112 112 320 480" };
// Grandma: Cecilia's second drawing (2026-12-07, her hand holding her glasses), baked from the same studio (its
// Grandma switch) in the same 544 x 704 frame
const GM = new URL("../img/grandma/", import.meta.url).href, GM_V = 5;
const GM_FRAMES = { portrait: "115 160 310 310", icon: "135 200 235 235", tile: "112 112 320 480" };
function guanyinSvg(cls, viewBox, haloR = 33, haloY = 30, haloK = 1, figureName = who, frame = "portrait") {
  const id = ++uid;
  // haloK sets how strong the gold is (1 = full)
  const defs = `<defs>
    <radialGradient id="gyHalo${id}" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#fff3c4" stop-opacity="${haloK}"/><stop offset=".45" stop-color="#ffd76a" stop-opacity="${haloK}"/><stop offset=".75" stop-color="#f3ae2a" stop-opacity="${0.85 * haloK}"/><stop offset="1" stop-color="#e8961a" stop-opacity="0"/></radialGradient>
    <radialGradient id="gyShade${id}" cx="50%" cy="46%" r="50%"><stop offset=".55" stop-color="#c9d3df" stop-opacity=".6"/><stop offset="1" stop-color="#c9d3df" stop-opacity="0"/></radialGradient></defs>`;
  if (figureName === "grandma")
    return `<svg class="${cls}" viewBox="${GM_FRAMES[frame] || GM_FRAMES.portrait}" aria-hidden="true"><image href="${GM}fig.png?v=${GM_V}" x="0" y="0" width="544" height="704"/></svg>`;
  if (figureName === "liqingzhao")
    return `<svg class="${cls}" viewBox="${LQZ_FRAMES[frame] || LQZ_FRAMES.portrait}" aria-hidden="true"><image href="${LQZ}fig.png?v=${LQZ_V}" x="0" y="0" width="544" height="704"/></svg>`;
  if (figureName !== "grandma") {
    // her drawing: the halo keeps its size relative to the view (old views were 60 units wide for r 33)
    const vb = SKETCH_FRAMES[frame], r = haloR / 60 * +vb.split(" ")[2];
    return `<svg class="${cls}" viewBox="${vb}" aria-hidden="true">${defs}${r ? `<circle class="gy-halo" cx="${SKETCH_HEAD[0]}" cy="${SKETCH_HEAD[1]}" r="${r}" fill="url(#gyHalo${id})"/>` : ""}<image href="${SKETCH}" x="0" y="0" width="2000" height="1500"/></svg>`;
  }
  const figure = figureName === "grandma" ? GRANDMA : FIGURE.replace("url(#gyShade)", `url(#gyShade${id})`);
  return `<svg class="${cls}" viewBox="${viewBox}" aria-hidden="true">${defs}<circle class="gy-halo" cx="40" cy="${haloY}" r="${haloR}" fill="url(#gyHalo${id})"/>${figure}</svg>`;
}

/* The Coach button: a small porcelain tile, floating, with Guanyin painted on its face as a bust. Its parts:
   a gold glow behind it (shown with an insight or on hover), a soft shadow on the table below, then the tile
   itself (two edge layers for its thickness, and the face). Sizes and motion are in the CSS (.coach-tile). */
export function coachTileHtml(name = who) {
  // the "Coach" label sits on the tile's face, over the bottom of her robe (it's also the button's name)
  // Grandma in layers (css/style.css, .coach.has-note): her jacket on its paper, her head, and her glasses with her
  // hand under them: her hand comes up and draws them down her nose so she peers over them, with a glint
  if (name === "grandma") {
    const im = (n) => `<img src="${GM}${n}.png?v=${GM_V}" alt="" draggable="false">`;
    return `<span class="coach-tile gma">
    <span class="ct-glow"></span><span class="ct-shadow"></span>
    <span class="ct-body"><span class="ct-rim"></span><span class="ct-edge"></span>
      <span class="ct-face"><span class="gm-part gm-body">${im("body")}<span class="gm-part gm-specsb">${im("specs-body")}</span></span><span class="gm-part gm-head">${im("head")}<span class="gm-part gm-specs"><span class="gm-part gm-hand">${im("hand")}</span>${im("specs")}<span class="gm-glint" style="--lens: url('${GM}lens.png?v=${GM_V}')"></span></span></span></span>
      <span class="ct-label">Coach</span></span>
  </span>`;
  }
  // Li Qingzhao in layers, for when she has advice (css/style.css, .coach.has-note): her body and head as separate
  // pieces (the head tilts as she rises), and her hand with the scroll, which waits low at the tile's corner with only
  // its curl showing and comes up beside her face
  if (name === "liqingzhao") {
    const im = (n) => `<img src="${LQZ}${n}.png?v=${LQZ_V}" alt="" draggable="false">`;
    return `<span class="coach-tile lqz">
    <span class="ct-glow"></span><span class="ct-shadow"></span>
    <span class="ct-body"><span class="ct-rim"></span><span class="ct-edge"></span>
      <span class="ct-face"><span class="lqz-part lqz-body">${im("fig-body")}</span><span class="lqz-part lqz-head">${im("fig-head")}</span><span class="lqz-part lqz-scroll">${im("scroll")}</span></span>
      <span class="ct-label">Coach</span></span>
  </span>`;
  }
  // Guanyin in layers, for when she has advice (css/style.css, .coach.has-note): a gold halo behind her head (one
  // copy inside the face, one outside the tile so it spills past it), and her body and head as separate pieces, so
  // her head can tilt and lift a little as she rises, and her open eyes over her closed ones. Each piece is a picture
  // from the studio, all in the same frame.
  const im = (n, c = "") => `<img class="gya-${n}${c}" src="${ADVICE}${n}.png?v=${ADVICE_V}" alt="" draggable="false">`;
  return `<span class="coach-tile gya">
    <span class="ct-glow"></span><span class="ct-shadow"></span>
    <span class="ct-body"><span class="ct-halo-out">${im("halo")}</span><span class="ct-rim"></span><span class="ct-edge"></span>
      <span class="ct-face">${im("halo")}<span class="gya-part gya-body">${im("fig-body")}</span><span class="gya-part gya-head">${im("fig-head")}${im("eyes")}</span></span>
      <span class="ct-label">Coach</span></span>
  </span>`;
}
// the advice pictures: baked from art/studio.html, each 1404 x 1746 of the sketch's pixels (at .4), reaching 360
// past the tile's frame (SKETCH_FRAMES.tile) on every side
const ADVICE = new URL("../img/guanyin-advice/", import.meta.url).href, ADVICE_V = 3;

/* The earlier pill figure (no longer used by the button). */
export function coachAvatarHtml() {
  // "barely there": a small, faint warmth behind her. The view box starts higher (y 0, not 6) so she sits
  // lower in the pill and the glow stops short of its top edge.
  return `<span class="coach-av">${guanyinSvg("gy", "10 0 60 60", 33, 32, 0.45)}</span>`;
}

/* The bare drawing, for the link preview (og/og.html draws it onto a tile). */
export function guanyinMarkup(viewBox = "0 0 80 80") {
  return guanyinSvg("gy", viewBox, 33, 30, 1, "guanyin", "og");
}

/* The portrait in the coach panel's header: her glow, no background. */
export function coachPortraitHtml() {
  // the same faint glow as the Coach me button, always on here
  return `<div class="coach-portrait" aria-hidden="true">${guanyinSvg("gy", "10 0 60 60", 33, 32, 0.45)}</div>`;
}

/* Her drawing at rest, for her tile in the Coach choice in Settings (the picture spans the tile's frame and more;
   css .coach-opt-tile places it). */
export function coachPickHtml(name) {
  const [base, v] = name === "grandma" ? [GM, GM_V] : [LQZ, LQZ_V];
  return `<img src="${base}fig.png?v=${v}" alt="" draggable="false">`;
}

/* A small round head-and-shoulders icon of either coach (whichever is chosen), for the Coach choice in Settings. */
export function coachIconHtml(name) {
  return `<span class="coach-ico" aria-hidden="true">${guanyinSvg("gy", "23 15 34 34", 0, 30, 1, name, "icon")}</span>`;
}
