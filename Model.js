.pragma library

// Pure rules for Desktop Achievements. No QML imports, so node can test them
// (node tests/model.test.js). The service feeds events in; every function
// that can unlock something returns the ids it unlocked, in order.

var VERSION = 1

var COMMON = 0, RARE = 1, EPIC = 2, LEGENDARY = 3
var RARITIES = ["common", "rare", "epic", "legendary"]

// goal/key: a count to reach and the state counter that counts toward it.
// secret: the name stays hidden until it unlocks; only a riddle shows.
// rarity: how hard it is, shown on the card, the notification and the share card.
var ACHIEVEMENTS = [
  // The desk and the clock.
  { id: "first-light",     glyph: "\u{F0674}", rarity: COMMON },
  { id: "night-owl",       glyph: "\u{F03D2}", rarity: RARE },
  { id: "early-bird",      glyph: "\u{F15C6}", rarity: RARE },
  { id: "daily-driver",    glyph: "\u{F0238}", rarity: RARE,      goal: 7,     key: "streak" },
  { id: "unbreakable",     glyph: "\u{F1807}", rarity: EPIC,      goal: 30,    key: "streak" },
  { id: "weekend-warrior", glyph: "\u{F0092}", rarity: COMMON },
  { id: "centurion",       glyph: "\u{F01A5}", rarity: EPIC,      goal: 100,   key: "daysUsed" },
  { id: "year-of-linux",   glyph: "\u{F18BC}", rarity: LEGENDARY, goal: 365,   key: "daysUsed" },
  { id: "marathon",        glyph: "\u{F023C}", rarity: EPIC,      goal: 7,     key: "maxUptimeDays" },
  { id: "ultramarathon",   glyph: "\u{F070E}", rarity: LEGENDARY, goal: 30,    key: "maxUptimeDays" },

  // Windows and workspaces.
  { id: "hoarder",         glyph: "\u{F05B2}", rarity: RARE,      goal: 20,    key: "maxWindows" },
  { id: "full-house",      glyph: "\u{F18A1}", rarity: COMMON,    goal: 5,     key: "maxOnOne" },
  { id: "juggler",         glyph: "\u{F0570}", rarity: RARE,      goal: 8,     key: "maxWorkspaces" },
  { id: "grand-tour",      glyph: "\u{F0F58}", rarity: EPIC,      goal: 10,    key: "maxWorkspaces" },
  { id: "clean-desk",      glyph: "\u{F00E2}", rarity: COMMON },
  { id: "deep-work",       glyph: "\u{F117B}", rarity: RARE },
  { id: "speed-demon",     glyph: "\u{F046E}", rarity: RARE },
  { id: "never-mind",      glyph: "\u{F054D}", rarity: COMMON },
  { id: "wrangler",        glyph: "\u{F003B}", rarity: RARE,      goal: 1000,  key: "windowsOpened" },
  { id: "window-legend",   glyph: "\u{F0898}", rarity: EPIC,      goal: 10000, key: "windowsOpened" },
  { id: "nomad",           glyph: "\u{F0D20}", rarity: RARE,      goal: 1000,  key: "workspaceSwitches" },
  { id: "whiplash",        glyph: "\u{F059D}", rarity: COMMON },
  { id: "moving-day",      glyph: "\u{F0788}", rarity: RARE,      goal: 100,   key: "moves" },
  { id: "float-on",        glyph: "\u{F06D3}", rarity: COMMON },
  { id: "stacked",         glyph: "\u{F0328}", rarity: COMMON },
  { id: "mission-control", glyph: "\u{F037A}", rarity: COMMON },
  { id: "zen-mode",        glyph: "\u{F0CD1}", rarity: COMMON },

  // Looks.
  { id: "theme-hopper",    glyph: "\u{F03D8}", rarity: COMMON,    goal: 5,     key: "themeSwitchesToday" },
  { id: "chameleon",       glyph: "\u{F050E}", rarity: RARE,      goal: 10,    key: "themesTried" },
  { id: "taste-the-rainbow", glyph: "\u{F08B5}", rarity: LEGENDARY, goal: -1,  key: "builtinTried" },

  // Omarchy's own ways of working: the menu, the hotkeys, TUIs, web apps,
  // making it yours, and riding the rolling release.
  { id: "omakase",         glyph: "\u{F0A70}", rarity: RARE,      goal: 100,   key: "menus" },
  { id: "terminal-velocity", glyph: "\u{F018D}", rarity: RARE,    goal: 100,   key: "terminals" },
  { id: "command-line-lifer", glyph: "\u{F07B7}", rarity: EPIC,   goal: 1000,  key: "terminals" },
  { id: "under-the-hood",  glyph: "\u{F029A}", rarity: COMMON },
  { id: "containerized",   glyph: "\u{F0868}", rarity: COMMON },
  { id: "web-native",      glyph: "\u{F059F}", rarity: COMMON },
  { id: "toolbelt",        glyph: "\u{F09AC}", rarity: COMMON,    goal: 3,     key: "toolsUsed" },
  { id: "emoji-overlord",  glyph: "\u{F0C71}", rarity: RARE,      goal: 50,    key: "emojiOpens" },
  { id: "speak-up",        glyph: "\u{F05CB}", rarity: COMMON },
  { id: "dj",              glyph: "\u{F075A}", rarity: COMMON },
  { id: "mathlete",        glyph: "\u{F0A9A}", rarity: COMMON },
  { id: "second-brain",    glyph: "\u{F09D1}", rarity: COMMON },
  { id: "make-it-yours",   glyph: "\u{F1323}", rarity: RARE },
  { id: "rolling-release", glyph: "\u{F06B0}", rarity: COMMON },

  // What DHH keeps saying, turned into things you do.
  { id: "convention",      glyph: "\u{F13CE}", rarity: RARE,      goal: 7,     key: "quietDays" },
  { id: "happiness",       glyph: "\u{F02D1}", rarity: COMMON },
  { id: "getting-real",    glyph: "\u{F0D12}", rarity: COMMON },
  { id: "calm-company",    glyph: "\u{F04B9}", rarity: EPIC },
  { id: "le-mans",         glyph: "\u{F0D93}", rarity: LEGENDARY, goal: 24,    key: "hoursSeen" },

  // Secrets.
  { id: "special-agent",   glyph: "\u{F0774}", rarity: COMMON,    secret: true },
  { id: "stuck-on-you",    glyph: "\u{F0403}", rarity: COMMON,    secret: true },
  { id: "tunnel-vision",   glyph: "\u{F0293}", rarity: COMMON,    secret: true },
  { id: "locksmith",       glyph: "\u{F033E}", rarity: RARE,      secret: true, goal: 25, key: "locks" },
  { id: "witching-hour",   glyph: "\u{F0594}", rarity: RARE,      secret: true },
  { id: "elite",           glyph: "\u{F0C6B}", rarity: RARE,      secret: true },
  { id: "pi-day",          glyph: "\u{F03FF}", rarity: COMMON,    secret: true },
  { id: "spooky",          glyph: "\u{F0BBF}", rarity: COMMON,    secret: true },
  { id: "friday-13",       glyph: "\u{F068C}", rarity: RARE,      secret: true },
  { id: "festive",         glyph: "\u{F0531}", rarity: RARE,      secret: true },
  { id: "fresh-start",     glyph: "\u{F0E30}", rarity: RARE,      secret: true },
  { id: "hey-there",       glyph: "\u{F01EE}", rarity: COMMON,    secret: true },
  { id: "shape-up",        glyph: "\u{F0EDD}", rarity: COMMON,    secret: true },
  { id: "meetings",        glyph: "\u{F13E3}", rarity: COMMON,    secret: true },
  { id: "completionist",   glyph: "\u{F0538}", rarity: LEGENDARY, secret: true }
]

