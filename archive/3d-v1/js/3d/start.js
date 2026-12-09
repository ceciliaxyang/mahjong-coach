// The 3D version of the game (3d.html). Gets the 3D tiles ready, then starts the ordinary game (js/ui.js), which hands its
// tiles over to them. If 3D is slow to arrive the game starts with its ordinary tiles, and 3D joins in once it's here; if it
// can't load, or stops, the ordinary tiles carry on. ?no3d plays without it; ?fps shows the frame rate.
const root = document.documentElement, Q = new URLSearchParams(location.search);
const me = window.mahjong3d = { on: false, game: null, drawn() {}, deal: null, intro: null };
let tries = 0;
async function load() {
  tries++;
  const { makeTable } = await import("./table.js");
  const table = await makeTable({ game: () => me.game?.(), lost });
  // not in the middle of a deal: the drawn one finishes first
  while (me.game?.()?.dealing) await new Promise((r) => setTimeout(r, 300));
  Object.assign(me, { on: true, drawn: table.drawn, deal: table.deal, intro: table.intro });
  root.classList.add("gl3");
  table.drawn([]);
}
// an iPhone can take 3D away to save memory: back to the ordinary tiles, and try again (three times at most)
function lost() {
  Object.assign(me, { on: false, deal: null, intro: null });
  root.classList.remove("gl3");
  if (tries < 3) setTimeout(() => load().catch((e) => console.error(e)), 1500);
}
const ready = Q.has("no3d") ? Promise.resolve() : load().catch((e) => { console.error(e); });
await Promise.race([ready, new Promise((r) => setTimeout(r, 6000))]);
root.classList.remove("wait3d");
await import("../ui.js");
document.getElementById("wait3d")?.remove();
