// The game's automatic checks: node tests/run.mjs (from the repo's folder). Prints each check, and ends with an error if
// any failed. Needs no browser: it checks the parts of the game that don't touch the page.
//   - index.html's version stamps are up to date (scripts/stamp.mjs)
//   - the practice hand ("Learn to play") is rigged the same way every time, and still ends in your win
//   - whole games between four bots play to the end, with no tile lost or doubled
import { execFileSync } from "child_process";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import * as G from "../js/game.js";
import * as St from "../js/strategy.js";
import * as Practice from "../js/practice.js";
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
