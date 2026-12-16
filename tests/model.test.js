// Regression tests for Model.js. Run: node tests/model.test.js
const fs = require("fs")
const path = require("path")
const assert = require("assert")
const src = fs.readFileSync(path.join(__dirname, "..", "Model.js"), "utf8").replace(/^\.pragma library\s*/, "")
const module_ = { exports: {} }
new Function("module", src)(module_)
const M = module_.exports

const at = (y, mo, d, h = 12, mi = 0) => new Date(y, mo - 1, d, h, mi)
const runtime = () => ({ peakSinceEmpty: 0, recentOpens: [], recentSwitches: [], opened: {}, soloSince: 0 })

// Every achievement has a string in en.json for its name and hint.
const en = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "i18n", "en.json"), "utf8"))
for (const a of M.ACHIEVEMENTS) {
  assert.ok(typeof en["a." + a.id + ".name"] === "string", "name for " + a.id)
  assert.ok(typeof en["a." + a.id + ".hint"] === "string", "hint for " + a.id)
  assert.ok(a.glyph.codePointAt(0) >= 0xF0000, "md- glyph for " + a.id)
}
assert.strictEqual(new Set(M.ACHIEVEMENTS.map(a => a.id)).size, M.ACHIEVEMENTS.length, "ids are unique")

// First run unlocks First Light once.
{
  const s = M.freshState()
  assert.deepStrictEqual(M.onFirstRun(s, at(2026, 3, 3)), ["first-light"])
  assert.deepStrictEqual(M.onFirstRun(s, at(2026, 3, 3)), [])
  assert.deepStrictEqual(s.unseen, ["first-light"])
}

// Days, streaks, and the time-of-day badges.
{
  const s = M.freshState()
  M.onActivity(s, at(2026, 3, 2, 9))
  M.onActivity(s, at(2026, 3, 2, 15))
  assert.strictEqual(s.daysUsed, 1)
  assert.strictEqual(s.streak, 1)
  M.onActivity(s, at(2026, 3, 3, 9))
  assert.strictEqual(s.streak, 2)
  M.onActivity(s, at(2026, 3, 5, 9)) // skipped the 4th
  assert.strictEqual(s.streak, 1)
  assert.strictEqual(s.daysUsed, 3)
  let got = []
  for (let d = 6; d <= 11; d++) got = got.concat(M.onActivity(s, at(2026, 3, d, 10)))
  assert.ok(got.includes("daily-driver"), "seven days in a row")
  assert.deepStrictEqual(M.onActivity(s, at(2026, 3, 12, 3, 30)), ["night-owl"])
  assert.deepStrictEqual(M.onActivity(s, at(2026, 3, 12, 5, 10)), ["early-bird"])
  assert.deepStrictEqual(M.onActivity(s, at(2026, 3, 12, 6, 0)), [])
}

// The streak survives the spring DST change (Europe and US both shift in March).
{
  const s = M.freshState()
  for (let d = 1; d <= 31; d++) M.onActivity(s, at(2026, 3, d, 1, 30))
  assert.strictEqual(s.streak, 31)
}

// Weekend Warrior needs a Saturday and the Sunday right after it.
{
  const s = M.freshState()
  assert.deepStrictEqual(M.onActivity(s, at(2026, 12, 13)), []) // a Sunday, no Saturday before
  M.onActivity(s, at(2026, 12, 19))                              // Saturday
  assert.deepStrictEqual(M.onActivity(s, at(2026, 12, 20)), ["weekend-warrior"])
}

// Dates that are secrets.
{
  const s = M.freshState()
  assert.ok(M.onActivity(s, at(2026, 12, 25)).includes("festive"))
  assert.ok(M.onActivity(s, at(2027, 1, 1)).includes("fresh-start"))
  assert.ok(!M.isUnlocked(M.freshState(), "festive"))
  const t = M.freshState()
  assert.ok(!M.onActivity(t, at(2026, 12, 16)).includes("festive"))
}

