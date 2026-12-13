// The phone layout (phones 600px wide or less; index.html loads it, with css/phone-layout.css, first in <head>):
// from Figma 2690:108612, Settings and the compass along the top, the table in the middle, and your hand with the
// move's buttons along the bottom. It's laid over the game's own phone rules in css/style.css (your hand sits in
// #sheet, pinned to the bottom). css/phone-layout.css replaces most of those rules, and place() below positions
// a few pieces. (Was the portrait prototype, portrait.html + lab/portrait.css.) Its ?v= in index.html comes from
// scripts/stamp.mjs.
document.documentElement.classList.add("pm", "pm2");
// The game (js/ui.js) sees the .pm class and lays the table out as on a phone held sideways (the move stays on the
// table) but with the phone's compass, and leaves her "First time playing?" offer out for now; everything else (the
// start screen, the deal) still sees a phone.
// What this file works out (where the compass goes, how far your tiles are tucked, ...), kept between runs of place()
const pm = {};
// (a style value set only when it changes: setting one, even to what it already was, makes the browser lay the
// whole page out again at the next measurement, and this runs many times a second)
const setVar = (el, name, v) => { if (el.style.getPropertyValue(name) !== v) el.style.setProperty(name, v); };
function place() {
  const sheet = document.getElementById("sheet"), plate = document.getElementById("mePlate"), me = document.getElementById("me"),
    felt = document.querySelector(".felt"), bar = document.getElementById("bar");
  if (!sheet || !me || !felt || !bar) return;
  // the compass on the table above the move; your hand along the bottom
  if (plate && plate.parentElement !== felt) felt.insertBefore(plate, bar);
  if (me.parentElement !== sheet) sheet.append(me);
  // your tiles as big as fits one row between the side players' columns' outer edges (at most 44px), and the button
  // at the bottom lined up with those edges too
  const colL = document.querySelector(".seat-left .tile"), colR = document.querySelector(".seat-right .tile");
  const edgeL = colL ? Math.round(colL.getBoundingClientRect().left) : 14, edgeR = colR ? Math.round(innerWidth - colR.getBoundingClientRect().right) : 14;
  setVar(document.documentElement, "--pm-edge-l", edgeL + "px");
  setVar(document.documentElement, "--pm-edge-r", edgeR + "px");
  const most = Math.max(2, document.querySelectorAll("#hand .tile").length);
  const w = Math.min(44, Math.floor(((innerWidth - edgeL - edgeR - (most - 1) * 2) / most) * 10) / 10);
  setVar(document.documentElement, "--hand-w", w + "px");
  // The compass's spot: the group (compass 102 + 29 + two lines 44 + 16 + tile in play 84 = 275) centred on the side
  // columns, or a little lower if that leaves no room for one row of full-size discards above it (24px tiles, 46 tall,
  // + 12). Worked out once per screen size, so called sets lengthening a column never move it.
  // (compass at the top of the page: only the words and the tile in play, 44 + 16 + 84 = 144, centred there)
  // (compass in the corner: the same group 16px above the columns' middle, the discards along the table's bottom)
  const atTop = document.documentElement.classList.contains("pm-top"), atCorner = document.documentElement.classList.contains("pm-corner");
  const size = innerWidth + "x" + innerHeight + (atTop ? "t" : atCorner ? "c" : ""), L = [...document.querySelectorAll(".seat-left .tile")].filter((t) => t.getClientRects().length);
  // (only the tiles that show: the left player's just-drawn tile is hidden, and measuring from it put the column's
  // foot above the table, which sent the words up under the discards and shrank the discards)
  // (and again whenever the side players' tile size changes, as it does while their size eases in)
  // (corner layout: also once your hand has settled, which decides how high the table goes)
  const handReady = atCorner && document.querySelectorAll("#hand .tile").length >= 13 && !document.body.classList.contains("dealing");
  const cmpKey = size + "/" + ((b) => b ? Math.round(b.getBoundingClientRect().height) : 0)(document.querySelector(".seat-left .backs .tile")) + (handReady ? "/h" : "");
  if (pm.cmpSize !== cmpKey && L.length) {
    // corner layout: the table starts 78px down, just under the buttons at the top (the compass overlaps its top row a
    // little); on a short screen it moves up a little more (to 70) so the side columns end 12px above your hand
    if (atCorner) {
      const root = document.documentElement;
      root.style.setProperty("--corner-pt", "78px");
      const foot = L[L.length - 1].getBoundingClientRect().bottom, hand = document.getElementById("hand").getBoundingClientRect().top;
      if (handReady) root.style.setProperty("--corner-pt", Math.max(70, Math.min(78, Math.round(78 - (foot - (hand - 12))))) + "px");
    }
    const mid = (L[0].getBoundingClientRect().top + L[L.length - 1].getBoundingClientRect().bottom) / 2;
    const ft = felt.getBoundingClientRect().top;
    pm.cmpTop = Math.max(58, Math.round(mid - 275 / 2 - ft));
    pm.barTop = atTop ? Math.max(58, Math.round(mid - 144 / 2 - ft)) : atCorner ? Math.max(0, Math.round(mid - 144 / 2 - 16 - ft))
      : pm.cmpTop + 102 + 29;
    pm.fitTop = atTop ? pm.barTop : pm.cmpTop;
    pm.colBot = Math.round(L[L.length - 1].getBoundingClientRect().bottom - ft);   // (the 13-tile column's foot)
    pm.cmpSize = cmpKey;
    document.documentElement.style.setProperty("--cmp-top", pm.cmpTop + "px");
    document.documentElement.style.setProperty("--bar-top", pm.barTop + "px");
  }
  // When your tiles would cover the side players' columns (short phones), one of three ways to keep them in view,
  // tried out with ?overlap=tight|slide|scroll|both (the default)|none: the columns' face-down tiles stack tighter, your tiles slide down out
  // of the way (a grabber; they come back on your turn), or the columns scroll. Your tiles' top: your called sets
  // or, without any, your hand.
  {
    const root = document.documentElement, mode = pm.Overlap, me = document.querySelector(".sheet > .me");
    const exp = document.querySelector(".me .exposed"), handEl = document.getElementById("hand");
    // (how far your tiles are slid down at this very moment: mid-slide that's only part of the way, so measuring as
    // if they'd arrived would jolt everything placed from them)
    const shift = me ? new DOMMatrix(getComputedStyle(me).transform).m42 || 0 : 0;
    pm.ShiftNow = shift;
    const mineTop = Math.min(exp && exp.querySelector(".tile") ? exp.getBoundingClientRect().top : Infinity, handEl.getBoundingClientRect().top) - shift;
    const limit = mineTop - 12;
    // (slide + scroll together, ?overlap=both: the columns scroll above your tiles, and open up full length while
    // your tiles are slid down)
    const isScroll = mode === "scroll" || mode === "both", isSlide = mode === "slide" || mode === "both";
    const peekTile = handEl.querySelector(".tile");
    // (slid down: down to just above the grabber, where it ends up, not where it is mid-slide)
    const scrollLimit = mode === "both" && pm.Tucked && root.classList.contains("pm-can-slide") && peekTile
      ? (document.querySelector("#bar .act-right")?.getBoundingClientRect().top ?? innerHeight) - 8 - 34 - 24 - 8 : limit;
    let over = 0, half = 0;
    document.querySelectorAll(".seat-left, .seat-right").forEach((seat) => {
      const line = seat.querySelector(".line"), backs = [...seat.querySelectorAll(".backs .tile")].filter((t) => t.getClientRects().length);
      if (!line || !backs.length) return;
      const last = backs[backs.length - 1], lr = last.getBoundingClientRect(), dep = lr.height * (parseFloat(getComputedStyle(root).getPropertyValue("--depth")) || 0);
      const adj = parseFloat(seat.style.getPropertyValue("--pm-adj")) || 0, n = backs.length;
      // (where the column would end with nothing done to it)
      const scrolled = line.scrollTop || 0, clipped = Math.max(0, line.scrollHeight - line.clientHeight);
      const natural = lr.bottom + dep + scrolled + (isScroll ? clipped - scrolled : 0) - adj * (n - 1);
      // (only a tile's face counts as hidden: the thickness under the last one may come near your tiles; and up to half
      // a tile under your tiles doesn't count either: nothing is done about that much)
      half = Math.max(half, lr.height / 2);
      over = Math.max(over, natural - dep - limit);
      if (mode === "tight") {
        // each face-down tile tucks under the one below, but always shows at least 40% of itself
        const want = n > 1 ? -Math.min(Math.max(0, natural - limit) / (n - 1), lr.height * 0.6 + 2) : 0;
        if (Math.abs(want - adj) > 0.5) seat.style.setProperty("--pm-adj", want.toFixed(1) + "px");
      } else if (adj) seat.style.removeProperty("--pm-adj");
      if (isScroll && natural - dep - limit > lr.height / 2 && natural - dep > scrollLimit) {
        const mh = Math.max(60, Math.floor(scrollLimit - line.getBoundingClientRect().top));
        if (seat.style.getPropertyValue("--pm-col-h") !== mh + "px") seat.style.setProperty("--pm-col-h", mh + "px");
        seat.classList.add("pm-scroll");
      } else if (seat.classList.contains("pm-scroll")) { seat.classList.remove("pm-scroll"); seat.style.removeProperty("--pm-col-h"); }
    });
    pm.Over = over;
    // the slide-down: only offered while something is covered; on your turn (a tile to discard) your tiles come back
    const yourTurn = handEl.querySelectorAll(".tile").length % 3 === 2;
    // (and only when it would do something: some of a side player's tiles are hidden, it isn't the deal or the dice,
    // and there's room below your hand to slide it into)
    const cta0 = document.querySelector("#bar .act-right"), first0 = handEl.querySelector(".tile");
    const room = cta0 && first0 ? cta0.getBoundingClientRect().top - 8 - 34 - (first0.getBoundingClientRect().top - shift) : 0;
    const dealing = document.body.classList.contains("dealing") || document.body.classList.contains("landing");
    const canSlide = isSlide && over > half && !dealing && room > 16 && me;
    root.classList.toggle("pm-can-slide", !!canSlide);
    if (canSlide && !me.querySelector(".pm-grab")) {
      const g = document.createElement("button");
      g.type = "button"; g.className = "pm-grab"; g.setAttribute("aria-label", "Slide your tiles down");
      me.prepend(g);
      const toggle = () => { pm.Tucked = !pm.Tucked; pm.Auto = false; place(); };
      // a tap, or a drag down (or up), slides them; tapping your tiles while they're down brings them back
      let y0 = null;
      g.addEventListener("pointerdown", (e) => { y0 = e.clientY; g.setPointerCapture(e.pointerId); });
      g.addEventListener("pointerup", (e) => { const dy = y0 == null ? 0 : e.clientY - y0; y0 = null;
        if (Math.abs(dy) < 8 || (dy > 0) !== !!pm.Tucked) toggle(); });
      me.addEventListener("click", (e) => { if (pm.Tucked && !e.target.closest(".pm-grab")) { e.stopPropagation(); e.preventDefault(); toggle(); } }, true);
    }
    if (yourTurn && pm.Tucked && !pm.WasTurn) pm.Tucked = false;
    pm.WasTurn = yourTurn;
    const tucked = !!(canSlide && pm.Tucked);
    let d = 0;
    if (tucked) {
      // down until only the grabber and the top of your hand (the tiles you play, not your called sets) show, just
      // above the button at the bottom
      const cta = document.querySelector("#bar .act-right"), ctaTop = cta ? cta.getBoundingClientRect().top : innerHeight;
      const firstTile = handEl.querySelector(".tile") || handEl;
      d = Math.max(0, Math.round(ctaTop - 8 - 34 - (firstTile.getBoundingClientRect().top - shift)));
    }
    // (where your hand starts inside your tiles: the grabber moves down to it, and the peek is cut from there)
    if (canSlide) {
      const hoff = Math.round((handEl.querySelector(".tile") || handEl).getBoundingClientRect().top - me.getBoundingClientRect().top);
      if (root.style.getPropertyValue("--pm-hoff") !== hoff + "px") root.style.setProperty("--pm-hoff", hoff + "px");
    }
    if (d !== pm.Tuck) { pm.Tuck = d; root.style.setProperty("--pm-tuck", d + "px"); }
    root.classList.toggle("pm-tucked", tucked);
  }
  // the discards: as big as fits above the compass (see below for the sizes); in the corner layout, standing on the
  // columns' foot and as big as fits under the tile in play
  // (and never lower than 12px above your hand, where the columns reach it on a short screen)
  const expEl = document.querySelector(".me .exposed");
  const handTop = Math.round(Math.min(expEl && expEl.querySelector(".tile") ? expEl.getBoundingClientRect().top : Infinity,
    document.getElementById("hand").getBoundingClientRect().top) - (pm.ShiftNow || 0) - felt.getBoundingClientRect().top);
  // (bottom-aligned with the columns: their last tile's thickness, --depth × its height, counts as part of it; the
  // discards' own box already includes theirs, plus 1px)
  const sideT = document.querySelector(".seat-left .tile"), depth = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--depth")) || 0;
  const colFoot = Math.round((pm.colBot ?? 0) + (sideT ? sideT.getBoundingClientRect().height * depth : 0) + 1);
  const footAt = Math.min(colFoot, handTop - 12);
  // (the discards' size is worked out from your hand alone, not your called sets: with pm-swap your called sets take
  // that size, so measuring from them made the two resize each other on a loop)
  const handOnlyTop = Math.round(document.getElementById("hand").getBoundingClientRect().top - (pm.ShiftNow || 0) - felt.getBoundingClientRect().top);
  const fitFoot = document.documentElement.classList.contains("pm-swap") ? Math.min(colFoot, handOnlyTop - 12) : footAt;
  const pool = document.getElementById("discards"), key = pool.children.length + "/" + pm.fitTop + "/" + size + (atCorner ? "/" + fitFoot : "")
    + "/" + Math.round(document.querySelector(".seat-top .backs .tile")?.getBoundingClientRect().width || 0);
  if (pm.fitTop != null && pool.dataset.fit !== key) {
    pool.dataset.fit = key;
    const limit = felt.getBoundingClientRect().top + pm.fitTop - 8;
    pool.style.transition = "none";
    // (as big as the opponents' tiles where there's room, never smaller than 20px)
    const oppW = Math.round(document.querySelector(".seat-top .backs .tile")?.getBoundingClientRect().width || 24);
    // (the largest size that fits, from 20px up to that; tried from the size that fitted last time, which usually
    // still does, rather than from the top: each try lays the page out again)
    const hi = Math.max(24, oppW);
    let tried = 0;
    const fits = (dw) => {
      tried = dw;
      pool.style.setProperty("--dw", dw + "px");
      if (atCorner) {
        const top = fitFoot - pool.offsetHeight;
        document.documentElement.style.setProperty("--disc-top", top + "px");
        return top >= (pm.barTop20 ?? pm.barTop) + 144 + 8;
      }
      return pool.getBoundingClientRect().bottom <= limit;
    };
    let dw = Math.min(hi, Math.max(20, pm.fitDw || hi));
    if (fits(dw)) { while (dw < hi && fits(dw + 1)) dw++; }
    else { while (dw > 20 && !fits(dw - 1)) dw--; if (dw > 20) dw--; }
    if (tried !== dw) fits(dw);
    pm.fitDw = dw;
    // (the discards and your called sets trade sizes, so your called sets get the size the
    // discards would have had, and the discards get your called sets' 20px)
    if (document.documentElement.classList.contains("pm-swap")) {
      setVar(document.documentElement, "--pm-swap-w", pool.style.getPropertyValue("--dw"));
      // (...though on a phone 20px was hard to read, so the discards take the largest size, up to 28px, that still
      // leaves room under them for the words and the tile in play above the columns' foot)
      const feltTop = felt.getBoundingClientRect().top, group = 44 + 16 + 112 + 16;
      // (your called sets keep the size they had: it's still worked out as if the discards were 20px)
      pool.style.setProperty("--dw", "20px");
      pm.pool20Bot = pool.getBoundingClientRect().bottom - feltTop;
      // (...and never much smaller than the opponents' tiles: at least 80% of their size, RULES.md 20, even when that
      // leaves the words and the tile in play less room)
      const lo = Math.max(20, Math.ceil(oppW * 0.8));
      let sw = Math.max(28, lo);
      for (; sw > lo; sw--) {
        pool.style.setProperty("--dw", sw + "px");
        if (pool.getBoundingClientRect().bottom - feltTop + group <= footAt) break;
      }
      pool.style.setProperty("--dw", sw + "px");
      if (atCorner) document.documentElement.style.setProperty("--disc-top", fitFoot - pool.offsetHeight + "px");
    }
  }
  // (corner layout: the words and the tile in play sit in the middle of the table's empty space, between the
  // discards and the columns' foot, and follow it as the discards grow a row)
  if (atCorner && document.documentElement.classList.contains("pm-swap")) {
    const poolBot = pool.getBoundingClientRect().bottom - felt.getBoundingClientRect().top;
    // (the words and, when there is one, the tile in play under them, centred together as one group; with no tile in
    // play, just the words. The tile counts at its full size, thickness included, the largest seen on this screen,
    // never as it grows in, so the group doesn't creep while the tile arrives)
    const it = document.querySelector("#bar .inplay .tile"), itH = it ? it.getBoundingClientRect().height : 0;
    if (pm.inplayKey !== innerWidth + "x" + innerHeight) { pm.inplayKey = innerWidth + "x" + innerHeight; pm.inplayH = 0; }
    pm.inplayH = Math.max(pm.inplayH || 0, itH);
    const sayEl = document.querySelector("#bar .say"), sayH = sayEl ? sayEl.offsetHeight : 44;
    // (the dice count too: once thrown, the words and the dice under them are centred together)
    const spot = document.querySelector("#bar.dice-bar .dice-spot"), spotH = spot ? spot.offsetHeight : 0;
    const box = sayH + (it ? 16 + (pm.inplayH ? pm.inplayH * (1 + depth) : 84 + 28) : spotH ? 16 + spotH : 0);
    const bt = Math.max(Math.round(poolBot + 8), Math.round((poolBot + footAt) / 2 - box / 2));
    if (pm.pool20Bot != null) pm.barTop20 = Math.max(Math.round(pm.pool20Bot + 8), Math.round((pm.pool20Bot + footAt) / 2 - box / 2));
    if (pm.barTop !== bt) { pm.barTop = bt; document.documentElement.style.setProperty("--bar-top", bt + "px"); }
  }
  // the player across: their whole row (called sets, flowers, hidden tiles) always fits across the table, edge to
  // edge. A kong (four tiles laid down, then a replacement drawn) makes it longer, so their tiles shrink just enough.
  const topSeat = document.querySelector(".seat-top"), topLine = topSeat && topSeat.querySelector(".line");
  if (topLine) {
    const vis = [...topLine.querySelectorAll(".tile")].filter((t) => t.getClientRects().length);
    const fitKey = vis.length + "/" + topLine.children.length + "/" + size + "/" + pm.cmpSize;
    if (vis.length && topSeat.dataset.fit !== fitKey) {
      topSeat.dataset.fit = fitKey;
      topSeat.style.removeProperty("--seat-w");
      const room = document.querySelector(".table").getBoundingClientRect().width;
      for (let i = 0; i < 4; i++) {
        const span = vis[vis.length - 1].getBoundingClientRect().right - vis[0].getBoundingClientRect().left;
        if (span <= room + 0.5) break;
        const one = (vis.find((t) => t.classList.contains("back")) || vis[0]).getBoundingClientRect().width;
        topSeat.style.setProperty("--seat-w", (one * room / span).toFixed(2) + "px");
      }
    }
  }
  setVar(document.documentElement, "--sheet-h", sheet.offsetHeight + "px");
  // before the dice say who is East, the compass waits out of sight (a class here, not :has(), which Safari
  // doesn't always recheck when the compass is redrawn)
  document.documentElement.classList.toggle("pm-held", !!document.querySelector("#mePlate .pname.held"));
  // the coach's spot: just above a 13-tile hand, worked out once per screen size, so she never moves during a game
  const t = document.querySelector("#hand .tile");
  if (pm.coachSize !== size && t && document.querySelectorAll("#hand .tile").length >= 13) {
    const w13 = Math.min(44, Math.floor(((innerWidth - 16 - 12 * 2) / 13) * 10) / 10);
    pm.coachSize = size;
    document.documentElement.style.setProperty("--coach-b", Math.round(sheet.offsetHeight + t.offsetHeight * (w13 / w - 1)) + "px");
  }
}
// place() runs when something may have moved: after each of the game's renders (ui.js sends "mc:render"), when your
// hand changes, on resize, and while anything on the page transitions or animates; then every 150ms for a moment
// after, so sizes that ease in are followed to the end. When nothing moves it rests (with one look a second, in case).
let until = 0, timer = 0;
function follow() {
  until = performance.now() + 1200;
  if (!timer) timer = setTimeout(function run() { place(); timer = performance.now() < until ? setTimeout(run, 150) : 0; }, 0);
}
document.addEventListener("mc:render", follow);
for (const ev of ["transitionstart", "animationstart", "load"]) document.addEventListener(ev, follow, true);
document.fonts?.ready.then(follow);
setInterval(() => { if (!timer) place(); }, 1000);
// the button along the bottom is always there: a greyed Discard while there's nothing to press
function fillCta() {
  const r = document.querySelector("#bar .act-right");
  if (r && !r.children.length && !document.body.classList.contains("landing"))
    r.innerHTML = '<button type="button" class="btn pm-cta-off" aria-disabled="true">Discard</button>';
}
// tapping the greyed Discard on your turn: your tiles jiggle, to say "tap one of these first"
// (so the button isn't `disabled`, which would swallow the tap; it's only marked as disabled)
document.addEventListener("click", (e) => {
  if (!e.target.closest?.(".pm-cta-off")) return;
  const hand = document.getElementById("hand");
  if (!hand || !hand.querySelector('.tile[aria-disabled="false"]')) return;
  // (the class goes on the page, not the hand: the game rewrites the hand's own classes whenever it redraws)
  const root = document.documentElement;
  root.classList.remove("pm-jiggle"); void hand.offsetWidth; root.classList.add("pm-jiggle");
  navigator.vibrate?.(8);
  clearTimeout(pm.jiggleT); pm.jiggleT = setTimeout(() => root.classList.remove("pm-jiggle"), 600);
});
// where the compass goes, picked for the screen: the corner on an iPhone 15 Pro Max's height (932) or shorter, at
// the top when the screen is taller, with room for it. (The compass on the table is gone; windows wider than 600px
// get the desktop game.)
// (?compass=top|corner forces one, for testing; otherwise always auto)
const asked = new URLSearchParams(location.search).get("compass");
// your called sets at the discards' size and the discards at 20px, at the top of the table (chosen 2026-12-09)
document.documentElement.classList.add("pm-swap");
// (?overlap=tight|slide|scroll: trying ways to keep the side players' tiles in view when yours would cover them)
pm.Overlap = new URLSearchParams(location.search).get("overlap") || "both";   // (slide + scroll unless asked otherwise; ?overlap=none: neither)
const pick = asked === "top" || asked === "corner" ? asked : "auto";
localStorage.removeItem("mc-portrait-layout"); localStorage.removeItem("mc-portrait-compass");
function applyLayout() {
  const v = pm.Pick, use = v === "auto" ? (innerHeight > 932 ? "top" : "corner") : v;
  document.documentElement.classList.toggle("pm-top", use === "top");
  document.documentElement.classList.toggle("pm-corner", use === "corner");
}
pm.Pick = pick; applyLayout();
addEventListener("resize", () => { applyLayout(); follow(); });
addEventListener("DOMContentLoaded", () => {
  // (compass at the top: New game as a + circle, matching Undo and Settings; the words stay for the other layout)
  const nb = document.getElementById("newBtn");
  if (nb && !nb.querySelector(".pm-plus")) {
    nb.setAttribute("aria-label", nb.textContent.trim());
    nb.innerHTML = '<span class="pm-label">' + nb.innerHTML + '</span><svg class="pm-plus" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
  }
  // (the corner layout: New game lives in Settings, as its first row, instead of a button at the top)
  const head = document.querySelector("#settings .settings-head");
  if (head && nb && !document.getElementById("pmNewRow")) {
    head.insertAdjacentHTML("afterend", '<button type="button" class="set-row" id="pmNewRow"><svg class="set-icon" width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><path d="M8 2.5v11M2.5 8h11"/></svg><span class="set-text"><b>New game</b></span></button><hr class="set-sep" id="pmNewSep">');
    document.getElementById("pmNewRow").addEventListener("click", (e) => {
      e.stopPropagation();
      if (!document.getElementById("settings").hidden) document.getElementById("settingsClose").click();
      nb.click();
    });
  }
  const bar = document.getElementById("bar");
  if (bar) new MutationObserver(fillCta).observe(bar, { childList: true });
  const hand = document.getElementById("hand");
  if (hand) new MutationObserver(follow).observe(hand, { childList: true });
  const plate = document.getElementById("mePlate");
  if (plate) new MutationObserver(() => place()).observe(plate, { childList: true, subtree: true });   // (a tile comes or goes: the row refits at once)
  fillCta();
});
  