// The trophy grows with the collection. at: unlocks needed for the level.
var LEVELS = [
  { id: "newcomer",  at: 0,  glyph: "\u{F053A}" },
  { id: "bronze",    at: 4,  glyph: "\u{F053C}" },
  { id: "silver",    at: 10, glyph: "\u{F053B}" },
  { id: "gold",      at: 20, glyph: "\u{F0538}" },
  { id: "platinum",  at: 32, glyph: "\u{F0539}" },
  { id: "diamond",   at: 44, glyph: "\u{F01C8}" },
  { id: "legend",    at: 56, glyph: "\u{F01A5}" },
  { id: "omarchist", at: 64, glyph: "\u{F17DC}" }
]

// Window classes of the terminals Omarchy ships or offers (lowercased).
var TERMINALS = ["alacritty", "foot", "footclient", "kitty", "com.mitchellh.ghostty", "ghostty", "org.wezfurlong.wezterm"]
// Editors Omarchy can set as the default: TUIs get org.omarchy.<name>.
var EDITORS = ["org.omarchy.nvim", "org.omarchy.vim", "org.omarchy.vi", "org.omarchy.hx", "org.omarchy.helix",
               "org.omarchy.micro", "org.omarchy.nano", "org.omarchy.fresh", "nvim", "code", "code-oss",
               "vscodium", "dev.zed.zed", "zed", "sublime_text", "cursor"]