// Windows: hoarder, juggler, clean desk only after a real pile-up.
{
  const s = M.freshState(), r = runtime()
  assert.deepStrictEqual(M.onWindows(s, r, 3, 2, 1), [])
  assert.deepStrictEqual(M.onWindows(s, r, 0, 0, 2), [], "closing three windows is not a clean desk")
  M.onWindows(s, r, M.CLEAN_DESK_PEAK, 4, 3)
  M.onWindows(s, r, 4, 2, 4)
  assert.deepStrictEqual(M.onWindows(s, r, 0, 0, 5), ["clean-desk"])
  assert.ok(M.onWindows(s, r, 20, 8, 6).includes("hoarder"))
  assert.ok(M.isUnlocked(s, "juggler"))
  assert.strictEqual(s.maxWindows, 20)
}

// Busy workspaces count numbered workspaces only, once each.
assert.strictEqual(M.busyWorkspaces([1, 1, 2, -98, 0, 3, "4", null]), 4)

// Speed Demon: ten opens inside a minute, not spread over longer.
{
  const s = M.freshState(), r = runtime()
  for (let i = 0; i < 9; i++) assert.deepStrictEqual(M.onWindowOpened(s, r, i * 10000), [])
  assert.deepStrictEqual(M.onWindowOpened(s, r, 95000), [], "first opens fell out of the minute")
  const s2 = M.freshState(), r2 = runtime()
  let got = []
  for (let i = 0; i < 10; i++) got = got.concat(M.onWindowOpened(s2, r2, 1000 + i * 5000))
  assert.deepStrictEqual(got, ["speed-demon"])
  assert.ok(r2.recentOpens.length <= M.SPEED_DEMON_COUNT, "recent opens stay bounded")
}

// Window Wrangler and Nomad are counters.
{
  const s = M.freshState(), r = runtime()
  s.windowsOpened = 998
  assert.deepStrictEqual(M.onWindowOpened(s, r, 1), [])
  assert.ok(M.onWindowOpened(s, r, 99999999).includes("wrangler"))
  s.workspaceSwitches = 999
  assert.deepStrictEqual(M.onWorkspaceSwitch(s, runtime(), 1), ["nomad"])
  assert.deepStrictEqual(M.progress(s, "nomad"), { value: 1000, goal: 1000 })
}

// Themes: the first reading is not a switch; five switches in a day hop.
{
  const s = M.freshState()
  const day = at(2026, 4, 1, 14)
  M.onTheme(s, "tokyo-night", day)
  assert.strictEqual(s.themeSwitchesToday, 0)
  M.onTheme(s, "tokyo-night", day)
  assert.strictEqual(s.themeSwitchesToday, 0, "re-reading the same theme is not a switch")
  const names = ["catppuccin", "gruvbox", "nord", "kanagawa"]
  for (const n of names) assert.deepStrictEqual(M.onTheme(s, n, day), [])
  assert.deepStrictEqual(M.onTheme(s, "everforest", day), ["theme-hopper"])
  assert.deepStrictEqual(M.progress(s, "theme-hopper", at(2026, 4, 1)), { value: 5, goal: 5 })
  assert.deepStrictEqual(M.progress(s, "theme-hopper", at(2026, 4, 2)), { value: 0, goal: 5 }, "yesterday's switches don't show today")
  assert.strictEqual(M.progress(s, "night-owl"), null)
  assert.deepStrictEqual(M.progress(s, "chameleon"), { value: 6, goal: 10 })
  M.onTheme(s, "rose-pine", at(2026, 4, 2, 9))
  assert.strictEqual(s.themeSwitchesToday, 1, "a new day starts the count again")
  assert.deepStrictEqual(M.onTheme(s, "nord", at(2026, 4, 3, 0, 20)), ["witching-hour"])
  for (const n of ["a1", "a2", "a3"]) M.onTheme(s, n, at(2026, 4, 5))
  assert.ok(M.isUnlocked(s, "chameleon"))
}

// Theme names are untrusted text from a file.
{
  const s = M.freshState()
  for (const evil of ["<img src=https://example.invalid/t>", "../../etc", "", "x".repeat(200), "a b", null])
    assert.deepStrictEqual(M.onTheme(s, evil, at(2026, 4, 1)), [])
  assert.deepStrictEqual(s.themes, [])
  assert.strictEqual(s.lastTheme, "")
}

