# Mahjong Coach: standing rules

Rules Cecilia has set. Every change must keep them. Read this before changing layout, layers, tiles or motion, and
add a rule here (with a check in `tests/run.mjs` where one can be automated) whenever she sets a new one.
`node tests/run.mjs` checks the ones marked ✓ automatically.

## Layers (what draws on top of what)

1. ✓ **The Coach tile is never behind a tile.** She draws over every tile, flat or 3D, resting or flying.
   (3D: she is the last thing drawn, in a pass of her own, `js/tiles3d.js`. Page: `.coach` sits above the 3D canvas.)
2. ✓ **Your own tiles always sit above opponents' tiles** (hand, called sets, and their stand-ins while dealing).
   (Phone layout: `#sheet` above `.table`. 3D: your set is drawn after the table's.)
22. ✓ **Nearer tiles cover the ones behind them.** In the discard pile the front rows sit on top of the rows behind,
   never under them; the same for the wall tile and every tile on the table. (3D: only your own tiles, and a tile
   on its way from you, go in the layer drawn on top; a tile never keeps that once it lands, `js/tiles3d.js`.)

## Phone layout

3. ✓ **There is no white bottom sheet.** Your hand sits straight on the table. `#sheet` is only the container your
   hand sits in: it never has a background, shadow, rounded top or blurred panel, at any width, with or without the
   phone layout loaded.
4. ✓ **Phone layout work never changes the desktop layout.** Every rule in `css/phone-layout.css` starts with
   `html.pm`. The desktop layout stays as it is on the live site.
   (One change she asked for herself, 2026-12-13: the desktop start screen has the name, the line and Start new game
   at the top and the pile below, with the Coach tile in it, as on phones.)
5. ✓ **All three opponents' tiles look about the same size**, in every layout.
6. ✓ **The words on the table stay centred** between the discards and the foot of the side columns; discards are as
   big as fits (up to 28px), never the old fixed 20px.
   (The automatic check covers the discard size only; the centring is checked by eye.)

19. ✓ **On phones, Start new game sits exactly where the game's own bottom buttons do** (Continue, Discard):
    the same side edges, height and distance from the bottom. On Start it stays there and fades (it doesn't slide up
    with the name and the line).

## Tiles

7. ✓ **Never clip tiles.** No box that holds tiles cuts off their edges, thickness or shadows (in Figma too).
   (Checked in the game's styles. Two boxes are allowed to: the whole-screen layer the dealt tiles fly in, a phone
   side column that scrolls when a player's row is too long for the screen, and your part of the phone screen while
   it slides down to tuck your called sets away. Figma is checked by eye.)
20. ✓ **Opponents' tiles and the discards are never drastically different in size.** They needn't match, but on
    phones the discards are always at least 80% of the opponents' tile size, however many rows they fill (they used
    to drop to 20px next to 27px opponents). On computers the discards are a little bigger than the opponents'
    (about 1.2 to 1.4 times), as on the live site.
8. ✓ **In 3D, only the solid tile shows.** The page's flat tiles (including the flat one it throws onto the pile)
   are hidden, so a tile never changes thickness or looks cut off as it lands.
9. ✓ **Opponents' tiles never move or redraw** unless that player lays down a set (chow, peng) or a kong, or it's a
   new deal. Their row only gets longer on a kong (13 tiles to 14). Their draws from the wall are never shown: no
   tile flies to them, their just-drawn tile isn't displayed, and a row never shifts on a draw or discard.
10. **One view everywhere in 3D**: from above and a little in front (30°), the same on every screen. The Coach tile
    is seen from that same angle in the game, so she has the other tiles' proportions and never looks like a
    sticker. Only on the start screen, once she's out of the pile, is she turned to face you (rule 18).
    **The one exception: the shuffle for a new hand is seen straight down from above** (a bird's-eye view), easing
    back to the 30° view as the tiles are dealt to the players.
23. ✓ **A number badge is only ever seen on its tile.** A discard's count (×2) and the wall's tiles-left number are
    stuck to their tile: when the tile moves (slides, flies, settles), the badge moves with it, and when the tile
    isn't shown, neither is its badge. A badge never waits in a spot its tile hasn't reached yet.

## Motion

11. **On a screen change, anything on both screens moves or stays.** It never vanishes and comes back. Things that
    belong only to the next screen wait until that screen has truly started.
24. **Steady, then one at a time** (every animation, not just screen changes). Anything that is on screen before and
    after a change stays perfectly still, or glides to its new place as one piece (a label with its tiles): it never
    fades, flashes, or replays its entrance. What is new comes in one thing at a time, in reading order (her line a
    sentence at a time; then what makes room for the next thing; then that thing; tiles one by one), each once the one
    before has landed, so the eye can follow.
25. **No small moves.** A change that would shift something already on screen by less than about 40px (a line of
    text) doesn't move it at all: it stays where it was (unless that would make things overlap). Only moves big enough
    to be worth watching happen, and they glide. (The walkthrough's tiles: js/learn.js, `MIN_MOVE`.)
16. **Start new game on the start screen** (phones and computers): the name and the line (and on computers the button, which sits
    under them) slide up off the top together, and the pile moves up and becomes the table. The Coach tile starts in the pile and spins out.
18. **The Coach tile on the start screen**: she lies in the pile a good few seconds (about three) before she comes
    out; in the pile she is never upside down (no more than about 40° off upright, so her picture reads); once out
    she is turned to face you, like a tile held face up, with little of her side showing.
26. ✓ **The Coach tile never covers Start new game** (or the name and the line), on any platform or window size: phone,
    computer, the app. Once out of the pile she floats big in the middle across, in the biggest open space between the
    words, the button and the screen's edges, and shrinks to fit it when it's short.
    Measure what you see, not the page's box: in 3D the solid tile's thickness shows above her drawing (`tiles3d.coachBox()`
    gives her real outline on the screen), and check every frame of her spin out, not just where she lands.

## Game

21. ✓ **The dice roll on their own.** Once the table is set up, "Rolling the dice to see who goes first" shows for
    about a second and the dice are thrown, with no button to press. (A little longer, about five seconds, while the
    Coach's first-visit offer to teach is up; while her walkthrough is open they wait.) Continue, after the result,
    is still a button.
15. ✓ **Dice only for a brand new game.** After a hand ends (someone wins, or the wall runs out), Start new game
    deals the next hand with no dice: the result decides the dealer (the dealer stays on their own win or a draw,
    otherwise the deal passes to the next player).

## Coach

12. **No redundant text.** Her sentences never repeat what a card's boxes already show.
13. New coach art updates the button, the panel and the icon, not the link preview.

## Publishing

14. Work goes to `preview`. To live only when asked, and only that thread's commits (cherry-pick).
17. ✓ **Every deploy, Start new game must work.** Before each publish (preview or live), open the start screen
    (`?start`, and `?3d&start`) at phone and computer size, press Start new game, and see the table dealt with no
    errors. Then press it once more on the published site. Press it with a real click at the button's place (not
    a scripted `.click()`, which skips anything lying on top of it), at more than one window size. (The automatic check only covers that the button listens
    from the moment it shows and that the hidden table under the start screen takes no taps; the press itself is done by hand in the browser.)