// Omarchy overlays (layer-shell namespaces) that count toward Toolbelt.
var TOOLS = { "omarchy-emojis": "emojis", "omarchy-clipboard": "clipboard", "omarchy-reminders": "reminders" }
// A Chromium-family web app: <browser>-<host>__<path>-<profile>.
var WEBAPP_CLASS = /^[a-z][a-z0-9]*(-[a-z0-9]+)*-[a-z0-9.-]+\.[a-z]{2,}__/i

var DAY_MS = 86400000
var CLEAN_DESK_PEAK = 10          // windows open since the desk was last empty
var SPEED_DEMON_COUNT = 10        // windows opened...
var SPEED_DEMON_WINDOW_MS = 60000 // ...within this long
var WHIPLASH_COUNT = 10           // workspace switches...
var WHIPLASH_WINDOW_MS = 5000     // ...within this long
var NEVER_MIND_MS = 3000          // a window closed this soon after it opened
var DEEP_WORK_MS = 25 * 60000     // one window, alone, this long
var CONVENTION_DAYS = 7           // days without touching the Hyprland config
var CALM_START_HOUR = 7           // a calm workday stays inside these hours
var CALM_END_HOUR = 18
var MAX_THEMES = 200
var MAX_COUNTER = 1000000000
var COUNTERS = ["windowsOpened", "workspaceSwitches", "locks", "daysUsed", "streak",
                "maxWindows", "maxWorkspaces", "maxOnOne", "maxUptimeDays", "themeSwitchesToday",
                "menus", "terminals", "emojiOpens", "moves", "trackingSince", "lastConfigEdit"]

function byId(id) {
  for (var i = 0; i < ACHIEVEMENTS.length; i++) if (ACHIEVEMENTS[i].id === id) return ACHIEVEMENTS[i]
  return null
}

function pad2(n) { return (n < 10 ? "0" : "") + n }

// Local calendar day, so a day turns over at the user's midnight.
function dayKey(date) {
  return date.getFullYear() + "-" + pad2(date.getMonth() + 1) + "-" + pad2(date.getDate())
}

// Built from the calendar fields, so a DST change can't skip or repeat a day.
function shiftDay(date, days) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, 12)
}

// The Monday that starts date's week.
function mondayOf(date) {
  return shiftDay(date, -((date.getDay() + 6) % 7))
}

function bitCount(n) {
  var c = 0
  for (n = n >>> 0; n; n = n >>> 1) c += n & 1
  return c
}

function freshState() {
  return {
    version: VERSION,
    unlocked: {},          // id -> unlock time (ms)
    unseen: [],            // unlocked since the card was last opened
    windowsOpened: 0,
    workspaceSwitches: 0,
    locks: 0,
    daysUsed: 0,
    streak: 0,
    lastDay: "",
    lastSaturday: "",
    maxWindows: 0,
    maxWorkspaces: 0,
    maxOnOne: 0,
    maxUptimeDays: 0,
    themes: [],
    builtinThemes: [],     // the themes Omarchy ships, as listed at startup
    lastTheme: "",
    themeDay: "",
    themeSwitchesToday: 0,
    menus: 0,
    terminals: 0,
    emojiOpens: 0,
    moves: 0,
    tools: [],             // which Toolbelt overlays have been opened
    omarchyVersion: "",    // the version seen at the last shell start
    hoursSeen: 0,          // bit n: at the desk at some point in hour n
    calmWeek: "",          // Monday of the week being judged for Calm Company
    calmWeekdays: 0,       // bit n: weekday n (Mon = 0) used that week
    calmBroken: false,     // worked late, early, or on the weekend that week
    trackingSince: 0,      // when this machine started counting (ms)
    lastConfigEdit: 0      // last change to the Hyprland config (ms)
  }
}

function cleanDay(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : ""
}

function cleanTheme(value) {
  var s = String(value === undefined || value === null ? "" : value).trim().toLowerCase()
  return /^[a-z0-9][a-z0-9._-]{0,63}$/.test(s) ? s : ""
}