// Locks, uptime, monitors, and raw events.
{
  const s = M.freshState()
  for (let i = 0; i < 24; i++) M.onLock(s, 1)
  assert.deepStrictEqual(M.onLock(s, 1), ["locksmith"])
  assert.deepStrictEqual(M.onUptime(s, 6 * 86400 + 86399, 1), [])
  assert.deepStrictEqual(M.onUptime(s, 7 * 86400, 1), ["marathon"])
  assert.deepStrictEqual(M.onUptime(s, "nonsense", 1), [])
  assert.deepStrictEqual(M.onMonitors(s, 1, 1), [])
  assert.deepStrictEqual(M.onMonitors(s, 2, 1), ["mission-control"])
  assert.deepStrictEqual(M.onHyprEvent(s, "fullscreen", "0", 1), [])
  assert.deepStrictEqual(M.onHyprEvent(s, "fullscreen", "1", 1), ["tunnel-vision"])
  assert.deepStrictEqual(M.onHyprEvent(s, "pin", "55d1a2b3,0", 1), [])
  assert.deepStrictEqual(M.onHyprEvent(s, "pin", "55d1a2b3,1", 1), ["stuck-on-you"])
  assert.deepStrictEqual(M.onHyprEvent(s, "activespecial", ",DP-1", 1), [])
  assert.deepStrictEqual(M.onHyprEvent(s, "activespecial", "special:scratchpad,DP-1", 1), ["special-agent"])
}

// Completionist unlocks with the last one, exactly once.
{
  const s = M.freshState()
  const others = M.ACHIEVEMENTS.filter(a => a.id !== "completionist")
  for (const a of others.slice(0, -1)) M.unlock(s, a.id, 1, [])
  assert.ok(!M.isUnlocked(s, "completionist"))
  assert.deepStrictEqual(M.unlock(s, others[others.length - 1].id, 2, []), [others[others.length - 1].id, "completionist"])
  assert.strictEqual(M.unlockedCount(s), M.ACHIEVEMENTS.length)
}

// The state file round-trips, and a damaged or hostile one is bounded.
{
  const s = M.freshState()
  M.onFirstRun(s, at(2026, 1, 2))
  M.onTheme(s, "nord", at(2026, 1, 2))
  assert.deepStrictEqual(M.parse(M.serialize(s)), s)
  for (const junk of ["", "{", "null", "[]", "42", "\"x\""]) assert.deepStrictEqual(M.parse(junk), M.freshState())
  const hostile = M.sanitize({
    unlocked: { "first-light": 5, "made-up": 9, "night-owl": "soon", "early-bird": -1 },
    unseen: ["first-light", "night-owl", "first-light", "made-up"],
    windowsOpened: 1e300, locks: -4, streak: "7", lastDay: "<script>", lastTheme: "<b>x</b>",
    themes: Array.from({ length: 500 }, (_, i) => "t" + i).concat(["<img>"])
  })
  assert.deepStrictEqual(Object.keys(hostile.unlocked), ["first-light"])
  assert.deepStrictEqual(hostile.unseen, ["first-light"])
  assert.strictEqual(hostile.windowsOpened, 1000000000)
  assert.strictEqual(hostile.locks, 0)
  assert.strictEqual(hostile.streak, 7)
  assert.strictEqual(hostile.lastDay, "")
  assert.strictEqual(hostile.lastTheme, "")
  assert.strictEqual(hostile.themes.length, M.MAX_THEMES)
}

