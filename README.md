# Desktop Achievements for Omarchy

64 badges that unlock as you use Omarchy. A trophy sits in the bar with your count; it lights up when something new unlocks and grows as you level up. Click it for the collection, with 15 secrets to find. Every unlock comes with a share card drawn like an Omarchy desktop, ready to paste anywhere.

![A share card for the legendary 24 Hours of Le Mans achievement](preview.png)

## Install

```
omarchy plugin add https://github.com/charbelsarkis/omarchy-achievements.git --enable
omarchy bar put charbel.achievements --section right
```

Update later with `omarchy plugin update charbel.achievements`.

## Remove

```
omarchy plugin remove charbel.achievements
rm -rf ~/.local/state/charbel.achievements   # optional: your tally and rendered cards
```

Cards you shared stay in `~/Pictures/Achievements` until you delete them.

## Dependencies

All of these come with a standard Omarchy install:

- `python3` (standard library only), for the bundled `share.py` that draws share cards
- `rsvg-convert` (librsvg) and ImageMagick (`magick`), to render the cards
- `wl-copy` (wl-clipboard), to put a card on the clipboard
- Omarchy's own `omarchy-notification-send` and `omarchy-version`

No network access, no services, no root. It runs as your user and writes only to `~/.local/state/charbel.achievements` and, when you press Share, `~/Pictures/Achievements`.

## How it works

- **The trophy** in the bar shows how many badges you have. It turns your bar's alert colour while there are new ones you haven't seen, and gives a little pulse when one unlocks.
- **Levels:** the trophy itself changes as the collection grows: Newcomer, Bronze (4), Silver (10), Gold (20), Platinum (32), Diamond (44), Legend (56), and Omarchist for all 64. Each level-up is announced.
- **The collection:** click the trophy for all 64 badges. Click a badge to see what it is, how rare it is, and how far along you are. Secret badges show only a riddle until you find them.
- **Sharing:** every unlock arrives as a notification carrying its share card, with a Share button that copies it to the clipboard and saves it to `~/Pictures/Achievements`. Unlocked badges have the same button in the collection. Cards follow your current theme: its wallpaper, its window border, its colours. Cards render one at a time, the wallpaper is decoded once per wallpaper under a fixed memory and time budget, and a wallpaper larger than 40 megapixels or 64 MiB gives a plain card instead. If the clipboard or Pictures can't be reached, the card says which one; a card saved to Pictures never replaces a file already there.

## The badges

**The desk and the clock.** First Light · Night Owl · Early Bird · Daily Driver (7-day streak) · Unbreakable (30-day streak) · Weekend Warrior · Centurion (100 days) · Year of the Linux Desktop (365 days) · Marathon (7 days up) · Ultramarathon (30 days up)

**Windows and workspaces.** Window Hoarder · Full House · Workspace Juggler · Grand Tour · Clean Desk · Deep Work · Speed Demon · Never Mind · Window Wrangler · Window Storm · Nomad · Whiplash · Moving Day · Float On · Stacked · Mission Control · Zen Mode

**Looks.** Theme Hopper · Chameleon · Taste the Rainbow (every theme Omarchy ships)

**Omarchy's own.** Omakase (the menu, 100 times) · Terminal Velocity · Command Line Lifer · Under the Hood (btop) · Containerized (lazydocker) · Web Native · Toolbelt · Emoji Overlord · Speak Up · Desk DJ · Mathlete · Second Brain · Make It Yours · Rolling Release

**What DHH keeps saying.**
- *Convention over Configuration*: go 7 days without touching your Hyprland config.
- *Optimized for Happiness*: open your editor.
- *Getting Real*: writing is thinking, so open Omawrite.
- *It Doesn't Have to Be Crazy at Work*: a full Monday-to-Friday week between 7 and 6, with the weekend off.
- *24 Hours of Le Mans*: be at your desk in every hour of the clock.

**And 15 secrets.** Rarity: 30 common, 22 rare, 7 epic, 5 legendary.

## Privacy

Everything is counted on your machine from:

- Hyprland's event stream (windows and Omarchy overlays opening and closing). Window classes are matched as they open and never stored; window titles are never read.
- The name of the current theme, and change notifications on your Hyprland config files (never their contents).
- `/proc/uptime`.
- Three quick checks when the shell starts: `omarchy-version`, the list of themes Omarchy ships, and whether `~/.config/omarchy` holds a theme or plugin of your own.

Nothing polls and nothing leaves the machine. The tally is a small JSON file in `~/.local/state/charbel.achievements/state.json`; delete it to start over.

## Development

Changes to the QML or JS take effect after `omarchy restart shell`.

```
node tests/model.test.js
bash tests/share.test.sh
```

## License

MIT. Not affiliated with Omarchy or 37signals; the Omarchy wordmark on share cards is read from your own Omarchy install.
