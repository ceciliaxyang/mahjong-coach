// Stamps index.html with each file's version, so a phone fetches every file that changed and keeps the rest cached.
// Nobody bumps ?v= by hand any more: each file's version is the first 8 characters of its git id (it changes only when
// the file does).
//   - every script under js/ gets an entry in the page's import map ("./js/engine.js" -> "./js/engine.js?v=…"), so the
//     scripts' own imports ("./engine.js") stay plain and each file is always loaded under one address
//   - the stylesheets, js/phone-layout.js and js/ui.js (loaded by <link>/<script> tags, which the import map
//     doesn't cover) get their ?v= written straight into those tags
//
//   node scripts/stamp.mjs            stamps index.html from the files as they are now
//   node scripts/stamp.mjs --staged   (the pre-commit hook, .githooks/pre-commit) from the files about to be committed,
//                                     and puts the stamped index.html into that commit
//   node scripts/stamp.mjs --check    says whether index.html is up to date, changes nothing
import { execFileSync } from "child_process";
import { readFileSync, writeFileSync, readdirSync, existsSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const git = (args, input) => execFileSync("git", args, { cwd: root, input, encoding: "utf8", maxBuffer: 64 << 20 });
const mode = process.argv[2] || "";
const staged = mode === "--staged";

// the files: every script in js/ and js/lib/, every stylesheet in css/
const list = (dir, ext) => existsSync(join(root, dir)) ? readdirSync(join(root, dir)).filter((f) => f.endsWith(ext)).map((f) => `${dir}/${f}`).sort() : [];
const scripts = [...list("js", ".js"), ...list("js/lib", ".js")];
const sheets = list("css", ".css");

// each file's version: its staged git id (--staged), else the id of the file as it is now
const ids = {};
if (staged) {
  for (const line of git(["ls-files", "-s", "--", ...scripts, ...sheets]).split("\n").filter(Boolean)) {
    const [meta, path] = line.split("\t");
    ids[path] = meta.split(" ")[1];
  }
}
const loose = [...scripts, ...sheets].filter((p) => !ids[p]);
if (loose.length) git(["hash-object", "--", ...loose]).trim().split("\n").forEach((id, i) => { ids[loose[i]] = id; });
const v = (path) => ids[path].slice(0, 8);

// the bare names the game's own scripts import three.js and Rapier by
const BARE = {
  "three": "js/lib/three.module.min.js",
  "three/addons/geometries/RoundedBoxGeometry.js": "js/lib/RoundedBoxGeometry.js",
  "rapier": "js/lib/rapier.es.js",
};
const START = "<!-- stamp:start (made by scripts/stamp.mjs on each commit: don't edit by hand) -->";
const END = "<!-- stamp:end -->";

function stamp(html) {
  const entries = [
    ...Object.entries(BARE).filter(([, p]) => ids[p]).map(([name, p]) => [name, `./${p}?v=${v(p)}`]),
    ...scripts.map((p) => [`./${p}`, `./${p}?v=${v(p)}`]),
  ];
  const map = `${START}\n<script type="importmap">\n{ "imports": {\n${entries.map(([a, b]) => `  ${JSON.stringify(a)}: ${JSON.stringify(b)}`).join(",\n")}\n} }\n</script>\n${END}`;
  const at = html.indexOf(START), to = html.indexOf(END);
  if (at < 0 || to < at) throw new Error("index.html has no stamp:start / stamp:end markers");
  html = html.slice(0, at) + map + html.slice(to + END.length);
  // the tags the import map doesn't cover (outside the map itself)
  const head = html.slice(0, html.indexOf(START)), tail = html.slice(html.indexOf(END));
  const tag = (s) => s.replace(/((?:js|css)\/[\w./-]+\.(?:js|css))(\?v=[\w]+)?(?=["'])/g, (m, p) => (ids[p] ? `${p}?v=${v(p)}` : m));
  return tag(head) + html.slice(html.indexOf(START), html.indexOf(END)) + tag(tail);
}

const file = join(root, "index.html");
const now = readFileSync(file, "utf8"), made = stamp(now);
if (mode === "--check") {
  if (made !== now) { console.error("stamp: index.html is out of date: run node scripts/stamp.mjs"); process.exit(1); }
  console.log("stamp: index.html is up to date");
  process.exit(0);
}
if (made !== now) writeFileSync(file, made);
if (staged) {
  // the copy of index.html going into the commit gets the same stamp (and only the stamp: any other change to
  // index.html that isn't staged stays out of the commit)
  let inIndex = null;
  try { inIndex = git(["show", ":index.html"]); } catch { /* not in git yet */ }
  if (inIndex !== null) {
    const next = stamp(inIndex);
    if (next !== inIndex) {
      const blob = git(["hash-object", "-w", "--stdin"], next).trim();
      git(["update-index", "--cacheinfo", `100644,${blob},index.html`]);
    }
  }
}
console.log(made !== now ? "stamp: index.html stamped" : "stamp: index.html already up to date");
