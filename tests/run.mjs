// The game's automatic checks: node tests/run.mjs (from the repo's folder). Prints each check, and ends with an error if
// any failed. Needs no browser: it checks the parts of the game that don't touch the page.
//   - index.html's version stamps are up to date (scripts/stamp.mjs)
//   - the practice hand ("Learn to play") is rigged the same way every time, and still ends in your win
//   - whole games between four bots play to the end, with no tile lost or doubled
import { execFileSync } from "child_process";
import { readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import * as G from "../js/game.js";
import * as St from "../js/strategy.js";
import * as Practice from "../js/practice.js";
import * as Coach from "../js/coach.js";
import { kindOf, countsOf, shanten } from "../js/engine.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
let failed = 0;
function check(name, fn) {
  try { fn(); console.log(`ok    ${name}`); }
  catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); }
}
function assert(ok, msg) { if (!ok) throw new Error(msg); }
const sorted = (a) => [...a].sort((x, y) => x - y);
// every tile id in the game, wherever it is (should be each id once)
const allTiles = (s) => [...s.wall, ...s.players.flatMap((pl) => [...pl.hand, ...pl.melds.flatMap((m) => m.tiles), ...pl.flowers, ...pl.discards.filter((d) => !d.taken).map((d) => d.id)])];   // (a discard someone took is in their set)
// the deal as it is when the dice step starts: East's 14th tile is held back on top of the wall (ui.js holdBack)
const held = (s) => { s.wall.unshift(s.players[s.dealer].hand.pop()); return s; };
const noDoubles = (s, msg) => { const a = allTiles(s); assert(new Set(a).size === a.length, `${msg}: a tile is in two places`); };

check("index.html's version stamps are up to date (else: node scripts/stamp.mjs)", () => {
  try { execFileSync("node", [join(root, "scripts/stamp.mjs"), "--check"], { stdio: "pipe" }); }
  catch (e) { throw new Error(String(e.stdout || e.stderr || e.message).trim()); }
});

// a script with a mistake in its wording stops the whole game from starting (a blank page), so every one must read
check("every script in js/ reads without a syntax error", () => {
  const files = execFileSync("ls", [join(root, "js")]).toString().split("\n").filter((f) => f.endsWith(".js"));
  const bad = files.filter((f) => { try { execFileSync("node", ["--check", join(root, "js", f)], { stdio: "pipe" }); return false; } catch { return true; } });
  assert(!bad.length, `syntax error in: ${bad.join(", ")}`);
});

// with 1-2-3-4, throwing the 1 still leaves a 2-3-4 run: the coach mustn't say the 1 "was part of your 1-2-3 run"
check("coach: the end of four in a row is 'touching' the other three, not part of a run", () => {
  const c = Array(34).fill(0), unseen = Array(34).fill(4);
  for (const k of [0, 1, 2, 3]) c[k] = 1;
  const one = Coach.roleOf(0, c, unseen).text, four = Coach.roleOf(3, c, unseen).text;
  assert(one.startsWith("touching your 2-3-4 run"), `1 of 1-2-3-4 says: ${one}`);
  assert(four.startsWith("touching your 1-2-3 run"), `4 of 1-2-3-4 says: ${four}`);
  c[3] = 0;
  assert(Coach.roleOf(0, c, unseen).text === "part of your 1-2-3 run", "a plain 1-2-3 should still be 'part of your run'");
});

