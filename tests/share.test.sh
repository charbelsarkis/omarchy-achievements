#!/bin/bash
# Regression tests for share.py. Run: bash tests/share.test.sh
# Uses a throwaway state directory and Pictures, and stubs for the clipboard,
# notifications and xdg-user-dir: sends no notification, leaves the clipboard alone.
set -u
here=$(cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d)
trap 'chmod -R u+w "$tmp" 2>/dev/null; rm -rf "$tmp"' EXIT
export XDG_STATE_HOME="$tmp"
real_rsvg=$(command -v rsvg-convert)
mkdir -p "$tmp/bin" "$tmp/Pictures"
# wl-copy: keeps what it was given, exits with $WLCOPY_RC (0 by default).
cat >"$tmp/bin/wl-copy" <<SH
#!/bin/bash
cat >"$tmp/clipboard"
exit \${WLCOPY_RC:-0}
SH
cat >"$tmp/bin/xdg-user-dir" <<SH
#!/bin/bash
echo "$tmp/Pictures"
SH
# Records each notification's argv, one argument per line.
cat >"$tmp/bin/omarchy-notification-send" <<SH
#!/bin/bash
printf '%s\n' "\$@" >"$tmp/notification"
SH
# rsvg-convert that notes when two renders overlap.
cat >"$tmp/bin/rsvg-convert" <<SH
#!/bin/bash
[[ -e "$tmp/rendering" ]] && echo overlap >>"$tmp/overlaps"
touch "$tmp/rendering"
sleep \${RSVG_DELAY:-0}
"$real_rsvg" "\$@"; rc=\$?
rm -f "$tmp/rendering"
exit \$rc
SH
chmod +x "$tmp/bin/"*
export PATH="$tmp/bin:$PATH"
cards="$tmp/charbel.achievements/cards"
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
"$here/share.py" copy onlyone >/dev/null 2>&1
check "wrong argument count" '(($? == 2))'

# --- One render at a time, and a wallpaper decoded once within budget ------
mkdir -p "$tmp/omarchy/current"
magick -size 1600x900 gradient:navy-orange "$tmp/wall.png"
ln -sfn "$tmp/wall.png" "$tmp/omarchy/current/background"
rm -f "$cards"/.wall-*
"$here/share.py" render "$(card wall-a)" >/dev/null
check "the blurred wallpaper is cached" '(( $(ls "$cards"/.wall-*.jpg 2>/dev/null | wc -l) == 1 ))'
first=$(stat -c %Y.%i "$cards"/.wall-*.jpg)
"$here/share.py" render "$(card wall-b)" >/dev/null
check "the next card reuses it" '[[ $(stat -c %Y.%i "$cards"/.wall-*.jpg) == "$first" ]]'

rm -f "$tmp/overlaps"
pids=()
for i in 1 2 3 4 5; do RSVG_DELAY=0.3 "$here/share.py" render "$(card "burst-$i")" >/dev/null & pids+=($!); done
ok=1; for p in "${pids[@]}"; do wait "$p" || ok=0; done
check "a burst of renders all succeed" '((ok))'
check "a burst of renders never overlaps" '[[ ! -e $tmp/overlaps ]]'
check "a burst leaves no temporary files" '[[ -z $(ls -A "$cards" | grep -e "\.part$") ]]'

