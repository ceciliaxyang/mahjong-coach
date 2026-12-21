#!/bin/sh
# Copies just the game's own files into www/, the folder Capacitor packs into the iPhone app.
# Left out: art/ (drafts), og/ (the link preview), tools/ (coach-copy tools), which are for working on the game.
# The app's fonts are bundled (fonts/, the same files as Mahjong Setup's): its page loads fonts/fonts.css instead of
# Google Fonts, so it starts at once and works offline. Inter isn't bundled: on an iPhone the interface is SF Pro.
# (If a tile ever gets a new character, fonts/ needs that character too: see fonts/fonts.css.)
set -e
cd "$(dirname "$0")/.."
rm -rf www && mkdir -p www/css www/js/lib www/fonts www/sfx
# (and no pinch-zoom in the app: the website keeps it)
perl -ne 's|initial-scale=1.0, viewport-fit=cover|initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover|; next if /fonts\.(googleapis|gstatic)\.com/; s|(<link rel="stylesheet" href="css/tile-materials.css[^"]*">)|<link rel="stylesheet" href="fonts/fonts.css">\n$1|; print' index.html > www/index.html
cp css/*.css www/css/
cp fonts/*.woff2 fonts/fonts.css www/fonts/
cp js/*.js www/js/
cp sfx/*.mp3 www/sfx/   # the tile, mixing and dice recordings (js/sound.js)
cp js/lib/*.js js/lib/room.png www/js/lib/   # Three.js and Rapier (the 3D tiles and dice) and the room the tiles reflect
cp -R img www/img   # the coaches' pictures (js/coach-art.js)
# the app always has the 3D tiles (the website has them unless ?no3d)
perl -pi -e 's|if \(!new URLSearchParams\(location.search\).has\("no3d"\)\) \{|if (true) {|; s|// \(3D tiles always, unless \?no3d\)|// (the app: always 3D)|' www/index.html
# the app-only start-up script goes first in <head>: it marks the page .native and keeps a copy of every save
perl -0pi -e 's|<head>\n|<head>\n<script src="js/native-boot.js"></script>\n|' www/index.html
grep -q "native-boot.js" www/index.html || { echo "build-app: native-boot.js is missing from www/index.html" >&2; exit 1; }
grep -q "googleapis" www/index.html && { echo "build-app: a Google Fonts link is still in www/index.html" >&2; exit 1; }
grep -q "fonts/fonts.css" www/index.html || { echo "build-app: the bundled fonts link is missing from www/index.html" >&2; exit 1; }
grep -q "the app: always 3D" www/index.html || { echo "build-app: the 3D switch in www/index.html didn't change" >&2; exit 1; }
grep -q "user-scalable=no" www/index.html ||{ echo "build-app: the app's viewport line didn't change" >&2; exit 1; }
echo "www/ ready: $(ls www/js | wc -l | tr -d ' ') scripts, $(ls www/fonts/*.woff2 | wc -l | tr -d ' ') fonts"