function cleanVersion(value) {
  var s = String(value === undefined || value === null ? "" : value).trim()
  return /^[0-9A-Za-z][0-9A-Za-z.+_~-]{0,63}$/.test(s) ? s : ""
}

function cleanCount(value) {
  var n = Math.floor(Number(value))
  return isFinite(n) && n > 0 ? Math.min(n, MAX_COUNTER) : 0
}

function cleanThemeList(list, limit) {
  var out = []
  if (!Array.isArray(list)) return out
  for (var i = 0; i < list.length && out.length < limit; i++) {
    var name = cleanTheme(list[i])
    if (name && out.indexOf(name) === -1) out.push(name)
  }
  return out
}

// The state file is ours, but it is read back from disk, so it is bounded and
// typed before anything trusts it. Unknown ids and fields are dropped.
function sanitize(raw) {
  var s = freshState()
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return s
  for (var i = 0; i < COUNTERS.length; i++) {
    var n = Math.floor(Number(raw[COUNTERS[i]]))
    // Times are milliseconds and may pass the counter cap.
    s[COUNTERS[i]] = /^(trackingSince|lastConfigEdit)$/.test(COUNTERS[i])
      ? (isFinite(n) && n > 0 ? n : 0) : cleanCount(raw[COUNTERS[i]])
  }
  s.lastDay = cleanDay(raw.lastDay)
  s.lastSaturday = cleanDay(raw.lastSaturday)
  s.themeDay = cleanDay(raw.themeDay)
  s.calmWeek = cleanDay(raw.calmWeek)
  // Bit sets out of their range are damage, not data.
  var weekdays = cleanCount(raw.calmWeekdays), hours = cleanCount(raw.hoursSeen)
  s.calmWeekdays = weekdays <= 31 ? weekdays : 0
  s.calmBroken = raw.calmBroken === true
  s.hoursSeen = hours <= 0xFFFFFF ? hours : 0
  s.lastTheme = cleanTheme(raw.lastTheme)
  s.omarchyVersion = cleanVersion(raw.omarchyVersion)
  s.themes = cleanThemeList(raw.themes, MAX_THEMES)
  s.builtinThemes = cleanThemeList(raw.builtinThemes, MAX_THEMES)
  if (Array.isArray(raw.tools)) {
    for (var k in TOOLS) if (raw.tools.indexOf(TOOLS[k]) !== -1) s.tools.push(TOOLS[k])
  }
  if (raw.unlocked && typeof raw.unlocked === "object" && !Array.isArray(raw.unlocked)) {
    for (var a = 0; a < ACHIEVEMENTS.length; a++) {
      var at = Number(raw.unlocked[ACHIEVEMENTS[a].id])
      if (isFinite(at) && at > 0) s.unlocked[ACHIEVEMENTS[a].id] = Math.floor(at)
    }
  }
  if (Array.isArray(raw.unseen)) {
    for (var u = 0; u < raw.unseen.length; u++) {
      var id = String(raw.unseen[u])
      if (s.unlocked[id] && s.unseen.indexOf(id) === -1) s.unseen.push(id)
    }
  }
  return s
}

function parse(text) {
  try { return sanitize(JSON.parse(String(text || ""))) } catch (e) { return freshState() }
}

function isUnlocked(state, id) { return !!state.unlocked[id] }

function unlockedCount(state) {
  var n = 0
  for (var i = 0; i < ACHIEVEMENTS.length; i++) if (state.unlocked[ACHIEVEMENTS[i].id]) n++
  return n
}

// The index into LEVELS for a number of unlocks.
function levelFor(count) {
  var level = 0
  for (var i = 0; i < LEVELS.length; i++) if (count >= LEVELS[i].at) level = i
  return level
}

// { value, goal } toward the next level, or null at the top.
function levelProgress(count) {
  var level = levelFor(count)
  if (level >= LEVELS.length - 1) return null
  return { value: count - LEVELS[level].at, goal: LEVELS[level + 1].at - LEVELS[level].at }
}

// Unlocks id once, and Completionist when it was the last one missing.
function unlock(state, id, nowMs, out) {
  if (!byId(id) || state.unlocked[id]) return out
  state.unlocked[id] = nowMs
  state.unseen.push(id)
  out.push(id)
  if (id !== "completionist" && !state.unlocked["completionist"]
      && unlockedCount(state) === ACHIEVEMENTS.length - 1)
    unlock(state, "completionist", nowMs, out)
  return out
}