// Omarchy's own: terminals, TUIs, web apps, and the DHH easter eggs.
{
  const s = M.freshState()
  const open = cls => M.onOpenWindow(s, runtime(), "5a1b2c3d,1," + cls + ",Some, title with commas", 1)
  for (let i = 0; i < 99; i++) assert.deepStrictEqual(open(i % 2 ? "foot" : "Alacritty"), [])
  assert.deepStrictEqual(open("com.mitchellh.ghostty"), ["terminal-velocity"])
  assert.deepStrictEqual(open("org.omarchy.terminal"), [], "Omarchy's own presentation terminal isn't one you opened")
  assert.strictEqual(s.terminals, 100)
  assert.deepStrictEqual(open("org.omarchy.btop"), ["under-the-hood"])
  assert.deepStrictEqual(open("org.omarchy.omarchy-launch-docker-tui"), ["containerized"])
  assert.deepStrictEqual(open("chrome-app.hey.com__-Default"), ["web-native", "hey-there"])
  assert.deepStrictEqual(open("chrome-launchpad.37signals.com__-Default"), ["shape-up"])
  const t = M.freshState()
  assert.deepStrictEqual(M.onOpenWindow(t, runtime(), "a,1,brave-browser-3.basecamp.com__-Default,x", 1), ["web-native", "shape-up"])
  assert.deepStrictEqual(M.onOpenWindow(t, runtime(), "a,1,chrome-notmyhey.com__-Default,x", 1), [], "only hey.com itself")
  assert.deepStrictEqual(M.onOpenWindow(t, runtime(), "a,1,hey.com,x", 1), [], "not a web app class")
  assert.deepStrictEqual(M.onOpenWindow(t, runtime(), "a,1,chromium,x", 1), [])
  assert.deepStrictEqual(M.onOpenWindow(t, runtime(), "", 1), [])
  assert.ok(!JSON.stringify(t).includes("basecamp"), "window classes are never stored")
}

// Omarchy overlays: the menu counts, three tools fill the Toolbelt, the agent speaks.
{
  const s = M.freshState()
  for (let i = 0; i < 99; i++) M.onOpenLayer(s, "omarchy-menu", 1)
  assert.deepStrictEqual(M.onOpenLayer(s, "omarchy-menu", 1), ["omakase"])
  assert.deepStrictEqual(M.onOpenLayer(s, "omarchy-emojis", 1), [])
  assert.deepStrictEqual(M.onOpenLayer(s, "omarchy-emojis", 1), [])
  assert.deepStrictEqual(M.onOpenLayer(s, "omarchy-clipboard", 1), [])
  assert.deepStrictEqual(M.progress(s, "toolbelt"), { value: 2, goal: 3 })
  assert.deepStrictEqual(M.onOpenLayer(s, "omarchy-reminders", 1), ["toolbelt"])
  assert.deepStrictEqual(M.onOpenLayer(s, "omarchy-voice", 1), ["speak-up"])
  assert.deepStrictEqual(M.onOpenLayer(s, "omarchy-bar", 1), [])
  assert.deepStrictEqual(M.onOpenLayer(s, "<img src=x>", 1), [])
}

// Making it yours, and riding the rolling release.
{
  const s = M.freshState()
  assert.deepStrictEqual(M.onCustomizations(s, 0, 1), [])
  assert.deepStrictEqual(M.onCustomizations(s, 2, 1), ["make-it-yours"])
  assert.deepStrictEqual(M.onOmarchyVersion(s, "4.6.0.r9244.g58d480e-1\n", 1), [], "the first version seen is not an update")
  assert.deepStrictEqual(M.onOmarchyVersion(s, "4.6.0.r9244.g58d480e-1", 1), [])
  assert.deepStrictEqual(M.onOmarchyVersion(s, "garbage; rm -rf ~", 1), [])
  assert.strictEqual(s.omarchyVersion, "4.6.0.r9244.g58d480e-1")
  assert.deepStrictEqual(M.onOmarchyVersion(s, "4.6.1-1", 1), ["rolling-release"])
  const back = M.sanitize({ tools: ["emojis", "emojis", "evil", "reminders"], omarchyVersion: "<b>" })
  assert.deepStrictEqual(back.tools, ["emojis", "reminders"])
  assert.strictEqual(back.omarchyVersion, "")
}

