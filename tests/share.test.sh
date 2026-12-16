#!/bin/bash
# Regression tests for share.py. Run: bash tests/share.test.sh
# Uses a throwaway state directory; sends no notification, leaves the clipboard alone.
set -u
here=$(cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export XDG_STATE_HOME="$tmp"
fail=0
check() { if eval "$2"; then :; else echo "FAIL: $1"; fail=1; fi; }
card() { # <id> [name] [body]
  jq -cn --arg id "$1" --arg name "${2:-24 Hours of Le Mans}" --arg body "${3:-Every hour of the day.}" \
    '{id:$id, glyph:"󰶓", levelGlyph:"󰔸", kicker:"Legendary achievement unlocked",
      name:$name, body:$body, rarity:"legendary", rarityLabel:"Legendary",
      keys:{rarity:"rarity", level:"level", unlocked:"unlocked"}, level:"Gold", count:21, total:64,
      date:"16 Dec 2026", mask:("10" * 32), index:3, brand:"Desktop Achievements", command:"--unlocked x"}'
}

out=$("$here/share.py" render "$(card le-mans)")
check "renders a card" '[[ $out == "$tmp/charbel.achievements/cards/le-mans.png" && -s $out ]]'
check "card is 1200x630" '[[ $(magick identify -format "%wx%h" "$out") == 1200x630 ]]'

# Markup in the text must come out as text: unescaped, rsvg would refuse the SVG.
out=$("$here/share.py" render "$(card evil '<script>alert(1)</script> & "quotes"' '<image href="file:///etc/passwd"/>')")
check "markup-shaped text renders" '[[ -s $out ]]'
python3 -I - "$here/share.py" <<'PY' || fail=1
import importlib.util, sys
spec = importlib.util.spec_from_file_location("share", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
d = m.data_from('{"id":"x","name":"<b>&</b>","body":"<image href=\\"x\\"/>","glyph":"<","mask":"10<1","index":"9e9","rarity":"<evil>"}')
svg = m.card_svg(d)
assert "<b>" not in svg and "&lt;b&gt;&amp;&lt;/b&gt;" in svg, "name escaped"
assert '<image href="x"' not in svg, "body escaped"
assert d["mask"] == "" and d["index"] == -1 and d["rarity"] == "common", "bounded"
assert m.data_from('{"id":"x","index":9999}')["index"] == 127, "index capped"
PY

for id in "../x" "A" "" "a b" "$(printf 'x%.0s' {1..60})"; do
  "$here/share.py" render "$(card "$id")" >/dev/null 2>&1
  check "render refuses id [$id]" '(($? == 2))'
  "$here/share.py" unlock "$(card "$id")" >/dev/null 2>&1
  check "unlock refuses id [$id] before notifying" '(($? == 2))'
done
"$here/share.py" render 'not json' >/dev/null 2>&1
check "refuses malformed JSON" '(($? == 2))'
"$here/share.py" render '[1,2]' >/dev/null 2>&1
check "refuses a non-object" '(($? == 2))'

"$here/share.py" copy /etc/passwd t b >/dev/null 2>&1
check "copy refuses files outside the cards" '(($? == 1))'
"$here/share.py" copy "$tmp/charbel.achievements/cards/../x.png" t b >/dev/null 2>&1
check "copy refuses traversal" '(($? == 1))'
"$here/share.py" nonsense >/dev/null 2>&1
check "unknown mode" '(($? == 2))'
"$here/share.py" copy too few >/dev/null 2>&1
check "wrong argument count" '(($? == 2))'

((fail)) && exit 1
echo "share tests passed"