function goalOf(state, a) {
  if (a.key === "builtinTried") return state.builtinThemes.length
  return a.goal || 0
}

function progressValue(state, a, date) {
  if (!a.key) return 0
  if (a.key === "themesTried") return state.themes.length
  if (a.key === "toolsUsed") return state.tools.length
  if (a.key === "hoursSeen") return bitCount(state.hoursSeen)
  if (a.key === "builtinTried") {
    var n = 0
    for (var i = 0; i < state.builtinThemes.length; i++) if (state.themes.indexOf(state.builtinThemes[i]) !== -1) n++
    return n
  }
  if (a.key === "themeSwitchesToday")
    return !date || state.themeDay === dayKey(date) ? state.themeSwitchesToday : 0
  if (a.key === "quietDays") {
    if (!date || !state.trackingSince) return 0
    return Math.max(0, Math.floor((date.getTime() - Math.max(state.trackingSince, state.lastConfigEdit)) / DAY_MS))
  }
  return state[a.key] || 0
}

// Unlocks every counted achievement whose counter has reached its goal.
// Quiet days are judged on the clock, in onActivity.
function checkGoals(state, nowMs, out) {
  for (var i = 0; i < ACHIEVEMENTS.length; i++) {
    var a = ACHIEVEMENTS[i]
    var goal = goalOf(state, a)
    if (goal > 0 && a.key !== "quietDays" && progressValue(state, a, null) >= goal) unlock(state, a.id, nowMs, out)
  }
  return out
}

// { value, goal } for an achievement that counts toward something, else null.
function progress(state, id, date) {
  var a = byId(id)
  if (!a || !a.key) return null
  var goal = goalOf(state, a)
  if (goal <= 0) return null
  return { value: Math.min(progressValue(state, a, date), goal), goal: goal }
}

// First run of the plugin: there is no state file yet.
function onFirstRun(state, date) {
  state.trackingSince = date.getTime()
  return unlock(state, "first-light", date.getTime(), [])
}

// A state file from before trackingSince existed starts counting now.
function ensureTracking(state, nowMs) {
  if (!state.trackingSince) state.trackingSince = nowMs
}

// Judges the week before when a new one starts: Calm Company needs all five
// weekdays used, none of them late or early, and the weekend left alone.
function noteWeek(state, date, out) {
  var now = date.getTime()
  var monday = dayKey(mondayOf(date))
  if (state.calmWeek !== monday) {
    if (state.calmWeek && state.calmWeek < monday && state.calmWeekdays === 31 && !state.calmBroken)
      unlock(state, "calm-company", now, out)
    state.calmWeek = monday
    state.calmWeekdays = 0
    state.calmBroken = false
  }
  var weekday = (date.getDay() + 6) % 7 // Mon = 0 ... Sun = 6
  var hour = date.getHours()
  if (weekday >= 5) state.calmBroken = true
  else {
    state.calmWeekdays |= 1 << weekday
    if (hour < CALM_START_HOUR || hour >= CALM_END_HOUR) state.calmBroken = true
  }
}

// Any sign of the user at the desk. Called at most about once a minute.
function onActivity(state, date) {
  var now = date.getTime()
  var out = []
  var today = dayKey(date)
  if (state.lastDay !== today) {
    var yesterday = dayKey(shiftDay(date, -1))
    state.streak = state.lastDay === yesterday ? state.streak + 1 : 1
    state.daysUsed = Math.min(state.daysUsed + 1, MAX_COUNTER)
    state.lastDay = today
    if (date.getDay() === 6) state.lastSaturday = today
    if (date.getDay() === 0 && state.lastSaturday === yesterday) unlock(state, "weekend-warrior", now, out)
  }
  noteWeek(state, date, out)
  var hour = date.getHours()
  state.hoursSeen = (state.hoursSeen | (1 << hour)) & 0xFFFFFF
  if (hour >= 2 && hour < 5) unlock(state, "night-owl", now, out)
  if (hour === 5) unlock(state, "early-bird", now, out)
  var month = date.getMonth() + 1, day = date.getDate()
  if (month === 12 && day >= 24 && day <= 26) unlock(state, "festive", now, out)
  if (month === 1 && day === 1) unlock(state, "fresh-start", now, out)
  if (month === 3 && day === 14) unlock(state, "pi-day", now, out)
  if (month === 10 && day === 31) unlock(state, "spooky", now, out)
  if (day === 13 && date.getDay() === 5) unlock(state, "friday-13", now, out)
  if (progressValue(state, byId("convention"), date) >= CONVENTION_DAYS) unlock(state, "convention", now, out)
  return checkGoals(state, now, out)
}

