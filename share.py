#!/usr/bin/env -S python3 -I
"""Share cards for Desktop Achievements.

    share.py unlock <json>   Render the card and announce it: a notification
                             showing the card, with a button that copies it.
    share.py card <json>     Render the card and copy it; print where it was
                             saved. No notification: the achievements card
                             shows the result itself.
    share.py copy <png> <strings-json>
                             Copy a rendered card to the clipboard and save it
                             to Pictures (the notification's Share button), and
                             say which of the two worked.
    share.py render <json>   Only render; print the PNG path (for tests).

<json> comes from Service.qml. Every value in it is bounded and escaped here,
and every program is run with an argv list: nothing is ever handed to a shell.

Resources: one card renders at a time (a lock in the cards directory, shared
by every copy of this script), the wallpaper is decoded at most once per
wallpaper and under a fixed pixel, memory and time budget, and a wallpaper
over that budget gives a plain card instead. Files appear only whole: each
is written to a private temporary file and moved into place, and a card saved
to Pictures never replaces a file that is already there.
"""

import base64
import contextlib
import errno
import fcntl
import hashlib
import html
import math
import random
import json
import os
import re
import shutil
import stat
import subprocess
import sys
import tempfile
import textwrap
import time

HOME = os.path.expanduser("~")
STATE_HOME = os.environ.get("XDG_STATE_HOME") or os.path.join(HOME, ".local", "state")
CARDS_DIR = os.path.join(STATE_HOME, "charbel.achievements", "cards")
THEME_DIR = os.path.join(STATE_HOME, "omarchy", "current")
OMARCHY_PATH = os.environ.get("OMARCHY_PATH") or "/usr/share/omarchy"
SELF = os.path.realpath(__file__)

W, H = 1200, 630
FONT = "JetBrainsMono Nerd Font, JetBrainsMono NF, monospace"
CHAR = 0.6  # JetBrains Mono advance, in em
ID_RE = re.compile(r"^[a-z0-9-]{1,48}$")
HEX_RE = re.compile(r"^#[0-9a-fA-F]{6}$")

# The wallpaper budget. A wallpaper over it is left out of the card.
MAX_WALL_BYTES = 64 * 1024 * 1024
MAX_WALL_SIDE = 16384
MAX_WALL_PIXELS = 40_000_000           # 8K is 33 MP
MAX_WALL_CACHE_BYTES = 4 * 1024 * 1024  # the blurred 1200x630 JPEG
MAX_CARD_BYTES = 16 * 1024 * 1024
# ImageMagick's own hard limits, so a file whose header lies still can't take
# more: past these the decode fails at once instead of spilling to disk.
MAGICK_LIMITS = ["-limit", "memory", "256MiB", "-limit", "map", "512MiB", "-limit", "disk", "0",
                 "-limit", "width", str(MAX_WALL_SIDE), "-limit", "height", str(MAX_WALL_SIDE),
                 "-limit", "list-length", "4", "-limit", "thread", "2", "-limit", "time", "20"]
LOCK_WAIT = 45  # seconds to wait for another render before drawing a plain card


def s(value, limit=200):
    """A bounded plain string from untrusted JSON."""
    if value is None:
        return ""
    return str(value).replace("\n", " ").strip()[:limit]


def x(value):
    """Escaped for SVG text and attributes."""
    return html.escape(value, quote=True)


def n(value, low, high, default=0):
    try:
        return max(low, min(high, int(value)))
    except (TypeError, ValueError):
        return default


# --- Theme -----------------------------------------------------------------

DEFAULTS = {
    "background": "#1a1b26", "foreground": "#c0caf5", "accent": "#7aa2f7", "muted": "#565f89",
    "lighter_background": "#24283b", "darker_background": "#16161e",
    "blue": "#7aa2f7", "magenta": "#bb9af7", "yellow": "#e0af68", "green": "#9ece6a",
}


def theme():
    colors = dict(DEFAULTS)
    border = []
    try:
        with open(os.path.join(THEME_DIR, "theme", "colors.toml"), encoding="utf-8") as f:
            for line in f.read().splitlines()[:400]:
                m = re.match(r'^\s*([a-z_0-9]+)\s*=\s*"([^"]{0,200})"', line)
                if not m:
                    continue
                key, value = m.groups()
                if HEX_RE.match(value):
                    colors[key] = value.lower()
                elif key in ("hyprland_active_border", "hyprland_inactive_border"):
                    found = ["#" + c[:6] for c in re.findall(r"rgba?\(([0-9a-fA-F]{6,8})\)", value)][:4]
                    if key == "hyprland_active_border":
                        border = found
                    elif found:
                        colors["inactive"] = found[0]
    except OSError:
        pass
    colors["border"] = border or [colors["accent"]]
    return colors


