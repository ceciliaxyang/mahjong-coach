# The first 3D version (archived 9 Dec 2026)

3d.html played the real game with Three.js tiles and Rapier physics drawn over the page's own tiles. The game's layout
and features have moved on since, so the next 3D version starts from scratch; this is kept for reference only.
It no longer runs from here (its paths expect the repo's top folder, and ui.js no longer hands over to it).

- `3d.html`, `scripts/build-3d.sh`, `js/3d/head.html`: the page, made from index.html
- `js/3d/start.js`: loaded the 3D tiles, then the game
- `js/3d/heap.js`: the physics (spilling, mixing, how a thrown tile lands); `js/3d/material.js`: the tile material
- `lab/`: the earlier 3D trial and the start-screen ideas that led into 3d.html
- `js/3d/table.js` (drawing the tiles where the page put them) is still at its old place, js/3d/table.js, because it
  had unsaved edits when this was archived; move it here once those are settled
