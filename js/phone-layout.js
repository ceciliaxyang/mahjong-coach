// The phone layout (phones 600px wide or less; index.html loads it, with css/phone-layout.css, first in <head>):
// from Figma 2690:108612, Settings and the compass along the top, the table in the middle, and your hand with the
// move's buttons along the bottom. It's laid over the game's own phone layout (the bottom sheet), which is still
// there underneath: Settings -> Developer -> "Bottom sheet layout" (or ?phone=sheet) turns this off.
// The game itself is unchanged; css/phone-layout.css replaces the phone layout's rules, and place() below positions
// a few pieces. (Was the portrait prototype, portrait.html + lab/portrait.css.) Bump both ?v= in index.html with
// each change to this file or the stylesheet, so phones get it at once.
document.documentElement.classList.add("pm", "pm2");
// the table (ui.js) lays itself out as on a computer (the move stays on the table) but with the phone's compass;
// everything else (the start screen, the deal) still sees a phone
const mm = matchMedia.bind(window), stub = (m, q) => ({ matches: m, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
window.matchMedia = (q) => {
  // (the caller: the first game script on the stack, in Chrome's and Safari's stack formats alike)
  const caller = (new Error().stack || "").split("\n").find((l) => /\/js\/(?!phone-layout)[\w-]+\.js/.test(l)) || "";
  if (!/\/js\/ui\.js/.test(caller)) return mm(q);
  return /max-width: 600px/.test(q) && !/orientation/.test(q) ? stub(false, q) : /orientation: landscape/.test(q) ? stub(true, q) : mm(q);
};
// no "First time playing?" offer in this layout (yet: the walkthrough was made for the bottom sheet): the game reads
// the walkthrough as already taken. (The setting isn't saved back, so the bottom sheet layout still offers it.)
const PREFS = /^mahjong-coach:(test-)?prefs$/, get = Storage.prototype.getItem, set = Storage.prototype.setItem;
Storage.prototype.getItem = function (k) {
  const v = get.call(this, k);
  if (!PREFS.test(k)) return v;
  let o = {}; try { o = JSON.parse(v) || {}; } catch {}
  if (!o.learnTaken) Object.assign(o, { learnTaken: true, pmLearn: true });
  return JSON.stringify(o);
};
Storage.prototype.setItem = function (k, v) {
  if (PREFS.test(k)) { try { const o = JSON.parse(v); if (o.pmLearn) { delete o.learnTaken; delete o.pmLearn; } v = JSON.stringify(o); } catch {} }
  return set.call(this, k, v);
};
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
  document.documentElement.style.setProperty("--pm-edge-l", edgeL + "px");
  document.documentElement.style.setProperty("--pm-edge-r", edgeR + "px");
  const most = Math.max(2, document.querySelectorAll("#hand .tile").length);
  const w = Math.min(44, Math.floor(((innerWidth - edgeL - edgeR - (most - 1) * 2) / most) * 10) / 10);
  document.documentElement.style.setProperty("--hand-w", w + "px");
  // The compass's spot: the group (compass 102 + 29 + two lines 44 + 16 + tile in play 84 = 275) centred on the side
  // columns, or a little lower if that leaves no room for one row of full-size discards above it (24px tiles, 46 tall,
  // + 12). Worked out once per screen size, so called sets lengthening a column never move it.
  // (compass at the top of the page: only the words and the tile in play, 44 + 16 + 84 = 144, centred there)
  // (compass in the corner: the same group 16px above the columns' middle, the discards along the table's bottom)
  const atTop = document.documentElement.classList.contains("pm-top"), atCorner = document.documentElement.classList.contains("pm-corner");
  const size = innerWidth + "x" + innerHeight + (atTop ? "t" : atCorner ? "c" : ""), L = document.querySelectorAll(".seat-left .tile");
  // (and again whenever the side players' tile size changes, as it does while their size eases in)
  // (corner layout: also once your hand has settled, which decides how high the table goes)
  const handReady = atCorner && document.querySelectorAll("#hand .tile").length >= 13 && !document.body.classList.contains("dealing");
  const cmpKey = size + "/" + ((b) => b ? Math.round(b.getBoundingClientRect().height) : 0)(document.querySelector(".seat-left .backs .tile")) + (handReady ? "/h" : "");
  if (window.__cmpSize !== cmpKey && L.length) {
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
    window.__cmpTop = Math.max(58, Math.round(mid - 275 / 2 - ft));
    window.__barTop = atTop ? Math.max(58, Math.round(mid - 144 / 2 - ft)) : atCorner ? Math.max(0, Math.round(mid - 144 / 2 - 16 - ft))
      : window.__cmpTop + 102 + 29;
    window.__fitTop = atTop ? window.__barTop : window.__cmpTop;
    window.__colBot = Math.round(L[L.length - 1].getBoundingClientRect().bottom - ft);   // (the 13-tile column's foot)
    window.__cmpSize = cmpKey;
    document.documentElement.style.setProperty("--cmp-top", window.__cmpTop + "px");
    document.documentElement.style.setProperty("--bar-top", window.__barTop + "px");
  }
  // When your tiles would cover the side players' columns (short phones), one of three ways to keep them in view,
  // tried out with ?overlap=tight|slide|scroll|both (the default)|none: the columns' face-down tiles stack tighter, your tiles slide down out
  // of the way (a grabber; they come back on your turn), or the columns scroll. Your tiles' top: your called sets
  // or, without any, your hand.
  {
    const root = document.documentElement, mode = window.__pmOverlap, me = document.querySelector(".sheet > .me");
    const exp = document.querySelector(".me .exposed"), handEl = document.getElementById("hand");
    // (how far your tiles are slid down at this very moment: mid-slide that's only part of the way, so measuring as
    // if they'd arrived would jolt everything placed from them)
    const shift = me ? new DOMMatrix(getComputedStyle(me).transform).m42 || 0 : 0;
    window.__pmShiftNow = shift;
    const mineTop = Math.min(exp && exp.querySelector(".tile") ? exp.getBoundingClientRect().top : Infinity, handEl.getBoundingClientRect().top) - shift;
    const limit = mineTop - 12;
    // (slide + scroll together, ?overlap=both: the columns scroll above your tiles, and open up full length while
    // your tiles are slid down)
    const isScroll = mode === "scroll" || mode === "both", isSlide = mode === "slide" || mode === "both";
    const peekTile = handEl.querySelector(".tile");
    // (slid down: down to just above the grabber, where it ends up, not where it is mid-slide)
    const scrollLimit = mode === "both" && window.__pmTucked && root.classList.contains("pm-can-slide") && peekTile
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
    window.__pmOver = over;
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
      const toggle = () => { window.__pmTucked = !window.__pmTucked; window.__pmAuto = false; place(); };
      // a tap, or a drag down (or up), slides them; tapping your tiles while they're down brings them back
      let y0 = null;
      g.addEventListener("pointerdown", (e) => { y0 = e.clientY; g.setPointerCapture(e.pointerId); });
      g.addEventListener("pointerup", (e) => { const dy = y0 == null ? 0 : e.clientY - y0; y0 = null;
        if (Math.abs(dy) < 8 || (dy > 0) !== !!window.__pmTucked) toggle(); });
      me.addEventListener("click", (e) => { if (window.__pmTucked && !e.target.closest(".pm-grab")) { e.stopPropagation(); e.preventDefault(); toggle(); } }, true);
    }
    if (yourTurn && window.__pmTucked && !window.__pmWasTurn) window.__pmTucked = false;
    window.__pmWasTurn = yourTurn;
    const tucked = !!(canSlide && window.__pmTucked);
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
    if (d !== window.__pmTuck) { window.__pmTuck = d; root.style.setProperty("--pm-tuck", d + "px"); }
    root.classList.toggle("pm-tucked", tucked);
  }
  // the discards: as big as fits above the compass (see below for the sizes); in the corner layout, standing on the
  // columns' foot and as big as fits under the tile in play
  // (and never lower than 12px above your hand, where the columns reach it on a short screen)
  const expEl = document.querySelector(".me .exposed");
  const handTop = Math.round(Math.min(expEl && expEl.querySelector(".tile") ? expEl.getBoundingClientRect().top : Infinity,
    document.getElementById("hand").getBoundingClientRect().top) - (window.__pmShiftNow || 0) - felt.getBoundingClientRect().top);
  // (bottom-aligned with the columns: their last tile's thickness, --depth × its height, counts as part of it; the
  // discards' own box already includes theirs, plus 1px)
  const sideT = document.querySelector(".seat-left .tile"), depth = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--depth")) || 0;
  const footAt = Math.min(Math.round((window.__colBot ?? 0) + (sideT ? sideT.getBoundingClientRect().height * depth : 0) + 1), handTop - 12);
  const pool = document.getElementById("discards"), key = pool.children.length + "/" + window.__fitTop + "/" + size + (atCorner ? "/" + footAt : "")
    + "/" + Math.round(document.querySelector(".seat-top .backs .tile")?.getBoundingClientRect().width || 0);
  if (window.__fitTop != null && pool.dataset.fit !== key) {
    pool.dataset.fit = key;
    const limit = felt.getBoundingClientRect().top + window.__fitTop - 8;
    pool.style.transition = "none";
    // (as big as the opponents' tiles where there's room, never smaller than 20px)
    const oppW = Math.round(document.querySelector(".seat-top .backs .tile")?.getBoundingClientRect().width || 24);
    for (let dw = Math.max(24, oppW); dw >= 20; dw--) {
      pool.style.setProperty("--dw", dw + "px");
      if (atCorner) {
        const top = footAt - pool.offsetHeight;
        document.documentElement.style.setProperty("--disc-top", top + "px");
        if (top >= window.__barTop + 144 + 8) break;
      } else if (pool.getBoundingClientRect().bottom <= limit) break;
    }
    // (the discards and your called sets trade sizes, so your called sets get the size the
    // discards would have had, and the discards get your called sets' 20px)
    if (document.documentElement.classList.contains("pm-swap")) {
      document.documentElement.style.setProperty("--pm-swap-w", pool.style.getPropertyValue("--dw"));
      pool.style.setProperty("--dw", "20px");
      if (atCorner) document.documentElement.style.setProperty("--disc-top", footAt - pool.offsetHeight + "px");
    }
  }
  // (corner layout: the words and the tile in play sit in the middle of the table's empty space, between the
  // discards and the columns' foot, and follow it as the discards grow a row)
  if (atCorner && document.documentElement.classList.contains("pm-swap")) {
    const poolBot = pool.getBoundingClientRect().bottom - felt.getBoundingClientRect().top;
    // (the words and the tile, counting the tile's thickness under its face: 144px plus about a third of its height)
    // (the tile in play counts at its full size, the largest seen on this screen, never as it grows in or while there's
    // none: otherwise the words would move up and down from one step to the next)
    const it = document.querySelector("#bar .inplay .tile"), itH = it ? it.getBoundingClientRect().height : 0;
    if (window.__inplayKey !== innerWidth + "x" + innerHeight) { window.__inplayKey = innerWidth + "x" + innerHeight; window.__inplayH = 0; }
    window.__inplayH = Math.max(window.__inplayH || 0, itH);
    const box = 144 + (window.__inplayH ? window.__inplayH * depth : 28);
    const bt = Math.max(Math.round(poolBot + 8), Math.round((poolBot + footAt) / 2 - box / 2));
    if (window.__barTop !== bt) { window.__barTop = bt; document.documentElement.style.setProperty("--bar-top", bt + "px"); }
  }
  // the player across: their whole row (called sets, flowers, hidden tiles) always fits across the table, edge to
  // edge. A kong (four tiles laid down, then a replacement drawn) makes it longer, so their tiles shrink just enough.
  const topSeat = document.querySelector(".seat-top"), topLine = topSeat && topSeat.querySelector(".line");
  if (topLine) {
    const vis = [...topLine.querySelectorAll(".tile")].filter((t) => t.getClientRects().length);
    const fitKey = vis.length + "/" + topLine.children.length + "/" + size + "/" + window.__cmpSize;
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
  document.documentElement.style.setProperty("--sheet-h", sheet.offsetHeight + "px");
  // before the dice say who is East, the compass waits out of sight (a class here, not :has(), which Safari
  // doesn't always recheck when the compass is redrawn)
  document.documentElement.classList.toggle("pm-held", !!document.querySelector("#mePlate .pname.held"));
  // the coach's spot: just above a 13-tile hand, worked out once per screen size, so she never moves during a game
  const t = document.querySelector("#hand .tile");
  if (window.__coachSize !== size && t && document.querySelectorAll("#hand .tile").length >= 13) {
    const w13 = Math.min(44, Math.floor(((innerWidth - 16 - 12 * 2) / 13) * 10) / 10);
    window.__coachSize = size;
    document.documentElement.style.setProperty("--coach-b", Math.round(sheet.offsetHeight + t.offsetHeight * (w13 / w - 1)) + "px");
  }
}
setInterval(place, 150);
// the button along the bottom is always there: a greyed Discard while there's nothing to press
function fillCta() {
  const r = document.querySelector("#bar .act-right");
  if (r && !r.children.length && !document.body.classList.contains("landing"))
    r.innerHTML = '<button type="button" class="btn pm-cta-off" disabled aria-disabled="true">Discard</button>';
}
// where the compass goes, picked for the screen: the corner on an iPhone 15 Pro Max's height (932) or shorter, at
// the top when the screen is taller, with room for it. (The compass on the table is gone; windows wider than 600px
// get the desktop game.)
// (?compass=top|corner forces one, for testing; otherwise always auto)
const asked = new URLSearchParams(location.search).get("compass");
// your called sets at the discards' size and the discards at 20px, at the top of the table (chosen 2026-12-09)
document.documentElement.classList.add("pm-swap");
// (?overlap=tight|slide|scroll: trying ways to keep the side players' tiles in view when yours would cover them)
window.__pmOverlap = new URLSearchParams(location.search).get("overlap") || "both";   // (slide + scroll unless asked otherwise; ?overlap=none: neither)
const pick = asked === "top" || asked === "corner" ? asked : "auto";
localStorage.removeItem("mc-portrait-layout"); localStorage.removeItem("mc-portrait-compass");
function applyLayout() {
  const v = window.__pmPick, use = v === "auto" ? (innerHeight > 932 ? "top" : "corner") : v;
  document.documentElement.classList.toggle("pm-top", use === "top");
  document.documentElement.classList.toggle("pm-corner", use === "corner");
}
window.__pmPick = pick; applyLayout();
addEventListener("resize", () => { const was = document.documentElement.className; applyLayout(); if (document.documentElement.className !== was) place(); });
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
  if (hand) new MutationObserver(() => place()).observe(hand, { childList: true });
  const plate = document.getElementById("mePlate");
  if (plate) new MutationObserver(() => place()).observe(plate, { childList: true, subtree: true });   // (a tile comes or goes: the row refits at once)
  fillCta();
});
  