def rarity_color(colors, rarity):
    return {
        "legendary": colors["yellow"],
        "epic": colors["magenta"],
        "rare": colors["blue"],
    }.get(rarity, colors["foreground"])


def wallpaper_within_budget(path, size):
    """Whether the wallpaper's header promises a decode within the budget.
    Reads the header only (-ping); MAGICK_LIMITS backs this up during the decode."""
    if size <= 0 or size > MAX_WALL_BYTES:
        return False
    try:
        out = subprocess.run(["magick", "identify", *MAGICK_LIMITS, "-ping", "-format", "%w %h", path + "[0]"],
                             capture_output=True, text=True, timeout=5, check=True).stdout
        w, h = (int(v) for v in out.split()[:2])
    except (subprocess.SubprocessError, OSError, ValueError):
        return False
    return 0 < w <= MAX_WALL_SIDE and 0 < h <= MAX_WALL_SIDE and w * h <= MAX_WALL_PIXELS


def wallpaper_uri():
    """The current wallpaper, cover-cropped, softly blurred, as a data URI.

    Decoded once per wallpaper: the blurred result is kept in the cards
    directory, keyed by the file's identity, so a run of unlocks reuses it.
    Called only while holding the render lock."""
    link = os.path.join(THEME_DIR, "background")
    path = os.path.realpath(link)
    if not re.search(r"\.(png|jpe?g|webp|avif|bmp|gif)$", path, re.I):
        return ""
    try:
        st = os.stat(path)
    except OSError:
        return ""
    if not stat.S_ISREG(st.st_mode):
        return ""
    key = hashlib.sha256(f"v1\0{path}\0{st.st_dev}\0{st.st_ino}\0{st.st_size}\0{st.st_mtime_ns}".encode()).hexdigest()[:24]
    cached = os.path.join(CARDS_DIR, f".wall-{key}.jpg")
    out = read_private(cached, MAX_WALL_CACHE_BYTES)
    if out is None:
        if not shutil.which("magick") or not wallpaper_within_budget(path, st.st_size):
            return ""
        try:
            out = subprocess.run(
                ["magick", *MAGICK_LIMITS, "-define", f"jpeg:size={W * 2}x{H * 2}", path + "[0]",
                 "-resize", f"{W}x{H}^", "-gravity", "center", "-extent", f"{W}x{H}",
                 "-resize", "25%", "-blur", "0x5", "-resize", "400%", "-quality", "82", "jpg:-"],
                capture_output=True, timeout=25, check=True).stdout
        except (subprocess.SubprocessError, OSError):
            return ""
        if not out or len(out) > MAX_WALL_CACHE_BYTES:
            return ""
        # Only the current wallpaper's blur is kept.
        for name in os.listdir(CARDS_DIR):
            if name.startswith(".wall-") and name.endswith(".jpg") and name != os.path.basename(cached):
                with contextlib.suppress(OSError):
                    os.unlink(os.path.join(CARDS_DIR, name))
        with contextlib.suppress(OSError):
            write_atomic(cached, out)
    return "data:image/jpeg;base64," + base64.b64encode(out).decode("ascii")


def glyph_uri(glyph, color, size):
    """A Nerd Font icon as a trimmed PNG: centred by its pixels, not its advance."""
    if not glyph or not shutil.which("magick") or not shutil.which("fc-match"):
        return ""
    try:
        font = subprocess.run(["fc-match", "-f", "%{file}", "JetBrainsMono Nerd Font:style=Regular"],
                              capture_output=True, text=True, timeout=5).stdout.strip()
        if not font:
            return ""
        # label: reads @file and %-escapes; the glyph is at most a few characters
        # and is escaped the same way share cards escape their text.
        text = glyph.replace("%", "%%")
        if text.startswith("@"):
            text = " " + text
        out = subprocess.run(["magick", *MAGICK_LIMITS, "-background", "none", "-fill", color, "-font", font,
                              "-pointsize", str(size), "label:" + text, "-trim", "+repage", "png:-"],
                             capture_output=True, timeout=10, check=True).stdout
    except (subprocess.SubprocessError, OSError):
        return ""
    return "data:image/png;base64," + base64.b64encode(out).decode("ascii") if out else ""