// The standing rules (RULES.md) that can be checked from the files alone
const read = (f) => readFileSync(join(root, f), "utf8");
check("rule 1: the Coach tile is drawn last, over every tile (3D), and sits above the 3D canvas (page)", () => {
  const t = read("js/tiles3d.js"), lastDraw = t.slice(t.lastIndexOf("renderer.clearDepth()"));
  assert(/show\(0, false\)[\s\S]*show\(1, false\); coachSet\.show\(true\); renderer\.render/.test(t.slice(t.indexOf("renderer.clearDepth()"))) && !/show\(\d, true\)|blobs\.mesh\.visible = true/.test(lastDraw),
    "js/tiles3d.js: the last thing drawn must be the Coach tile alone, after the depth is cleared");
  const canvasZ = +t.match(/\.t3d \{[^}]*z-index: (\d+)/)[1], coachZ = Math.min(...[...read("css/style.css").matchAll(/^\.coach \{[^}]*z-index: (\d+)/gm)].map((m) => +m[1]));
  assert(coachZ > canvasZ, `the Coach (z-index ${coachZ}) must sit above the 3D tiles (z-index ${canvasZ})`);
});
check("rule 2: on phones your own tiles (#sheet) sit above the table", () => {
  const c = read("css/phone-layout.css");
  const z = (sel) => Math.max(...[...c.matchAll(new RegExp("^html\\.pm\\.pm2 " + sel + " \\{[^}]*z-index: (\\d+)", "gm"))].map((m) => +m[1]));
  assert(z("\\.sheet") > z("\\.table"), `#sheet (z-index ${z("\\.sheet")}) must be above .table (z-index ${z("\\.table")})`);
});
check("rule 22: in 3D a tile is drawn in your layer only while it's yours or flying from you, never kept", () => {
  const t = read("js/tiles3d.js");
  assert(!/o\.mine = o\.mine \|\|/.test(t), "js/tiles3d.js: a tile must not keep being drawn as yours after it lands (o.mine = o.mine || …)");
  assert(/const layer = o\.mine \|\| \(o\.fly && o\.from\) \? 1 : 0/.test(t), "js/tiles3d.js: your layer must be your tiles, or a tile flying from you");
});
check("rule 3: there is no white bottom sheet", () => {
  const c = read("css/style.css");
  assert(!/\.sheet::(before|after)/.test(c), "css/style.css: .sheet must have no ::before/::after panel");
  for (const m of c.matchAll(/(^|[\s,}])\.sheet\s*\{([^}]*)\}/g))
    assert(!/background(-color)?:(?!\s*none)|box-shadow|border-radius|backdrop-filter/.test(m[2]), `css/style.css: .sheet must stay a plain container, found: ${m[2].trim().slice(0, 90)}`);
});
check("rule 4: every phone-layout rule applies only to the phone layout (html.pm)", () => {
  const c = read("css/phone-layout.css").replace(/\/\*[\s\S]*?\*\//g, "");
  for (const m of c.matchAll(/(^|\})\s*([^{}@]+)\{/g))
    for (const sel of m[2].split(",")) assert(/^\s*(html\.pm|from|to|\d+%)|[.#]pm/.test(sel), `css/phone-layout.css: "${sel.trim().slice(0, 80)}" must start with html.pm (or name a piece only the phone layout makes: .pm-…, #pm…)`);
});
const noComments = (c) => c.replace(/\/\*[\s\S]*?\*\//g, "");
const decls = (c, prop) => [...noComments(c).matchAll(new RegExp("(?<![\\w-])" + prop + ":\\s*([^;}]+)", "g"))].map((m) => m[1].trim());
check("rule 5: all three opponents' tiles are set to one size, in every layout", () => {
  const c = read("css/style.css"), ph = read("css/phone-layout.css");
  for (const prop of ["--top-w", "--side-w"]) {
    for (const v of decls(c, prop)) assert(v === "var(--opp)", `css/style.css: ${prop} must be var(--opp) (the one size for every opponent), found "${v}"`);
  }
  assert(decls(ph, "--top-w").every((v) => v === "var(--opp-top)") && decls(ph, "--side-w").every((v) => v === "var(--opp-side)"),
    "css/phone-layout.css: --top-w / --side-w must come from --opp-top / --opp-side");
  assert(/^html\.pm\.pm2 \{ --opp-side: var\(--opp-top\); \}/m.test(ph), "css/phone-layout.css: the side players' size must be the top player's (html.pm.pm2 { --opp-side: var(--opp-top); })");
  assert(decls(ph, "--opp-side").filter((v) => v !== "var(--opp-top)").length <= 1, "css/phone-layout.css: --opp-side is given a size of its own in more than the one base line");
  for (const f of ["js/phone-layout.js", "js/ui.js", "js/deal-anim.js"])
    assert(!/["'`]--(top-w|side-w|opp-side)["'`]/.test(read(f)), `${f}: must not size one opponent's tiles on its own`);
});
check("rule 6: on phones the discards take the largest size that fits, up to 28px, not a fixed 20px", () => {
  const j = read("js/phone-layout.js");
  assert(/let sw = Math\.max\(28, lo\);\s*for \(; sw > lo; sw--\)/.test(j), "js/phone-layout.js: the discards must try sizes from 28px down, stopping at the first that fits");
});
check("rule 20: on phones the discards never shrink below 80% of the opponents' tile size", () => {
  const j = read("js/phone-layout.js");
  assert(/const lo = Math\.max\(20, Math\.ceil\(oppW \* 0\.8\)\);[\s\S]{0,80}for \(; sw > lo; sw--\)/.test(j), "js/phone-layout.js: the discards' smallest size must be 80% of the opponents' tiles (lo), not a flat 20px");
});
check("rule 21: the dice roll on their own, with no Roll the dice button", () => {
  const u = read("js/ui.js");
  assert(/const auto = btn === "Roll the dice";\s*if \(auto\) btn = null;/.test(u), "js/ui.js: diceAsk must turn Roll the dice into an automatic roll (no button)");
  assert(/setTimeout\(roll, offerOpen \? 5000 : AUTO_ROLL_MS\)/.test(u) && /const AUTO_ROLL_MS = (\d+);/.test(u) && +u.match(/const AUTO_ROLL_MS = (\d+);/)[1] <= 2000, "js/ui.js: the dice must roll by themselves about a second after the table is set up");
});
check("rule 7: no box that holds tiles clips them", () => {
  const HOLDS = /(^|[^\w-])(\.(hand|exposed|discards|dstack|seat|seat-\w+|line|sheet|table|felt|center|me|melds|flowers|wall|page)|#(hand|sheet|table|discards|meExposed))(?![\w-])/;
  // (a phone side column that scrolls when a row is too long for the screen; and your part of the phone screen while
  // it can slide down to tuck your called sets away: its clip starts well outside the box)
  const ALLOWED = ["html.pm .seat.pm-scroll .line", "html.pm.pm-can-slide .sheet > .me", "html.pm.pm-tucked .sheet > .me"];
  for (const f of ["css/style.css", "css/phone-layout.css", "index.html"]) {
    for (const m of noComments(read(f)).matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (!/(^|[;\s])(overflow(-[xy])?:\s*(hidden|auto|scroll|clip)|clip-path:(?!\s*none)|contain:\s*[^;]*paint)/.test(m[2])) continue;
      for (const sel of m[1].split(",").map((x) => x.trim())) {
        const subject = sel.split(/[\s>+~]+/).pop();   // (the box the rule styles, not what it sits inside)
        assert(!HOLDS.test(subject) || ALLOWED.includes(sel), `${f}: "${sel.slice(0, 80)}" holds tiles and must not clip them (overflow / clip-path)`);
      }
    }
  }
});
check("rule 19: on phones Start new game sits where the game's bottom buttons do", () => {
  const ph = noComments(read("css/phone-layout.css"));
  const game = ph.match(/html\.pm\.pm2 \.bar \.act-right \{([^}]*)\}/), start = ph.match(/html\.pm\.pm2 \.deal-layer > \.deal-start \{([^}]*)\}/);
  assert(game && start, "css/phone-layout.css: the game's buttons (.bar .act-right) and Start new game (.deal-layer > .deal-start) must both be placed");
  const val = (b, prop) => (b.match(new RegExp("(?<![\\w-])" + prop + ":\\s*([^;]+)")) || [])[1]?.trim();
  for (const prop of ["left", "right", "bottom"]) assert(val(game[1], prop) === val(start[1], prop), `Start new game's ${prop} (${val(start[1], prop)}) must be the game buttons' (${val(game[1], prop)})`);
  assert(val(start[1], "height") === (ph.match(/html\.pm\.pm2 \.bar \.act-right \.btn \{[^}]*height:\s*([^;]+)/) || [])[1]?.trim(), "Start new game must be as tall as the game's buttons");
});
check("rule 26: on the start screen the Coach tile is placed in an open space between the words and Start new game, and shrinks to fit it", () => {
  const d = read("js/deal-anim.js");
  assert(/RULES\.md 26/.test(d), "js/deal-anim.js: the start screen's Coach placement must name rule 26");
  assert(/const boxes = \(words \|\| \[\]\)[^\n]*getBoundingClientRect/.test(d) && /edges\[i \+ 1\] - edges\[i\] > bottom - top/.test(d), "js/deal-anim.js: the Coach tile must be placed in the biggest gap between the words and the button");
  assert(/if \(L\.H > bottom - top\) \{ W = /.test(d), "js/deal-anim.js: the Coach tile must shrink to fit the gap");
  assert(/coach\.style\.top = `\$\{\(top \+ bottom - L\.H\) \/ 2 - L\.up\}px`/.test(d), "js/deal-anim.js: the Coach tile must sit in the middle of that gap");
  assert(/solid \? 0\.15 \* w : 0/.test(d), "js/deal-anim.js: in 3D the solid tile's thickness, which shows above her drawing, must be counted");
});
check("rule 8: in 3D the page's flat thrown tile is hidden", () => {
  assert(/html\.t3 body > \.tile, html\.t3 body > \.fly-shadow \{ visibility: hidden !important; \}/.test(read("index.html")), "index.html: the flat flying tile and its shadow must be hidden in 3D");
});

check("rule 23: in 3D a number badge rides on its tile while the tile moves, and hides with it", () => {
  const t = read("js/tiles3d.js"), place = t.match(/function placeBadges\(\) \{[\s\S]*?\n  \}/)[0];
  assert(/RULES\.md: a badge is only ever seen on its tile/.test(place), "js/tiles3d.js: placeBadges must follow each badge's tile");
  assert(/o\.hidden \|\| o\.away\) return null/.test(place) && /o\.cur\.p\)\.project\(camera\)/.test(place), "js/tiles3d.js: a badge must hide with its tile and move by as much as the tile is still away from its place");
  assert(/c\.style\.left = `\$\{r\.left \+ off\[i\]\[0\]\}px`/.test(place), "js/tiles3d.js: the badge's copy must be placed where its tile is now");
});

check("rule 9: opponents' draws are never shown, and their face-down tiles only move on a set, a kong or a deal", () => {
  const t = read("js/tiles3d.js");
  assert(!/startsWith\("seat"\)[^\n]*fly\(o, wall\.to/.test(t), "js/tiles3d.js: an opponent's tile must never fly in from the wall");
  assert(/RULES\.md 9[\s\S]*laidDown[\s\S]*o\.fly = null/.test(t), "js/tiles3d.js: the guard that holds opponents' face-down tiles still is missing");
  assert(/html\.t3 \.seat \.backs \.tile\.back:last-child:nth-child\(3n \+ 2\) \{ display: none; \}/.test(t) && /html\.pm\.pm2 \.seat \.backs \.tile\.back:last-child:nth-child\(3n \+ 2\) \{ display: none; \}/.test(read("css/phone-layout.css")), "an opponent's just-drawn tile must stay hidden (3D and phone layout)");
});

check("rule 15: after a finished hand the next one is dealt with no dice, and the result picks the dealer", () => {
  assert(/async function newGame\(\) \{[^}]*state\.phase === "over" && state\.result\) return startNextHand\(\);/.test(read("js/ui.js")), "js/ui.js: newGame must hand a finished hand on to startNextHand (no dice)");
  const body = read("js/ui.js").match(/async function startNextHand\(\) \{[\s\S]*?\n\}/)[0];
  assert(!/diceHooks/.test(body), "js/ui.js: startNextHand must not play the dice step");
  const next = (dealer, result) => { const s = G.createGame({}); s.dealer = dealer; s.roundStartDealer = 0; s.result = result; G.nextHand(s); return s.dealer; };
  assert(next(1, { type: "win", winner: 1 }) === 1, "the dealer keeps the deal on their own win");
  assert(next(1, { type: "draw" }) === 1, "the dealer keeps the deal on a draw");
  assert(next(1, { type: "win", winner: 3 }) === 2, "the deal passes on when someone else wins");
});
check("rule 17: Start new game listens from the moment it shows (before anything it could wait on)", () => {
  const d = read("js/deal-anim.js"), made = d.indexOf('btn.textContent = "Start new game"');
  assert(made > 0, "the start screen has no Start new game button");
  const rest = d.slice(made), listen = rest.indexOf('btn.addEventListener("click"'), firstWait = rest.indexOf("await ");
  assert(listen > 0 && listen < firstWait, "the button must take its click before the first await after it's made");
  assert(/body\.landing \.table, body\.landing \.table \* \{ pointer-events: none !important; \}/.test(read("css/style.css")),
    "the hidden table under the start screen must not take taps (it once covered the button)");
});
check("the practice hand is rigged: your 13, and the 14th on top of the wall", () => {
  for (let n = 0; n < 50; n++) {
    const s = held(G.createGame());
    const count = allTiles(s).length;
    Practice.rig(s);
    assert(JSON.stringify(sorted(s.players[0].hand.map(kindOf))) === JSON.stringify(sorted(Practice.HAND.slice(0, 13))), "your hand isn't the practice hand");
    assert(kindOf(s.wall[0]) === Practice.HAND[13], "the 14th tile isn't on top of the wall");
    assert(allTiles(s).length === count, "the number of tiles changed");
    noDoubles(s, "after rigging");
  }
});

check("each scripted throw comes from the right player", () => {
  for (let n = 0; n < 50; n++) {
    const s = held(G.createGame());
    Practice.rig(s);
    for (const t of Practice.THROWS) {
      const id = Practice.give(s, t.p, t.k);
      assert(id !== null && kindOf(id) === t.k, `Player ${t.p} couldn't throw kind ${t.k}`);
      assert(s.players[t.p].hand.includes(id), `the tile for Player ${t.p} isn't in their hand`);
      s.players[t.p].hand.splice(s.players[t.p].hand.indexOf(id), 1);   // (thrown)
      s.players[t.p].discards.push({ id, taken: false });
      noDoubles(s, `after Player ${t.p}'s throw`);
    }
  }
});

check("the practice hand ends in your win: peng the Red dragon, chow the 9 Bamboo, win on the last throw", () => {
  // you throw the three lone tiles (9 Characters, North and West), take the Red dragon and the 9 Bamboo
  let hand = Practice.HAND.filter((k, i) => i !== Practice.HAND.indexOf(8) && i !== Practice.HAND.indexOf(30) && i !== Practice.HAND.indexOf(29));
  const calls = Practice.THROWS.filter((t) => t.call);
  for (const t of calls) for (const k of t.call) hand.splice(hand.indexOf(k), 1);
  const last = Practice.THROWS[Practice.THROWS.length - 1].k;
  assert(shanten(countsOf([...hand, last]), calls.length) === -1, "the last throw doesn't complete your hand");
  for (const t of Practice.THROWS.slice(0, -1)) assert(shanten(countsOf([...hand, t.k]), calls.length) !== -1 || t.call, `an earlier throw (kind ${t.k}) would already win`);
});

check("20 whole games between four bots play to the end", () => {
  for (let n = 0; n < 20; n++) {
    const s = G.createGame({ noFlowers: n % 2 === 0 });
    const count = allTiles(s).length;
    for (let step = 0; s.phase !== "over"; step++) {
      assert(step < 5000, "the game never ended");
      if (s.phase === "draw") G.drawTurn(s);
      else if (s.phase === "act") {
        const p = s.current, a = St.botAct(s, p, G.actOptions(s, p));
        if (a.type === "tsumo") G.tsumo(s, p);
        else if (a.type === "kong") G.declareKong(s, p, a.k, a.kongType);
        else G.discard(s, p, a.id);
      } else if (s.phase === "claim") {
        for (const q of Object.keys(s.claim.options)) if (!s.claim.responses[q]) G.respond(s, +q, St.botClaim(s, +q, s.claim.options[q]));
        G.resolveClaims(s);
      } else throw new Error(`unknown phase ${s.phase}`);
    }
    assert(allTiles(s).length === count, "a tile went missing");
    noDoubles(s, "at the end");
  }
});

console.log(failed ? `\n${failed} check(s) failed` : "\nall checks passed");
process.exit(failed ? 1 : 0);