// 64 achievements, levels to match, every rarity used.
{
  assert.strictEqual(M.ACHIEVEMENTS.length, 64)
  assert.strictEqual(new Set(M.ACHIEVEMENTS.map(a => a.glyph)).size, 64, "each badge has its own glyph")
  for (const a of M.ACHIEVEMENTS) assert.ok([0, 1, 2, 3].includes(a.rarity), "rarity for " + a.id)
  for (const l of M.LEVELS) assert.ok(typeof en["level." + l.id] === "string", "level name " + l.id)
  for (const r of M.RARITIES) assert.ok(typeof en["rarity." + r] === "string", "rarity name " + r)
  for (const a of M.ACHIEVEMENTS) assert.ok(typeof en["a." + a.id + ".done"] === "string", "done line for " + a.id)
  assert.strictEqual(M.LEVELS[M.LEVELS.length - 1].at, 64, "the top level is every badge")
  assert.strictEqual(M.levelFor(0), 0)
  assert.strictEqual(M.levelFor(3), 0)
  assert.strictEqual(M.levelFor(4), 1)
  assert.strictEqual(M.levelFor(20), 3)
  assert.strictEqual(M.levelFor(64), M.LEVELS.length - 1)
  assert.deepStrictEqual(M.levelProgress(12), { value: 2, goal: 10 })
  assert.strictEqual(M.levelProgress(64), null)
}

// Difficult: Le Mans needs every hour of the clock; the long streaks and counts.
{
  const s = M.freshState()
  for (let h = 0; h < 23; h++) assert.ok(!M.onActivity(s, at(2026, 5, 1 + (h % 3), h, 10)).includes("le-mans"))
  assert.deepStrictEqual(M.progress(s, "le-mans"), { value: 23, goal: 24 })
  assert.ok(M.onActivity(s, at(2026, 5, 9, 23, 30)).includes("le-mans"))
  const t = M.freshState()
  let got = []
  for (let d = 0; d < 30; d++) got = got.concat(M.onActivity(t, new Date(2026, 0, 1 + d, 10)))
  assert.ok(got.includes("unbreakable") && got.includes("daily-driver"))
  t.daysUsed = 364
  assert.ok(M.onActivity(t, at(2026, 6, 1)).includes("year-of-linux"))
  assert.ok(M.onUptime(t, 30 * 86400, 1).includes("ultramarathon"))
  t.terminals = 999
  assert.ok(M.onOpenWindow(t, runtime(), "a,1,foot,x", 1).includes("command-line-lifer"))
}

// Taste the Rainbow: every theme Omarchy ships, not just many.
{
  const s = M.freshState()
  M.onBuiltinThemes(s, "nord\ngruvbox\ntokyo-night\n<evil>\n", 1)
  assert.deepStrictEqual(s.builtinThemes, ["nord", "gruvbox", "tokyo-night"])
  M.onTheme(s, "nord", at(2026, 1, 1))
  M.onTheme(s, "my-own-theme", at(2026, 1, 1))
  M.onTheme(s, "gruvbox", at(2026, 1, 1))
  assert.deepStrictEqual(M.progress(s, "taste-the-rainbow"), { value: 2, goal: 3 })
  assert.ok(M.onTheme(s, "tokyo-night", at(2026, 1, 1)).includes("taste-the-rainbow"))
  assert.strictEqual(M.progress(M.freshState(), "taste-the-rainbow"), null, "no goal until the list is known")
  assert.deepStrictEqual(M.onBuiltinThemes(M.freshState(), "", 1), [])
}

// DHH: Convention over Configuration, judged on the clock.
{
  const s = M.freshState()
  const start = at(2026, 2, 1, 10)
  M.onFirstRun(s, start)
  assert.ok(!M.onActivity(s, at(2026, 2, 5, 10)).includes("convention"))
  M.onConfigEdit(s, at(2026, 2, 6, 10).getTime())
  assert.ok(!M.onActivity(s, at(2026, 2, 10, 10)).includes("convention"), "an edit restarts the week")
  assert.deepStrictEqual(M.progress(s, "convention", at(2026, 2, 10, 11)), { value: 4, goal: 7 })
  assert.ok(M.onActivity(s, at(2026, 2, 13, 11)).includes("convention"))
  const legacy = M.sanitize({ unlocked: { "first-light": 5 } })
  M.ensureTracking(legacy, 1000)
  assert.strictEqual(legacy.trackingSince, 1000)
  M.ensureTracking(legacy, 2000)
  assert.strictEqual(legacy.trackingSince, 1000)
}