// Every Hyprland event: what has to be caught to the minute, or by a window
// that has been alone long enough. Cheap, and changes nothing otherwise.
function onTick(state, runtime, date) {
  var out = []
  var now = date.getTime()
  if (date.getHours() === 13 && date.getMinutes() === 37) unlock(state, "elite", now, out)
  if (runtime.soloSince > 0 && now - runtime.soloSince >= DEEP_WORK_MS) unlock(state, "deep-work", now, out)
  return out
}

// windowCount: windows open now; workspaceCount: numbered workspaces holding
// one; maxOnOne: the most windows on a single workspace. runtime is
// in-memory only: { peakSinceEmpty, soloSince }.
function onWindows(state, runtime, windowCount, workspaceCount, nowMs, maxOnOne) {
  var out = []
  if (windowCount > state.maxWindows) state.maxWindows = Math.min(windowCount, MAX_COUNTER)
  if (workspaceCount > state.maxWorkspaces) state.maxWorkspaces = Math.min(workspaceCount, MAX_COUNTER)
  if (maxOnOne > state.maxOnOne) state.maxOnOne = Math.min(maxOnOne, MAX_COUNTER)
  if (windowCount > runtime.peakSinceEmpty) runtime.peakSinceEmpty = windowCount
  if (windowCount === 0) {
    if (runtime.peakSinceEmpty >= CLEAN_DESK_PEAK) unlock(state, "clean-desk", nowMs, out)
    runtime.peakSinceEmpty = 0
  }
  // Deep Work: the time a single window spent alone, judged as that ends.
  if (runtime.soloSince > 0 && nowMs - runtime.soloSince >= DEEP_WORK_MS) unlock(state, "deep-work", nowMs, out)
  if (windowCount !== 1) runtime.soloSince = 0
  else if (!runtime.soloSince) runtime.soloSince = nowMs
  return checkGoals(state, nowMs, out)
}

// runtime.recentOpens holds the open times inside the Speed Demon window.
function onWindowOpened(state, runtime, nowMs) {
  var out = []
  state.windowsOpened = Math.min(state.windowsOpened + 1, MAX_COUNTER)
  runtime.recentOpens = recentWithin(runtime.recentOpens, nowMs, SPEED_DEMON_WINDOW_MS, SPEED_DEMON_COUNT)
  if (runtime.recentOpens.length >= SPEED_DEMON_COUNT) unlock(state, "speed-demon", nowMs, out)
  return checkGoals(state, nowMs, out)
}

// The times in list still inside the window, plus now, keeping at most keep.
function recentWithin(list, nowMs, windowMs, keep) {
  var recent = []
  var since = nowMs - windowMs
  for (var i = 0; i < (list || []).length; i++) if (list[i] > since) recent.push(list[i])
  recent.push(nowMs)
  return recent.slice(-keep)
}

function onWorkspaceSwitch(state, runtime, nowMs) {
  var out = []
  state.workspaceSwitches = Math.min(state.workspaceSwitches + 1, MAX_COUNTER)
  runtime.recentSwitches = recentWithin(runtime.recentSwitches, nowMs, WHIPLASH_WINDOW_MS, WHIPLASH_COUNT)
  if (runtime.recentSwitches.length >= WHIPLASH_COUNT) unlock(state, "whiplash", nowMs, out)
  return checkGoals(state, nowMs, out)
}

// A window moved to another workspace.
function onWindowMoved(state, nowMs) {
  state.moves = Math.min(state.moves + 1, MAX_COUNTER)
  return checkGoals(state, nowMs, [])
}

// The theme name as the shell read it. The first reading after startup only
// records the theme; a different name from the last one is a switch.
function onTheme(state, rawName, date) {
  var out = []
  var name = cleanTheme(rawName)
  if (!name) return out
  var now = date.getTime()
  if (state.themes.indexOf(name) === -1 && state.themes.length < MAX_THEMES) state.themes.push(name)
  if (state.lastTheme && state.lastTheme !== name) {
    var today = dayKey(date)
    if (state.themeDay !== today) { state.themeDay = today; state.themeSwitchesToday = 0 }
    state.themeSwitchesToday = Math.min(state.themeSwitchesToday + 1, MAX_COUNTER)
    if (date.getHours() === 0) unlock(state, "witching-hour", now, out)
  }
  state.lastTheme = name
  return checkGoals(state, now, out)
}