python3 -I - "$here/share.py" "$cards" <<'PY' || fail=1
import importlib.util, sys, os, fcntl, time
spec = importlib.util.spec_from_file_location("share", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
cards = sys.argv[2]
for name in os.listdir(cards):
    if name.startswith(".wall-"): os.unlink(os.path.join(cards, name))
# Over the pixel budget: a plain card, and nothing decoded or cached.
m.MAX_WALL_PIXELS = 1000
assert m.wallpaper_uri() == "", "a wallpaper over the pixel budget is left out"
assert not [n for n in os.listdir(cards) if n.startswith(".wall-")], "nothing cached for it"
m.MAX_WALL_PIXELS = 40_000_000
m.MAX_WALL_BYTES = 10
assert m.wallpaper_uri() == "", "a wallpaper over the size budget is left out"
m.MAX_WALL_BYTES = 64 * 1024 * 1024
assert m.wallpaper_uri().startswith("data:image/jpeg;base64,"), "within budget it is used"
# Another render holds the lock: this one waits, then draws a plain card.
fd = os.open(os.path.join(cards, ".render.lock"), os.O_RDWR | os.O_CREAT)
fcntl.flock(fd, fcntl.LOCK_EX)
m.LOCK_WAIT = 0.3
def boom(): raise AssertionError("no wallpaper decode without the lock")
m.wallpaper_uri = boom
d = m.data_from('{"id":"locked-out","name":"x"}')
t = time.monotonic()
out = m.render(d)
assert out and os.path.getsize(out) > 0, "still renders a card"
assert time.monotonic() - t < 10, "does not wait forever"
os.close(fd)
PY

# --- Files appear whole, and never through a planted link -------------------
echo keep >"$tmp/victim"
ln -sfn "$tmp/victim" "$cards/planted.png"
"$here/share.py" render "$(card planted)" >/dev/null
check "a render replaces a planted symlink, not its target" '[[ $(cat "$tmp/victim") == keep && -f $cards/planted.png && ! -L $cards/planted.png ]]'
check "cards directory is private" '[[ $(stat -c %a "$cards") == 700 ]]'

# --- Share: saving and copying, each reported on its own --------------------
pics="$tmp/Pictures/Achievements"
out=$("$here/share.py" card "$(card share-me)")
check "card reports where it saved" '[[ $out == *"saved	$pics/share-me.png"* ]]'
check "card reports the copy" '[[ $out == *"copied	1"* ]]'
check "the clipboard got the card" 'cmp -s "$tmp/clipboard" "$cards/share-me.png"'
out=$("$here/share.py" card "$(card share-me)")
check "the same card again reuses its file" '[[ $out == *"saved	$pics/share-me.png"* && ! -e $pics/share-me-2.png ]]'

echo mine >"$pics/other.png"
out=$("$here/share.py" card "$(card other)")
check "an existing file in Pictures is kept" '[[ $(cat "$pics/other.png") == mine && $out == *"saved	$pics/other-2.png"* ]]'
ln -sfn "$tmp/victim" "$pics/linked.png"
out=$("$here/share.py" card "$(card linked)")
check "a symlink in Pictures is not followed" '[[ $(cat "$tmp/victim") == keep && $out == *"saved	$pics/linked-2.png"* ]]'
check "Pictures has no temporary files" '[[ -z $(ls -A "$pics" | grep -e "\.part$") ]]'

out=$(WLCOPY_RC=1 "$here/share.py" card "$(card no-clip)")
check "a failed copy is reported as not copied" '[[ $out == *"copied	0"* && $out == *"saved	$pics/no-clip.png"* ]]'
chmod 500 "$pics"
out=$(WLCOPY_RC=1 "$here/share.py" card "$(card nowhere)"); rc=$?
check "neither saved nor copied is reported, not hidden" '((rc == 0)) && [[ $out == *"saved	"$'"'"'\n'"'"'* && $out == *"copied	0"* ]]'
out=$("$here/share.py" card "$(card copied-only)")
check "copied but not saved" '[[ $out == *"copied	1"* && $(sed -n "s/^saved\t//p" <<<"$out") == "" ]]'
chmod 700 "$pics"

# The notification's Share button says what actually happened.
"$here/share.py" render "$(card notify-me)" >/dev/null
WLCOPY_RC=1 "$here/share.py" copy "$cards/notify-me.png" '{"notCopied":"NOT COPIED","savedOnly":"Saved at %1"}'
check "notification says the copy failed" 'grep -qx "NOT COPIED" "$tmp/notification" && grep -qx "Saved at .*/notify-me\.png" "$tmp/notification"'
"$here/share.py" copy "$cards/notify-me.png" "Old title" "Old body %1"
check "the older argument form still works" 'grep -qx "Old title" "$tmp/notification"'
"$here/share.py" unlock "$(card unlock-me)"
check "the unlock notification carries every share string" 'tail -n1 "$tmp/notification" | jq -e "has(\"notCopied\") and has(\"savedOnly\") and has(\"failed\")" >/dev/null'

((fail)) && exit 1
echo "share tests passed"