def png_size(uri):
    """Width and height from a PNG data URI's header."""
    try:
        raw = base64.b64decode(uri.split(",", 1)[1][:64])
        return int.from_bytes(raw[16:20], "big"), int.from_bytes(raw[20:24], "big")
    except (IndexError, ValueError):
        return 0, 0


def omarchy_logo(fill, x0, y0, height):
    """Omarchy's wordmark from the installed logo.svg, in the theme's colour."""
    try:
        with open(os.path.join(OMARCHY_PATH, "logo.svg"), encoding="utf-8") as f:
            raw = f.read(200000)
    except OSError:
        return "", 0
    m = re.search(r'<svg[^>]*viewBox="0 0 ([0-9.]+) ([0-9.]+)"[^>]*>(.*)</svg>', raw, re.S)
    if not m:
        return "", 0
    vw, vh, inner = float(m.group(1)), float(m.group(2)), m.group(3)
    if re.search(r"<(script|image|foreignObject|use)\b|href", inner, re.I):
        return "", 0
    inner = re.sub(r'fill="#[0-9a-fA-F]{3,6}"', f'fill="{fill}"', inner)
    width = height * vw / vh
    return (f'<svg x="{x0}" y="{y0}" width="{width:.1f}" height="{height}" viewBox="0 0 {vw:g} {vh:g}">'
            f"{inner}</svg>"), width


# --- Layout ----------------------------------------------------------------

def fit(text, width_px, sizes, max_lines):
    """The largest font size whose wrapped lines fit; the last line ellipsised.
    Key combinations (Super + Shift + W) never break across lines."""
    text = re.sub(r"\s\+\s", "\u00a0+\u00a0", text)
    for size in sizes:
        chars = max(8, int(width_px / (size * CHAR)))
        lines = textwrap.wrap(text, chars) or [""]
        if len(lines) <= max_lines:
            return size, lines
    size = sizes[-1]
    chars = max(8, int(width_px / (size * CHAR)))
    lines = textwrap.wrap(text, chars)[:max_lines]
    if lines:
        lines[-1] = lines[-1][: chars - 1].rstrip() + "…"
    return size, lines


def stepped(cx, cy, half, step):
    """A square with notched pixel corners, like the letters of Omarchy's logo."""
    x0, y0, x1, y1 = cx - half, cy - half, cx + half, cy + half
    pts = [(x0 + step, y0), (x1 - step, y0), (x1 - step, y0 + step), (x1, y0 + step),
           (x1, y1 - step), (x1 - step, y1 - step), (x1 - step, y1), (x0 + step, y1),
           (x0 + step, y1 - step), (x0, y1 - step), (x0, y0 + step), (x0 + step, y0 + step)]
    return " ".join(f"{px:.0f},{py:.0f}" for px, py in pts)


def text(x0, y0, value, size, fill, weight="normal", anchor="start", opacity=1, spacing=0, extra=""):
    return (f'<text x="{x0:.1f}" y="{y0:.1f}" font-family="{FONT}" font-size="{size}" font-weight="{weight}" '
            f'text-anchor="{anchor}" fill="{fill}" fill-opacity="{opacity}" letter-spacing="{spacing}" {extra}>{x(value)}</text>')