// The themes Omarchy ships: one name per line, as listed at startup.
function onBuiltinThemes(state, text, nowMs) {
  var names = cleanThemeList(String(text || "").split("\n"), MAX_THEMES)
  if (names.length) state.builtinThemes = names
  return checkGoals(state, nowMs, [])
}

function onLock(state, nowMs) {
  state.locks = Math.min(state.locks + 1, MAX_COUNTER)
  return checkGoals(state, nowMs, [])
}

function onUptime(state, seconds, nowMs) {
  var days = Math.floor(Number(seconds) / 86400)
  if (isFinite(days) && days > state.maxUptimeDays) state.maxUptimeDays = Math.min(days, MAX_COUNTER)
  return checkGoals(state, nowMs, [])
}

function onMonitors(state, count, nowMs) {
  return count >= 2 ? unlock(state, "mission-control", nowMs, []) : []
}

// A file of the Hyprland config changed: the convention clock starts over.
function onConfigEdit(state, nowMs) {
  state.lastConfigEdit = nowMs
  return []
}

// Things the bar itself sees, by name: only names on this list do anything.
function onReport(state, what, nowMs) {
  return what === "bar-hidden" ? unlock(state, "zen-mode", nowMs, []) : []
}

// A raw Hyprland event that unlocks something by itself happening.
// fullscreen: "1" entering; pin, changefloatingmode: "address,1" turning on;
// togglegroup: "1,addresses" making a group; activespecial: "name,monitor"
// with a name when a special workspace opens.
function onHyprEvent(state, name, data, nowMs) {
  var out = []
  var fields = String(data || "").split(",")
  if (name === "fullscreen" && fields[0] === "1") unlock(state, "tunnel-vision", nowMs, out)
  else if (name === "pin" && fields[fields.length - 1] === "1") unlock(state, "stuck-on-you", nowMs, out)
  else if (name === "changefloatingmode" && fields[fields.length - 1] === "1") unlock(state, "float-on", nowMs, out)
  else if (name === "togglegroup" && fields[0] === "1") unlock(state, "stacked", nowMs, out)
  else if (name === "activespecial" && fields[0] !== "") unlock(state, "special-agent", nowMs, out)
  return out
}

// A window opened. data is Hyprland's "address,workspace,class,title"; only
// the class is looked at, and it is never stored. runtime.opened remembers
// when each recent window opened, for Never Mind.
function onOpenWindow(state, runtime, data, nowMs) {
  var out = []
  var fields = String(data || "").split(",")
  var address = fields[0]
  if (address && runtime) {
    var kept = {}
    for (var key in runtime.opened) if (nowMs - runtime.opened[key] <= NEVER_MIND_MS) kept[key] = runtime.opened[key]
    kept[address] = nowMs
    runtime.opened = kept
  }
  var cls = String(fields[2] || "").toLowerCase()
  if (!cls) return out
  if (TERMINALS.indexOf(cls) !== -1) state.terminals = Math.min(state.terminals + 1, MAX_COUNTER)
  else if (EDITORS.indexOf(cls) !== -1) unlock(state, "happiness", nowMs, out)
  else if (cls === "org.omarchy.btop") unlock(state, "under-the-hood", nowMs, out)
  else if (cls === "org.omarchy.lazydocker" || cls === "org.omarchy.omarchy-launch-docker-tui") unlock(state, "containerized", nowMs, out)
  else if (cls === "org.omarchy.cliamp") unlock(state, "dj", nowMs, out)
  else if (cls === "omacalc") unlock(state, "mathlete", nowMs, out)
  else if (cls === "omawrite") unlock(state, "getting-real", nowMs, out)
  else if (cls === "obsidian") unlock(state, "second-brain", nowMs, out)
  else if (cls === "zoom" || cls === "us.zoom.zoom") unlock(state, "meetings", nowMs, out)
  else if (WEBAPP_CLASS.test(cls)) {
    unlock(state, "web-native", nowMs, out)
    var host = cls.replace(/^[^_]*?-(?=[a-z0-9.-]+\.[a-z]{2,}__)/, "").split("__")[0]
    if (/(^|\.)hey\.com$/.test(host)) unlock(state, "hey-there", nowMs, out)
    if (/(^|\.)(basecamp\.com|37signals\.com)$/.test(host)) unlock(state, "shape-up", nowMs, out)
    if (/(^|\.)(zoom\.us|meet\.google\.com|teams\.microsoft\.com)$/.test(host)) unlock(state, "meetings", nowMs, out)
  }
  return checkGoals(state, nowMs, out)
}