// DHH: It Doesn't Have to Be Crazy at Work. 2026-12-07 is a Monday.
{
  const calm = M.freshState()
  for (let d = 7; d <= 11; d++) { M.onActivity(calm, at(2026, 12, d, 9)); M.onActivity(calm, at(2026, 12, d, 17, 30)) }
  assert.ok(M.onActivity(calm, at(2026, 12, 14, 9)).includes("calm-company"), "judged when the next week starts")
  const late = M.freshState()
  for (let d = 7; d <= 11; d++) M.onActivity(late, at(2026, 12, d, 9))
  M.onActivity(late, at(2026, 12, 9, 21))
  assert.ok(!M.onActivity(late, at(2026, 12, 14, 9)).includes("calm-company"), "worked late")
  const weekend = M.freshState()
  for (let d = 7; d <= 11; d++) M.onActivity(weekend, at(2026, 12, d, 9))
  M.onActivity(weekend, at(2026, 12, 12, 11))
  assert.ok(!M.onActivity(weekend, at(2026, 12, 14, 9)).includes("calm-company"), "worked the weekend")
  const short = M.freshState()
  for (let d = 7; d <= 10; d++) M.onActivity(short, at(2026, 12, d, 9))
  assert.ok(!M.onActivity(short, at(2026, 12, 14, 9)).includes("calm-company"), "a day missing")
}

// DHH: editor, Omawrite, and video meetings.
{
  const s = M.freshState(), r = runtime()
  assert.deepStrictEqual(M.onOpenWindow(s, r, "a,1,org.omarchy.nvim,x", 1), ["happiness"])
  assert.deepStrictEqual(M.onOpenWindow(s, r, "b,1,omawrite,x", 1), ["getting-real"])
  assert.deepStrictEqual(M.onOpenWindow(s, r, "c,1,chrome-app.zoom.us__wc_home-Default,x", 1), ["web-native", "meetings"])
  assert.deepStrictEqual(M.onOpenWindow(s, r, "d,1,org.omarchy.cliamp,x", 1), ["dj"])
  assert.deepStrictEqual(M.onOpenWindow(s, r, "e,1,omacalc,x", 1), ["mathlete"])
  assert.deepStrictEqual(M.onOpenWindow(s, r, "f,1,obsidian,x", 1), ["second-brain"])
}

