#!/bin/sh
# Makes 3d.html (the 3D version of the game) from index.html, so the two never drift apart. Run it after changing index.html.
# The page is the same except: its saves go in their own slot, and js/3d/start.js gets the 3D tiles ready before the game starts.
set -e
cd "$(dirname "$0")/.."
perl -0pe '
  BEGIN { local $/; open(F, "js/3d/head.html") or die; $head = <F>; close F; }
  s|<meta charset="UTF-8">\n|<meta charset="UTF-8">\n$head|;
  s|<title>[^<]*</title>|<title>Mahjong Coach in 3D</title>|;
  s|<!-- link previews.*?(?=<!-- Tile characters)||s;
  s|<body>\n|<body>\n<div class="deal-layer" id="wait3d"><h1 class="landing-title">Mahjong Coach</h1></div>\n|;
  s|<script type="module" src="js/ui.js"></script>|<script type="module" src="js/3d/start.js"></script>|;
' index.html > 3d.html
grep -q 'js/3d/start.js' 3d.html && grep -q 'mahjong-coach-3d:' 3d.html || { echo "build-3d: index.html has changed shape; 3d.html is wrong" >&2; exit 1; }
! grep -q 'src="js/ui.js"' 3d.html
echo "3d.html ready"