// A window closed: data is its address.
function onCloseWindow(state, runtime, data, nowMs) {
  var out = []
  var address = String(data || "").split(",")[0]
  var opened = runtime && runtime.opened ? runtime.opened[address] : 0
  if (opened && nowMs - opened <= NEVER_MIND_MS) unlock(state, "never-mind", nowMs, out)
  if (runtime && runtime.opened && opened) delete runtime.opened[address]
  return out
}

// An Omarchy overlay opened: data is its layer-shell namespace.
function onOpenLayer(state, data, nowMs) {
  var out = []
  var ns = String(data || "").split(",")[0]
  if (ns === "omarchy-menu") state.menus = Math.min(state.menus + 1, MAX_COUNTER)
  else if (ns === "omarchy-voice") unlock(state, "speak-up", nowMs, out)
  if (ns === "omarchy-emojis") state.emojiOpens = Math.min(state.emojiOpens + 1, MAX_COUNTER)
  if (TOOLS.hasOwnProperty(ns) && state.tools.indexOf(TOOLS[ns]) === -1) state.tools.push(TOOLS[ns])
  return checkGoals(state, nowMs, out)
}

// count: themes and plugins of the user's own making (see Service.qml).
function onCustomizations(state, count, nowMs) {
  return Number(count) > 0 ? unlock(state, "make-it-yours", nowMs, []) : []
}

// The installed Omarchy version, read once as the shell starts. An update
// restarts the shell, so a different version than last time is an update.
function onOmarchyVersion(state, raw, nowMs) {
  var out = []
  var version = cleanVersion(String(raw || "").split("\n")[0])
  if (!version) return out
  if (state.omarchyVersion && state.omarchyVersion !== version) unlock(state, "rolling-release", nowMs, out)
  state.omarchyVersion = version
  return out
}

// Per open window, its workspace id (special workspaces are negative):
// how many numbered workspaces hold one, and the most on any one of them.
function workspaceStats(workspaceIds) {
  var counts = {}
  var busy = 0, most = 0
  for (var i = 0; i < workspaceIds.length; i++) {
    var id = Number(workspaceIds[i])
    if (!(id > 0)) continue
    if (!counts[id]) { counts[id] = 0; busy++ }
    counts[id]++
    if (counts[id] > most) most = counts[id]
  }
  return { busy: busy, most: most }
}

function busyWorkspaces(workspaceIds) {
  return workspaceStats(workspaceIds).busy
}

function serialize(state) {
  return JSON.stringify(state, null, 2) + "\n"
}

if (typeof module !== "undefined") {
  module.exports = {
    ACHIEVEMENTS: ACHIEVEMENTS, LEVELS: LEVELS, RARITIES: RARITIES, CLEAN_DESK_PEAK: CLEAN_DESK_PEAK,
    SPEED_DEMON_COUNT: SPEED_DEMON_COUNT, WHIPLASH_COUNT: WHIPLASH_COUNT, DEEP_WORK_MS: DEEP_WORK_MS,
    MAX_THEMES: MAX_THEMES, DAY_MS: DAY_MS,
    byId: byId, dayKey: dayKey, freshState: freshState, sanitize: sanitize, parse: parse,
    isUnlocked: isUnlocked, unlockedCount: unlockedCount, unlock: unlock, progress: progress,
    levelFor: levelFor, levelProgress: levelProgress, ensureTracking: ensureTracking,
    onFirstRun: onFirstRun, onActivity: onActivity, onTick: onTick, onWindows: onWindows,
    onWindowOpened: onWindowOpened, onWorkspaceSwitch: onWorkspaceSwitch, onWindowMoved: onWindowMoved,
    onTheme: onTheme, onBuiltinThemes: onBuiltinThemes, onLock: onLock, onUptime: onUptime,
    onMonitors: onMonitors, onConfigEdit: onConfigEdit, onReport: onReport, onHyprEvent: onHyprEvent,
    onOpenWindow: onOpenWindow, onCloseWindow: onCloseWindow, onOpenLayer: onOpenLayer,
    onCustomizations: onCustomizations, onOmarchyVersion: onOmarchyVersion,
    workspaceStats: workspaceStats, busyWorkspaces: busyWorkspaces, serialize: serialize
  }
}