// Fun: dates, 13:37, never mind, whiplash, deep work, full house, and the rest.
{
  const s = M.freshState()
  assert.ok(M.onActivity(s, at(2027, 3, 14)).includes("pi-day"))
  assert.ok(M.onActivity(s, at(2027, 10, 31)).includes("spooky"))
  assert.ok(M.onActivity(s, at(2026, 11, 13)).includes("friday-13"), "2026-11-13 is a Friday")
  assert.ok(!M.onActivity(M.freshState(), at(2026, 12, 13)).includes("friday-13"), "a Sunday the 13th")
  const r = runtime()
  assert.deepStrictEqual(M.onTick(s, r, at(2026, 5, 5, 13, 36)), [])
  assert.deepStrictEqual(M.onTick(s, r, at(2026, 5, 5, 13, 37)), ["elite"])

  const n = M.freshState(), nr = runtime()
  M.onOpenWindow(n, nr, "aa,1,foot,x", 1000)
  assert.deepStrictEqual(M.onCloseWindow(n, nr, "aa", 5000), [], "4 seconds is too long")
  M.onOpenWindow(n, nr, "bb,1,foot,x", 10000)
  assert.deepStrictEqual(M.onCloseWindow(n, nr, "bb", 12000), ["never-mind"])
  assert.deepStrictEqual(Object.keys(nr.opened), [], "closed windows are forgotten")
  for (let i = 0; i < 100; i++) M.onOpenWindow(n, nr, "w" + i + ",1,foot,x", 100000 + i * 1000)
  assert.ok(Object.keys(nr.opened).length <= 4, "only recent opens are remembered")

  const w = M.freshState(), wr = runtime()
  for (let i = 0; i < 9; i++) M.onWorkspaceSwitch(w, wr, i * 600)
  assert.deepStrictEqual(M.onWorkspaceSwitch(w, wr, 9 * 600), [], "more than 5 seconds")
  assert.deepStrictEqual(M.onWorkspaceSwitch(w, wr, 9 * 600 + 100), ["whiplash"])

  const d = M.freshState(), dr = runtime()
  const t0 = at(2026, 5, 5, 9).getTime()
  M.onWindows(d, dr, 1, 1, t0, 1)
  assert.deepStrictEqual(M.onTick(d, dr, new Date(t0 + M.DEEP_WORK_MS - 1000)), [])
  assert.deepStrictEqual(M.onTick(d, dr, new Date(t0 + M.DEEP_WORK_MS)), ["deep-work"])
  const d2 = M.freshState(), dr2 = runtime()
  M.onWindows(d2, dr2, 1, 1, t0, 1)
  M.onWindows(d2, dr2, 2, 1, t0 + 60000, 2)
  assert.deepStrictEqual(M.onTick(d2, dr2, new Date(t0 + M.DEEP_WORK_MS + 5)), [], "a second window broke the focus")
  const d3 = M.freshState(), dr3 = runtime()
  M.onWindows(d3, dr3, 1, 1, t0, 1)
  assert.ok(M.onWindows(d3, dr3, 2, 1, t0 + M.DEEP_WORK_MS + 1, 2).includes("deep-work"), "judged when it ends, too")

  const f = M.freshState()
  assert.ok(M.onWindows(f, runtime(), 5, 1, 1, 5).includes("full-house"))
  assert.deepStrictEqual(M.workspaceStats([1, 1, 2, 1, -98, -98, 0]), { busy: 2, most: 3 })
  assert.ok(M.onWindows(f, runtime(), 12, 10, 1, 2).includes("grand-tour"))

  const e = M.freshState()
  for (let i = 0; i < 49; i++) M.onOpenLayer(e, "omarchy-emojis", 1)
  assert.ok(M.onOpenLayer(e, "omarchy-emojis", 1).includes("emoji-overlord"))
  assert.ok(e.tools.includes("emojis"))
  for (let i = 0; i < 99; i++) M.onWindowMoved(e, 1)
  assert.deepStrictEqual(M.onWindowMoved(e, 1), ["moving-day"])
  assert.deepStrictEqual(M.onHyprEvent(e, "changefloatingmode", "addr,0", 1), [])
  assert.deepStrictEqual(M.onHyprEvent(e, "changefloatingmode", "addr,1", 1), ["float-on"])
  assert.deepStrictEqual(M.onHyprEvent(e, "togglegroup", "0,addr", 1), [])
  assert.deepStrictEqual(M.onHyprEvent(e, "togglegroup", "1,addr,addr2", 1), ["stacked"])
  assert.deepStrictEqual(M.onReport(e, "nonsense", 1), [])
  assert.deepStrictEqual(M.onReport(e, "bar-hidden", 1), ["zen-mode"])
}

// The new state round-trips and stays bounded.
{
  const s = M.freshState()
  M.onFirstRun(s, at(2026, 1, 2))
  M.onActivity(s, at(2026, 1, 2, 9))
  M.onBuiltinThemes(s, "nord\nrose-pine", 1)
  assert.deepStrictEqual(M.parse(M.serialize(s)), s)
  const hostile = M.sanitize({ hoursSeen: 2 ** 40 - 1, calmWeekdays: 255, calmBroken: "yes", calmWeek: "monday",
                               builtinThemes: ["nord", "<x>"], trackingSince: -5, lastConfigEdit: "x" })
  assert.strictEqual(hostile.hoursSeen, 0)
  assert.strictEqual(hostile.calmWeekdays, 0)
  assert.strictEqual(M.sanitize({ hoursSeen: 0xFFFFFF, calmWeekdays: 31 }).hoursSeen, 0xFFFFFF)
  assert.strictEqual(hostile.calmBroken, false)
  assert.strictEqual(hostile.calmWeek, "")
  assert.deepStrictEqual(hostile.builtinThemes, ["nord"])
  assert.strictEqual(hostile.trackingSince, 0)
  assert.strictEqual(hostile.lastConfigEdit, 0)
}

console.log("model tests passed")
