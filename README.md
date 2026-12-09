# Mahjong Coach

Hong Kong style Chinese mahjong for one player against three bots (named by seat wind, e.g. "Player 北"), with a coach.
When one of your moves was clearly worse than the best one, the coach chathead (bottom right)
lights up. Tap it to see why, and **Take it back** to replay the move.

Live at https://ceciliayang.com/mahjong-coach (GitHub Pages from this repo's `main`: every push goes live in about a
minute). The website is plain HTML, CSS and JS with no build step. The iPhone app wraps the same files with Capacitor.

## Run it

```bash
python3 -m http.server 3110
```

Then open http://localhost:3110/

## Rules (modelled on mahjong4friends' Chinese / Hong Kong mode)

- 144 tiles: three suits, winds, dragons, plus flowers and seasons (set aside and replaced automatically).
- Four sets and a pair wins. Seven pairs and thirteen orphans count too.
- Peng, kong or win can be claimed from anyone's discard; chow only from the player before you.
  Priority: win > peng/kong > chow.
- The game never suggests a peng, chow or kong. After each discard you press **Continue** (or Space).
  To call, tap tiles in your hand: they lift and Continue becomes **Call**. The game works out whether
  it's a peng, chow or kong and explains if it isn't a valid call. **Mahjong** appears only when you can win.
- **Difficulty** (Settings): Easy bots make looser discards, play no defense and call less; Normal (default)
  play efficient, fast hands with basic defense; Hard defend earlier, keep scoring pairs and take every call
  that speeds them up. In 800-hand simulations a Normal-strength player wins ~45% of hands against Easy
  bots and ~25% against Normal (the fair share at a four-player table); Hard is only slightly tougher.
- A win needs at least 1 fan (`minFan` in `createGame`)..
- The last 14 tiles are the dead wall. A hand with no winner when the live wall runs out is a draw.
- The dealer keeps the deal after a dealer win or a draw. Otherwise it passes, and the round wind
  moves on once every seat has dealt.

## What the coach checks

- **Discards**: shanten (how many tiles from ready) and how many unseen tiles would improve the
  hand after each possible discard. It flags yours when it set you back a step, or when another
  discard had clearly more ways in (at least 4 more, and 25% or more). Dead shapes don't count:
  a 6-8 waiting on a 7 (or a pair waiting on a third copy) is ignored once every copy it needs is
  discarded or called, so throwing it is never flagged as a step back.
- **Defence**: when an opponent shows three sets and you're 2+ from ready, it flags discards
  that aren't safe against them.
- **Claims**: passing on a scoring peng (dragons, your seat wind, the round wind), passing on a
  claim that makes you ready, and claiming when it doesn't get you any closer (opening your hand
  for nothing).
- **Missed wins**: self-drawn or off a discard.
- **Hints**: tap the chathead on your turn, then "What would you do?".

## Files

- `js/engine.js`: tiles, shanten, tile acceptance, winning-hand decomposition, fan scoring
- `js/game.js`: the game state machine (deal, draw, discard, claims, kongs, scoring, dealer rotation)
- `js/strategy.js`: move evaluation shared by the bots and the coach
- `js/coach.js`: reviews your moves and writes the explanations
- `js/tiles.js`: tile names and SVG tile faces
- `js/ui.js`: rendering, input, bot timing, take-backs
- `js/learn.js`: "Learn to play", the walkthrough; `js/practice.js`: the practice hand after it
- `js/phone-layout.js` + `css/phone-layout.css`: the phone layout, laid over the bottom sheet (index.html picks it)
- `css/style.css`: all styles

Features still being worked on (`FEATURES` at the top of js/ui.js) are on for the preview site and this computer only,
or anywhere with `?learn` (for example). Going live with one is turning it on there.

## Before each commit

```bash
node scripts/stamp.mjs
```

Stamps index.html with every file's version (`?v=`), so phones fetch whatever changed. Nobody bumps `?v=` by hand.
It runs by itself before each commit (`.githooks/pre-commit`), once a copy of the repo has it turned on with
`git config core.hooksPath .githooks`. Cherry-picks skip it: after cherry-picking commits onto `main`, run it there.

```bash
node tests/run.mjs
```

The automatic checks: the stamps are up to date, the practice hand still ends in your win, and bot games play to the end.

The game in progress is saved in this browser (localStorage). Coach notes and take-backs last
until you reload.

`?autoplay` plays your seat automatically with occasional deliberate mistakes. It's for testing the
flow and the coach's notes.
`?sandbox` is a normal game for manual testing. Both test modes save to their own slot, so they
never touch your real game or your settings.

## The iPhone app

The same files, wrapped with Capacitor 8 (`ios/`, bundle id `com.ceciliayang.mahjongcoach`, iPhone only).
`scripts/build-app.sh` copies the game into `www/` with bundled fonts and adds `js/native-boot.js`, which marks
the page `.native` and backs up every save to the app's own storage (restored if iOS clears the web view's).
`js/native.js` adds haptics. On the website neither does anything.

```bash
export PATH=$HOME/.local/node/bin:$PATH DEVELOPER_DIR=$HOME/Downloads/Xcode.app/Contents/Developer
npm run build:app && npx cap sync ios
xcodebuild -project ios/App/App.xcodeproj -scheme App -destination 'platform=iOS Simulator,name=iPhone 17' -derivedDataPath ios/DerivedData build
```

The app icon is a placeholder (`ios/App/App/Assets.xcassets/AppIcon.appiconset`).

## 3D

The first 3D version (3d.html, Three.js and Rapier) is kept in `archive/3d-v1/` for reference, off the game's pages:
the next one starts from scratch. The libraries stay in `js/lib/` (the dice use them).