def card_svg(d, wallpaper=True):
    """A share card drawn as an Omarchy desktop: a top bar, and three tiled
    windows on the theme's wallpaper. Colour is spent where Omarchy spends it:
    the focused window's border, the prompt, the cursor. Everything else is
    the theme's neutrals, and the badge earns its rarity's colour."""
    c = theme()
    rare = rarity_color(c, d["rarity"])
    bg, fg, muted, accent = c["background"], c["foreground"], c["muted"], c["accent"]
    inactive = c.get("inactive") or muted
    dark = c["darker_background"]
    out = []
    add = out.append

    add(f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">')
    add("<defs>")
    stops = c["border"]
    add('<linearGradient id="active" x1="0" y1="0" x2="1" y2="1">')
    for i, col in enumerate(stops):
        add(f'<stop offset="{i / max(1, len(stops) - 1):.2f}" stop-color="{col}"/>')
    add("</linearGradient>")
    add(f'<radialGradient id="glow" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="{rare}" stop-opacity="0.30"/>'
        f'<stop offset="0.55" stop-color="{rare}" stop-opacity="0.07"/><stop offset="1" stop-color="{rare}" stop-opacity="0"/></radialGradient>')
    add(f'<radialGradient id="ambient" cx="0.3" cy="0.2" r="1"><stop offset="0" stop-color="{c["lighter_background"]}"/>'
        f'<stop offset="1" stop-color="{dark}"/></radialGradient>')
    add(f'<linearGradient id="plate" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{c["lighter_background"]}"/>'
        f'<stop offset="1" stop-color="{bg}"/></linearGradient>')
    add(f'<pattern id="dots" width="16" height="16" patternUnits="userSpaceOnUse">'
        f'<rect x="7" y="7" width="2" height="2" fill="{fg}" fill-opacity="0.07"/></pattern>')
    add("</defs>")

    # The desktop: the theme's own wallpaper, softened.
    wall = wallpaper_uri() if wallpaper else ""
    if wall:
        add(f'<image href="{wall}" x="0" y="0" width="{W}" height="{H}" preserveAspectRatio="xMidYMid slice"/>')
        add(f'<rect width="{W}" height="{H}" fill="{dark}" fill-opacity="0.35"/>')
    else:
        add(f'<rect width="{W}" height="{H}" fill="url(#ambient)"/>')

    # The top bar: wordmark, workspaces, title, clock.
    bar = 34
    add(f'<rect width="{W}" height="{bar}" fill="{dark}" fill-opacity="0.92"/>')
    logo, lw = omarchy_logo(fg, 18, 11, 12)
    wsx = 18 + (lw + 22 if logo else 0)
    if logo:
        add(logo)
    for i in range(1, 6):
        active = i == 1
        add(text(wsx + (i - 1) * 24, 22, str(i), 13, fg, "bold" if active else "normal", opacity=1 if active else 0.4))
    add(text(W / 2, 22, d["brand"], 13, fg, anchor="middle", opacity=0.75))
    add(text(W - 18, 22, d["clock"], 13, fg, anchor="end", opacity=0.9))

    # Three tiled windows, Omarchy's gaps and square corners.
    gap_out, gap_in = 14, 10
    top = bar + gap_out
    bottom = H - gap_out
    lx, lw_ = gap_out, 420
    rx = lx + lw_ + gap_in
    rw = W - gap_out - rx
    ch = 150
    th = bottom - top - gap_in - ch

    def window(x0, y0, w, h, focused):
        add(f'<rect x="{x0}" y="{y0}" width="{w}" height="{h}" fill="{bg}" fill-opacity="0.94"/>')
        stroke = "url(#active)" if focused else inactive
        opacity = 1 if focused else 0.55
        add(f'<rect x="{x0 + 1}" y="{y0 + 1}" width="{w - 2}" height="{h - 2}" fill="none" '
            f'stroke="{stroke}" stroke-opacity="{opacity}" stroke-width="2"/>')

    # 1. The badge, focused.
    window(lx, top, lw_, bottom - top, True)
    add(f'<rect x="{lx + 2}" y="{top + 2}" width="{lw_ - 4}" height="{bottom - top - 4}" fill="url(#dots)"/>')
    bx, by = lx + lw_ / 2, top + 222
    add(f'<circle cx="{bx}" cy="{by}" r="190" fill="url(#glow)"/>')
    # Harder badges get rays of light behind the frame.
    if d["rarityIndex"] >= 2:
        rays = 24 if d["rarityIndex"] >= 3 else 16
        for i in range(rays):
            a = 2 * math.pi * i / rays
            add(f'<line x1="{bx + 140 * math.cos(a):.1f}" y1="{by + 140 * math.sin(a):.1f}" '
                f'x2="{bx + 196 * math.cos(a):.1f}" y2="{by + 196 * math.sin(a):.1f}" '
                f'stroke="{rare}" stroke-opacity="0.22" stroke-width="2"/>')
    # Pixel confetti, scattered the same way every time for this badge.
    seed = int(hashlib.sha256(d["id"].encode()).hexdigest()[:8], 16)
    rng = random.Random(seed)
    placed = 0
    while placed < 22:
        a = rng.uniform(0, 2 * math.pi)
        r = rng.uniform(150, 200)
        cx_, cy_ = bx + r * math.cos(a), by + r * math.sin(a) * 0.95
        # Inside the window, and clear of the rarity label below the frame.
        if not (lx + 14 < cx_ < lx + lw_ - 22 and top + 14 < cy_ < by + 132):
            continue
        size = rng.choice((4, 5, 6, 8))
        tint = rare if (d["rarityIndex"] or rng.random() < 0.25) else fg
        opacity = rng.uniform(0.25, 0.8) if d["rarityIndex"] else rng.uniform(0.15, 0.4)
        add(f'<rect x="{cx_:.0f}" y="{cy_:.0f}" width="{size}" height="{size}" fill="{tint if tint != fg else fg}" '
            f'fill-opacity="{opacity:.2f}"/>')
        placed += 1
    if d["rarityIndex"] >= 3:
        add(f'<polygon points="{stepped(bx, by, 146, 24)}" fill="none" stroke="{rare}" stroke-opacity="0.35" stroke-width="2"/>')
    add(f'<polygon points="{stepped(bx, by, 124, 20)}" fill="url(#plate)" stroke="{rare}" stroke-opacity="0.9" stroke-width="3"/>')
    add(f'<polygon points="{stepped(bx, by, 106, 16)}" fill="none" stroke="{fg}" stroke-opacity="0.08" stroke-width="2"/>')
    icon = glyph_uri(d["glyph"], rare, 300)
    iw, ih = png_size(icon) if icon else (0, 0)
    if iw and ih:
        scale = 128 / max(iw, ih)
        gw, gh = iw * scale, ih * scale
        add(f'<image href="{icon}" x="{bx - gw / 2:.1f}" y="{by - gh / 2:.1f}" width="{gw:.1f}" height="{gh:.1f}"/>')
    # Rarity: a label and four pips, like a loot tier.
    if d["rarityLabel"]:
        add(text(bx, by + 186, d["rarityLabel"], 20, rare, "bold", "middle"))
    pip, pgap = 12, 8
    px0 = bx - (4 * pip + 3 * pgap) / 2
    for i in range(4 if d["rarityLabel"] else 0):
        lit = i <= d["rarityIndex"]
        add(f'<rect x="{px0 + i * (pip + pgap):.1f}" y="{by + 206}" width="{pip}" height="{pip}" '
            f'fill="{rare if lit else fg}" fill-opacity="{0.95 if lit else 0.12}"/>')

    # 2. The terminal: what was unlocked, in words.
    window(rx, top, rw, th, False)
    pad = 34
    tx, tw = rx + pad, rw - pad * 2
    y = top + 42
    add(f'<text x="{tx}" y="{y}" font-family="{FONT}" font-size="17" xml:space="preserve">'
        f'<tspan fill="{accent}" font-weight="bold">❯</tspan><tspan fill="{fg}" fill-opacity="0.85"> omarchy achievements</tspan></text>')
    y += 52
    add(text(tx, y, d["kicker"], 18, rare if d["rarityIndex"] else fg, "bold", opacity=1 if d["rarityIndex"] else 0.6, spacing=0.5))
    size, lines = fit(d["name"], tw, [50, 42, 36], 2)
    if len(lines) > 1 and size > 42:
        size, lines = fit(d["name"], tw, [42, 36], 2)
    y += 6
    for line in lines:
        y += int(size * 1.1)
        add(text(tx, y, line, size, fg, "bold"))

    # Rarity has its own place under the badge; the terminal keeps the rest.
    rows = [(d["keys"]["level"], d["levelValue"], fg)]
    if d["date"]:
        rows.append((d["keys"]["unlocked"], d["date"], fg))
    step = 27
    cursor_y = top + th - 30
    first_row = cursor_y - 40 - step * (len(rows) - 1)
    room = first_row - step - 18 - (y + 12)
    bsize, blines = 22, []
    for bs in (22, 20, 18):
        fit_lines = int(room // (bs * 1.45))
        if fit_lines >= 1:
            bsize, blines = fit(d["body"], tw, [bs], min(3, fit_lines))
            if not blines[-1].endswith("…") or bs == 18:
                break
    y += 12
    for line in blines:
        y += int(bsize * 1.45)
        add(text(tx, y, line, bsize, fg, opacity=0.72))
    keyw = max(len(k) for k, _, _ in rows) + 3
    y = first_row - step
    for key, value, color in rows:
        y += step
        add(f'<text x="{tx}" y="{y}" font-family="{FONT}" font-size="17" xml:space="preserve">'
            f'<tspan fill="{fg}" fill-opacity="0.5">{x(key.ljust(keyw))}</tspan>'
            f'<tspan fill="{color}">{x(value)}</tspan></text>')
    add(f'<text x="{tx}" y="{cursor_y}" font-family="{FONT}" font-size="17"><tspan fill="{accent}" font-weight="bold">❯</tspan></text>')
    add(f'<rect x="{tx + 20}" y="{cursor_y - 15}" width="10" height="19" fill="{accent}"/>')

    # 3. The collection: every badge as a pixel, and the road to the next level.
    cy0 = top + th + gap_in
    window(rx, cy0, rw, ch, False)
    mask, index = d["mask"], d["index"]
    gx, gy = rx + pad, cy0 + 50
    add(text(gx, cy0 + 34, d["collection"], 15, fg, "bold", opacity=0.9))
    add(text(rx + rw / 2 - 10, cy0 + 34, d["collectionCount"], 15, fg, anchor="end", opacity=0.5))
    if mask:
        cols = 16
        cell, cgap = 14, 5
        for i, bit in enumerate(mask[:128]):
            cxp = gx + (i % cols) * (cell + cgap)
            cyp = gy + (i // cols) * (cell + cgap)
            if i == index:
                add(f'<rect x="{cxp - 2}" y="{cyp - 2}" width="{cell + 4}" height="{cell + 4}" fill="{rare if d["rarityIndex"] else accent}"/>')
            elif bit == "1":
                add(f'<rect x="{cxp}" y="{cyp}" width="{cell}" height="{cell}" fill="{fg}" fill-opacity="0.8"/>')
            else:
                add(f'<rect x="{cxp}" y="{cyp}" width="{cell}" height="{cell}" fill="{fg}" fill-opacity="0.09"/>')
    # The level, its trophy, and how far to the next.
    lx0 = rx + rw / 2 + 20
    add(f'<rect x="{lx0 - 20}" y="{cy0 + 22}" width="1" height="{ch - 44}" fill="{fg}" fill-opacity="0.1"/>')
    trophy = glyph_uri(d["levelGlyph"], fg, 200)
    tw_, th_ = png_size(trophy) if trophy else (0, 0)
    if tw_ and th_:
        sc = 44 / max(tw_, th_)
        add(f'<image href="{trophy}" x="{lx0 + 10}" y="{cy0 + 46}" width="{tw_ * sc:.1f}" height="{th_ * sc:.1f}"/>')
    add(text(lx0 + 74, cy0 + 64, d["level"], 22, fg, "bold"))
    add(text(lx0 + 74, cy0 + 88, d["nextLevel"], 14, fg, opacity=0.55))
    barw = rx + rw - pad - (lx0 + 10)
    add(f'<rect x="{lx0 + 10}" y="{cy0 + 110}" width="{barw:.0f}" height="6" fill="{fg}" fill-opacity="0.1"/>')
    add(f'<rect x="{lx0 + 10}" y="{cy0 + 110}" width="{barw * d["levelFraction"]:.0f}" height="6" fill="{accent}"/>')

    add("</svg>")
    return "\n".join(out)


def frac(value):
    try:
        f = float(value)
    except (TypeError, ValueError):
        return 0.0
    return max(0.0, min(1.0, f)) if f == f else 0.0


def data_from(raw):
    try:
        j = json.loads(raw)
    except ValueError:
        sys.exit(2)
    if not isinstance(j, dict) or not ID_RE.match(str(j.get("id", ""))):
        sys.exit(2)
    keys = j.get("keys") if isinstance(j.get("keys"), dict) else {}
    notify = j.get("notify") if isinstance(j.get("notify"), dict) else {}
    mask = str(j.get("mask", ""))
    rarity = s(j.get("rarity"), 16)
    if rarity not in ("common", "rare", "epic", "legendary"):
        rarity = "common"
    return {
        "id": j["id"],
        "glyph": s(j.get("glyph"), 4),
        "levelGlyph": s(j.get("levelGlyph"), 4),
        "kicker": s(j.get("kicker"), 80),
        "name": s(j.get("name"), 120),
        "body": s(j.get("body"), 240),
        "rarity": rarity,
        "rarityIndex": ("common", "rare", "epic", "legendary").index(rarity),
        "rarityLabel": s(j.get("rarityLabel"), 30),
        "keys": {k: s(keys.get(k), 20) or k.capitalize() for k in ("rarity", "level", "unlocked")},
        "level": s(j.get("level"), 30),
        "levelValue": s(j.get("levelValue"), 60),
        "nextLevel": s(j.get("nextLevel"), 60),
        "levelFraction": frac(j.get("levelFraction")),
        "count": n(j.get("count"), 0, 999),
        "total": n(j.get("total"), 0, 999),
        "date": s(j.get("date"), 40),
        "clock": s(j.get("clock"), 40),
        "mask": mask if re.match(r"^[01]{0,128}$", mask) else "",
        "index": n(j.get("index"), -1, 127, -1),
        "collection": s(j.get("collection"), 40),
        "collectionCount": s(j.get("collectionCount"), 60),
        "brand": s(j.get("brand"), 60),
        "notify": {**{k: s(notify.get(k), 160) for k in ("title", "share")},
                   "copy": {k: s(notify.get(k), 200) or v for k, v in COPY_STRINGS.items()}},
    }


# --- Files -----------------------------------------------------------------

def ensure_cards_dir():
    """The cards directory: ours, a real directory, and private."""
    os.makedirs(CARDS_DIR, mode=0o700, exist_ok=True)
    st = os.lstat(CARDS_DIR)
    if not stat.S_ISDIR(st.st_mode) or st.st_uid != os.getuid():
        raise OSError(errno.EPERM, "cards directory is not ours", CARDS_DIR)
    if stat.S_IMODE(st.st_mode) & 0o077:
        os.chmod(CARDS_DIR, 0o700)


def read_private(path, limit):
    """A regular file's bytes, never through a symlink; None if missing or too big."""
    try:
        fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_CLOEXEC)
    except OSError:
        return None
    with os.fdopen(fd, "rb") as f:
        st = os.fstat(f.fileno())
        if not stat.S_ISREG(st.st_mode) or st.st_size == 0 or st.st_size > limit:
            return None
        data = f.read(limit + 1)
    return data if 0 < len(data) <= limit else None


def write_atomic(path, data, mode=0o600):
    """Write a private temporary file beside path, then rename it over path:
    readers see the old file or the new one, never part of one, and a symlink
    planted at path is replaced rather than followed."""
    fd, tmp = tempfile.mkstemp(prefix=".tmp-", suffix=".part", dir=os.path.dirname(path))
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        os.chmod(tmp, mode)
        os.replace(tmp, path)
    except BaseException:
        with contextlib.suppress(OSError):
            os.unlink(tmp)
        raise


@contextlib.contextmanager
def render_lock(wait=None):
    """One render at a time across every copy of this script. Yields whether
    the lock was taken; without it the caller draws a plain card."""
    wait = LOCK_WAIT if wait is None else wait
    fd = os.open(os.path.join(CARDS_DIR, ".render.lock"),
                 os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW | os.O_CLOEXEC, 0o600)
    try:
        deadline = time.monotonic() + wait
        while True:
            try:
                fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
                held = True
                break
            except BlockingIOError:
                if time.monotonic() >= deadline:
                    held = False
                    break
                time.sleep(0.1)
        yield held
    finally:
        os.close(fd)


def render(d):
    try:
        ensure_cards_dir()
    except OSError:
        return ""
    out = os.path.join(CARDS_DIR, d["id"] + ".png")
    try:
        with render_lock() as held:
            svg = card_svg(d, wallpaper=held).encode("utf-8")
            png = subprocess.run(["rsvg-convert", "-w", str(W), "-h", str(H), "-f", "png"],
                                 input=svg, check=True, timeout=20, capture_output=True).stdout
            if not png or len(png) > MAX_CARD_BYTES:
                return ""
            write_atomic(out, png)
    except (subprocess.SubprocessError, OSError):
        return ""
    return out


def notify(*args):
    try:
        subprocess.run(["omarchy-notification-send", "--app-name", "Achievements", *args],
                       timeout=10, capture_output=True)
    except (subprocess.SubprocessError, OSError):
        pass


def pictures_dir():
    path = ""
    try:
        path = subprocess.run(["xdg-user-dir", "PICTURES"], capture_output=True, text=True, timeout=5).stdout.strip()
    except (subprocess.SubprocessError, OSError):
        pass
    if not path or os.path.realpath(path) == os.path.realpath(HOME):
        path = os.path.join(HOME, "Pictures")
    return os.path.join(path, "Achievements")


def same_content(path, data):
    existing = read_private(path, MAX_CARD_BYTES)
    return existing is not None and existing == data


def save_to_pictures(data, name):
    """Save a card in Pictures without replacing anything already there: the
    same card again reuses its file, a different file under the name moves
    this one to name-2.png, name-3.png and so on. Returns the path, or ""."""
    try:
        dest_dir = pictures_dir()
        os.makedirs(dest_dir, exist_ok=True)
        umask = os.umask(0)
        os.umask(umask)
        mode = 0o666 & ~umask
        stem = name[:-len(".png")]
        fd, tmp = tempfile.mkstemp(prefix=".tmp-", suffix=".part", dir=dest_dir)
    except OSError:
        return ""
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        os.chmod(tmp, mode)
        for i in range(1, 1000):
            dest = os.path.join(dest_dir, stem + (f"-{i}" if i > 1 else "") + ".png")
            if same_content(dest, data):
                return dest
            try:
                # A hard link appears whole and fails if the name is taken,
                # even by a dangling symlink.
                os.link(tmp, dest, follow_symlinks=False)
                return dest
            except FileExistsError:
                continue
            except OSError:
                # A filesystem without hard links: create exclusively instead.
                try:
                    out = os.open(dest, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW | os.O_CLOEXEC, mode)
                except FileExistsError:
                    continue
                try:
                    with os.fdopen(out, "wb") as f:
                        f.write(data)
                except OSError:
                    with contextlib.suppress(OSError):
                        os.unlink(dest)
                    return ""
                return dest
        return ""
    except OSError:
        return ""
    finally:
        with contextlib.suppress(OSError):
            os.unlink(tmp)


def to_clipboard(data):
    """Whether wl-copy took the card. wl-copy forks to serve the clipboard,
    so its output is not captured: a pipe would be held open by that fork."""
    if not shutil.which("wl-copy"):
        return False
    try:
        result = subprocess.run(["wl-copy", "--type", "image/png"], input=data, timeout=10,
                                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    except (subprocess.SubprocessError, OSError):
        return False
    return result.returncode == 0


def copy(png):
    """Clipboard plus a copy in Pictures, each tried on its own.
    Returns (saved path or "", copied); exits if png is not one of our cards."""
    real = os.path.realpath(png)
    if os.path.dirname(real) != os.path.realpath(CARDS_DIR) or not real.endswith(".png"):
        sys.exit(1)
    data = read_private(real, MAX_CARD_BYTES)
    if data is None:
        sys.exit(1)
    copied = to_clipboard(data)
    saved = save_to_pictures(data, os.path.basename(real))
    return saved, copied


# What the notification says after Share, by outcome. Service.qml passes the
# translations; these cover a notification sent before an update.
COPY_STRINGS = {
    "copied": "Copied to the clipboard",
    "saved": "Paste it anywhere. Also saved to %1",
    "notSaved": "Paste it anywhere. Couldn't save a copy to Pictures.",
    "notCopied": "Couldn't copy to the clipboard",
    "savedOnly": "Saved to %1",
    "failed": "Couldn't share the card",
    "failedBody": "The clipboard and Pictures were both out of reach.",
}


def copy_strings(argv):
    """The strings-JSON form, or the older <copied-title> <copied-body> form."""
    out = dict(COPY_STRINGS)
    if len(argv) == 4:
        try:
            j = json.loads(argv[3])
        except ValueError:
            j = {}
        if isinstance(j, dict):
            out.update({k: s(j.get(k), 200) for k in COPY_STRINGS if s(j.get(k), 200)})
    elif len(argv) == 5:
        out["copied"], out["saved"] = s(argv[3], 160) or out["copied"], s(argv[4], 200) or out["saved"]
    return out


def copy_message(t, saved, copied):
    where = saved.replace(HOME, "~", 1) if saved else ""
    if copied and saved:
        return t["copied"], t["saved"].replace("%1", where)
    if copied:
        return t["copied"], t["notSaved"]
    if saved:
        return t["notCopied"], t["savedOnly"].replace("%1", where)
    return t["failed"], t["failedBody"]


def main(argv):
    mode = argv[1] if len(argv) > 1 else ""
    if mode in ("unlock", "card", "render") and len(argv) == 3:
        d = data_from(argv[2])
        png = render(d)
        if mode == "render":
            if not png:
                sys.exit(1)
            print(png)
        elif mode == "card":
            if not png:
                sys.exit(1)
            saved, copied = copy(png)
            # Two lines, for Service.qml: where it was saved, and whether the
            # clipboard took it. Either can fail without the other.
            print("saved\t" + saved)
            print("copied\t" + ("1" if copied else "0"))
        else:
            t = d["notify"]
            if png:
                notify("-u", "normal", "-g", d["glyph"], "--image", png, t["title"], d["body"],
                       "--action", t["share"] or "Share", SELF, "copy", "--with", png, json.dumps(t["copy"]))
            else:
                notify("-u", "normal", "-g", d["glyph"], t["title"], d["body"])
    elif mode == "copy" and len(argv) in (4, 5):
        strings = copy_strings(argv)
        saved, copied = copy(argv[2])
        title, body = copy_message(strings, saved, copied)
        glyph = "\U000F018F" if copied or saved else "\U000F0028"
        notify("-g", glyph, "--image", saved or argv[2], title, body)
    else:
        sys.exit(2)


if __name__ == "__main__":
    main(sys.argv)
