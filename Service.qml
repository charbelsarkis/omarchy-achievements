import QtQuick
import Quickshell
import Quickshell.Hyprland
import Quickshell.Io
import qs.Commons
import qs.Commons as Commons
import "Model.js" as Model

// The one place achievements are tracked. Bar widgets exist per monitor, so
// they only read from here. Everything is driven by Hyprland events and file
// changes; nothing polls.
Item {
  id: root

  property var shell: null

  readonly property string stateHome: Quickshell.env("XDG_STATE_HOME") || Quickshell.env("HOME") + "/.local/state"
  readonly property string configHome: Quickshell.env("XDG_CONFIG_HOME") || Quickshell.env("HOME") + "/.config"
  readonly property string stateDir: stateHome + "/charbel.achievements"
  readonly property string statePath: stateDir + "/state.json"
  readonly property string themeNamePath: stateHome + "/omarchy/current/theme.name"
  readonly property string omarchyDir: Quickshell.env("OMARCHY_PATH") || "/usr/share/omarchy"
  readonly property string shareScript: String(Qt.resolvedUrl("share.py")).replace(/^file:\/\//, "")

  readonly property var achievements: Model.ACHIEVEMENTS
  readonly property var levels: Model.LEVELS
  readonly property int total: Model.ACHIEVEMENTS.length

  // The state object is mutated in place, so readers bind to revision.
  property var state: Model.freshState()
  property int revision: 0
  property bool ready: false
  readonly property int unlockedCount: { revision; return Model.unlockedCount(state) }
  readonly property int unseenCount: { revision; return state.unseen.length }
  readonly property int level: Model.levelFor(unlockedCount)

  // Raised on every unlock, for the bar to celebrate.
  signal celebrated()

  property var runtime: ({ peakSinceEmpty: 0, recentOpens: [], recentSwitches: [], opened: ({}), soloSince: 0 })
  property double lastActivityMs: 0
  readonly property int activityEveryMs: 60000
  property bool wasLocked: false

  Commons.Translations { id: strings; directory: Qt.resolvedUrl("i18n") }

  function isUnlocked(id) { return !!state.unlocked[id] }
  function isUnseen(id) { return state.unseen.indexOf(id) !== -1 }
  function unlockedAt(id) { return state.unlocked[id] || 0 }
  function progress(id) { return Model.progress(state, id, new Date()) }
  function levelProgress() { return Model.levelProgress(unlockedCount) }

  // Opening the card has shown the new ones.
  function markSeen() {
    if (!ready || state.unseen.length === 0) return
    state.unseen = []
    changed([])
  }

  // What the bar sees that the service can't: only names Model knows count.
  function report(what) {
    if (ready) changed(Model.onReport(state, String(what), Date.now()))
  }

  // Called after every rule: announces what unlocked, levels up, saves.
  function changed(unlocked) {
    var before = Model.levelFor(Model.unlockedCount(state) - unlocked.length)
    revision++
    saveTimer.restart()
    if (!unlocked.length) return
    for (var i = 0; i < unlocked.length; i++) announce(unlocked[i])
    var after = Model.levelFor(Model.unlockedCount(state))
    if (after > before) announceLevel(after)
    celebrated()
  }

  function rarityName(a) { return strings.t("rarity." + Model.RARITIES[a.rarity || 0]) }
  function levelName(index) { return strings.t("level." + Model.LEVELS[index].id) }

  // One square per badge for the share card's collection strip.
  function collectionMask() {
    var mask = ""
    for (var i = 0; i < Model.ACHIEVEMENTS.length; i++) mask += state.unlocked[Model.ACHIEVEMENTS[i].id] ? "1" : "0"
    return mask
  }

  function indexOf(id) {
    for (var i = 0; i < Model.ACHIEVEMENTS.length; i++) if (Model.ACHIEVEMENTS[i].id === id) return i
    return -1
  }

  function shortDate(ms) {
    return ms ? new Date(ms).toLocaleDateString(Qt.locale(Commons.I18n.formatLocale), "d MMM yyyy") : ""
  }

  // Everything share.py draws, for one card. Passed as one JSON argument.
  function baseCard(atMs) {
    var count = Model.unlockedCount(state)
    var levelIndex = Model.levelFor(count)
    var next = levelIndex + 1 < Model.LEVELS.length ? Model.LEVELS[levelIndex + 1] : null
    var progress = Model.levelProgress(count)
    var locale = Qt.locale(Commons.I18n.formatLocale)
    var when = new Date(atMs || Date.now())
    return {
      levelGlyph: Model.LEVELS[levelIndex].glyph,
      level: levelName(levelIndex),
      levelValue: strings.t("share.levelValue").arg(levelName(levelIndex))
        .arg(Commons.I18n.formatNumber(count)).arg(Commons.I18n.formatNumber(total)),
      nextLevel: next
        ? strings.t("card.nextLevel").arg(Commons.I18n.formatNumber(next.at - count)).arg(strings.t("level." + next.id))
        : strings.t("card.maxLevel"),
      levelFraction: progress ? progress.value / progress.goal : 1,
      count: count,
      total: total,
      mask: collectionMask(),
      collection: strings.t("share.collection"),
      collectionCount: strings.t("share.collectionCount").arg(Commons.I18n.formatNumber(count)).arg(Commons.I18n.formatNumber(total)),
      clock: when.toLocaleDateString(locale, "ddd d MMM") + "  " + when.toLocaleTimeString(locale, "HH:mm"),
      brand: strings.t("share.brand"),
      keys: { rarity: strings.t("share.keyRarity"), level: strings.t("share.keyLevel"), unlocked: strings.t("share.keyUnlocked") },
      notify: {
        share: strings.t("notify.share"),
        copied: strings.t("share.copied"),
        saved: strings.t("share.saved"),
        notSaved: strings.t("share.notSaved"),
        notCopied: strings.t("share.notCopied"),
        savedOnly: strings.t("share.savedOnly"),
        failed: strings.t("share.failed"),
        failedBody: strings.t("share.failedBody")
      }
    }
  }

  function cardFor(id) {
    var a = Model.byId(id)
    if (!a) return null
    var c = baseCard(state.unlocked[id])
    var rare = (a.rarity || 0) > 0
    var name = strings.t("a." + id + ".name")
    c.id = id
    c.glyph = a.glyph
    c.kicker = rare ? strings.t("share.kickerRare").arg(rarityName(a)) : strings.t("share.kicker")
    c.name = name
    c.body = strings.t("a." + id + ".done")
    c.rarity = Model.RARITIES[a.rarity || 0]
    c.rarityIndex = a.rarity || 0
    c.rarityLabel = rarityName(a)
    c.date = shortDate(state.unlocked[id])
    c.index = indexOf(id)
    c.command = "--unlocked " + id
    c.notify.title = strings.t("notify.title").arg(name)
    return c
  }

  function levelCard(index) {
    var l = Model.LEVELS[index]
    var c = baseCard()
    var name = levelName(index)
    c.id = "level-" + l.id
    c.glyph = l.glyph
    c.kicker = strings.t("share.levelKicker")
    c.name = name
    c.body = strings.t("notify.levelBody").arg(Commons.I18n.formatNumber(Model.unlockedCount(state)))
    c.rarity = "legendary"
    c.rarityIndex = 3
    c.rarityLabel = ""
    c.date = shortDate(Date.now())
    c.index = -1
    c.command = "--level " + l.id
    c.notify.title = strings.t("notify.levelTitle").arg(name)
    return c
  }

  // Unlocks are announced one at a time: a burst of them (several rules at
  // startup, say) waits its turn instead of rendering cards side by side.
  // share.py also takes a lock, so a Share click can't overlap one either.
  // The queue holds at most one entry per badge and level.
  property var announceQueue: []

  // argv only: the card travels as one JSON argument, never through a shell.
  function announce(id) {
    var c = cardFor(id)
    if (c) enqueueAnnouncement(c)
  }

  function announceLevel(index) {
    enqueueAnnouncement(levelCard(index))
  }

  function enqueueAnnouncement(card) {
    if (announceQueue.length >= Model.ACHIEVEMENTS.length + Model.LEVELS.length) return
    announceQueue.push(JSON.stringify(card))
    nextAnnouncement()
  }

  function nextAnnouncement() {
    if (announceProc.running || announceQueue.length === 0) return
    announceProc.command = [shareScript, "unlock", announceQueue.shift()]
    announceProc.running = true
  }

  Process {
    id: announceProc
    onExited: if (root) Qt.callLater(root.nextAnnouncement)
  }

  // The Share button on the card. Its progress and result show in the card,
  // which sits above notifications: idle, busy, then done (copied and saved),
  // copied (not saved), saved (not copied), lost (neither) or failed (no card).
  property string shareId: ""
  property string shareState: "idle"
  property string sharePath: ""

  function share(id) {
    var c = cardFor(id)
    if (!c || !isUnlocked(id) || shareProc.running) return
    shareId = id
    shareState = "busy"
    sharePath = ""
    shareProc.command = [shareScript, "card", JSON.stringify(c)]
    shareProc.running = true
  }

  function clearShare() {
    if (shareState !== "busy") { shareId = ""; shareState = "idle"; sharePath = "" }
  }

  function openShareFolder() {
    if (sharePath) Util.execArgv(["xdg-open", sharePath.substring(0, sharePath.lastIndexOf("/"))])
  }

  Process {
    id: shareProc
    stdout: StdioCollector { id: shareOut }
    onExited: function(exitCode) {
      var saved = "", copied = false
      var lines = exitCode === 0 ? String(shareOut.text || "").slice(0, 8192).split("\n") : []
      for (var i = 0; i < lines.length; i++) {
        var tab = lines[i].indexOf("\t")
        var key = tab < 0 ? lines[i] : lines[i].substring(0, tab)
        var value = tab < 0 ? "" : lines[i].substring(tab + 1)
        if (key === "saved" && value.charAt(0) === "/") saved = value
        else if (key === "copied") copied = value === "1"
      }
      root.sharePath = saved
      if (exitCode !== 0) root.shareState = "failed"
      else if (copied && saved) root.shareState = "done"
      else if (copied) root.shareState = "copied"
      else if (saved) root.shareState = "saved"
      else root.shareState = "lost"
    }
  }

  function activity(force) {
    var now = Date.now()
    if (!ready || (!force && now - lastActivityMs < activityEveryMs)) return
    lastActivityMs = now
    changed(Model.onActivity(state, new Date(now)))
    uptimeFile.reload()
  }

  function countWindows() {
    if (!ready) return
    var list = Hyprland.toplevels ? Hyprland.toplevels.values : []
    var ids = []
    for (var i = 0; i < list.length; i++) ids.push(list[i] && list[i].workspace ? list[i].workspace.id : 0)
    var stats = Model.workspaceStats(ids)
    var unlocked = Model.onWindows(state, runtime, list.length, stats.busy, Date.now(), stats.most)
    if (unlocked.length) changed(unlocked)
  }

  function countMonitors() {
    if (!ready) return
    var unlocked = Model.onMonitors(state, Hyprland.monitors ? Hyprland.monitors.values.length : 0, Date.now())
    if (unlocked.length) changed(unlocked)
  }

  function start(text, firstRun) {
    state = firstRun ? Model.freshState() : Model.parse(text)
    Model.ensureTracking(state, Date.now())
    ready = true
    changed(firstRun ? Model.onFirstRun(state, new Date()) : [])
    activity(true)
    themeFile.reload()
    countWindows()
    countMonitors()
    wasLocked = !!(shell && shell.sessionLocked)
    versionProc.running = true
    customProc.running = true
    themesProc.running = true
  }

  // The state lives in its own directory, made before the first read.
  Process {
    id: mkdir
    command: ["mkdir", "-p", "-m", "700", root.stateDir]
    running: true
    // A copy torn down during a reload may still hear its exit.
    onExited: if (root && stateFile) stateFile.path = root.statePath
  }

  FileView {
    id: stateFile
    atomicWrites: true
    printErrors: false
    onLoaded: if (!root.ready) root.start(text(), false)
    onLoadFailed: function(error) {
      // Only a missing file is a first run; anything else keeps the file.
      if (!root.ready && error === FileViewError.FileNotFound) root.start("", true)
      else if (!root.ready) console.warn("charbel.achievements: cannot read " + root.statePath)
    }
  }

  Timer {
    id: saveTimer
    interval: 3000
    onTriggered: if (root.ready) stateFile.setText(Model.serialize(root.state))
  }

  // A switch rewrites the file in place, so a watch sees every one.
  FileView {
    id: themeFile
    path: root.themeNamePath
    watchChanges: true
    printErrors: false
    onFileChanged: reload()
    onLoaded: if (root.ready) root.changed(Model.onTheme(root.state, text(), new Date()))
  }

  FileView {
    id: uptimeFile
    path: "/proc/uptime"
    blockLoading: true
    printErrors: false
    onLoaded: {
      if (!root.ready) return
      var unlocked = Model.onUptime(root.state, parseFloat(String(text()).split(" ")[0]), Date.now())
      if (unlocked.length) root.changed(unlocked)
    }
  }

  // Convention over Configuration: any change to the Hyprland config starts
  // the seven days again. Each file is watched; none is read for content.
  component ConfigWatch: FileView {
    watchChanges: true
    printErrors: false
    onFileChanged: {
      reload()
      if (root.ready) root.changed(Model.onConfigEdit(root.state, Date.now()))
    }
  }
  ConfigWatch { path: root.configHome + "/hypr/hyprland.lua" }
  ConfigWatch { path: root.configHome + "/hypr/bindings.lua" }
  ConfigWatch { path: root.configHome + "/hypr/input.lua" }
  ConfigWatch { path: root.configHome + "/hypr/looknfeel.lua" }
  ConfigWatch { path: root.configHome + "/hypr/monitors.lua" }
  ConfigWatch { path: root.configHome + "/hypr/autostart.lua" }

  // Window lists settle a moment after the event that changed them.
  Timer {
    id: windowsTimer
    interval: 300
    onTriggered: root.countWindows()
  }

  Connections {
    target: Hyprland
    function onRawEvent(event) {
      if (!root || !root.ready || !event) return
      var name = String(event.name)
      var data = String(event.data || "")
      var now = Date.now()
      root.activity(false)
      var unlocked = Model.onTick(root.state, root.runtime, new Date(now))
      if (name === "openwindow") {
        unlocked = unlocked.concat(Model.onWindowOpened(root.state, root.runtime, now),
                                   Model.onOpenWindow(root.state, root.runtime, data, now))
        windowsTimer.restart()
      } else if (name === "closewindow") {
        unlocked = unlocked.concat(Model.onCloseWindow(root.state, root.runtime, data, now))
        windowsTimer.restart()
      } else if (name === "movewindowv2") {
        unlocked = unlocked.concat(Model.onWindowMoved(root.state, now))
        windowsTimer.restart()
      } else if (name === "workspacev2") {
        unlocked = unlocked.concat(Model.onWorkspaceSwitch(root.state, root.runtime, now))
      } else if (name === "openlayer") {
        unlocked = unlocked.concat(Model.onOpenLayer(root.state, data, now))
      } else if (name === "monitoraddedv2" || name === "monitorremovedv2") {
        Qt.callLater(root.countMonitors)
      } else {
        unlocked = unlocked.concat(Model.onHyprEvent(root.state, name, data, now))
      }
      // Counters move on most of these, so save even when nothing unlocked.
      if (unlocked.length || name === "openwindow" || name === "workspacev2" || name === "movewindowv2" || name === "openlayer")
        root.changed(unlocked)
    }
  }

  Connections {
    target: root.shell
    ignoreUnknownSignals: true
    function onSessionLockedChanged() {
      if (!root) return
      var locked = !!(root.shell && root.shell.sessionLocked)
      if (root.ready && locked && !root.wasLocked) root.changed(Model.onLock(root.state, Date.now()))
      root.wasLocked = locked
    }
  }

  // Once per shell start. An Omarchy update restarts the shell, so this is
  // enough to see one.
  Process {
    id: versionProc
    command: ["omarchy-version"]
    stdout: StdioCollector {
      onStreamFinished: if (root.ready) root.changed(Model.onOmarchyVersion(root.state, text.slice(0, 256), Date.now()))
    }
  }

  // The themes Omarchy ships, for Taste the Rainbow.
  Process {
    id: themesProc
    command: ["ls", "-1", root.omarchyDir + "/themes"]
    stdout: StdioCollector {
      onStreamFinished: if (root.ready) root.changed(Model.onBuiltinThemes(root.state, text.slice(0, 16384), Date.now()))
    }
  }

  // Themes and plugins of the user's own making, once per shell start: a
  // theme that is not a git clone, or a plugin under the user's own id (the
  // <username>.<name> convention), other than this one. A fixed script: no
  // value from outside is put into it.
  Process {
    id: customProc
    command: ["sh", "-c",
      'cd "${XDG_CONFIG_HOME:-$HOME/.config}/omarchy" 2>/dev/null || exit 0\n' +
      'for d in themes/*/; do [ -d "$d" ] && [ ! -e "${d}.git" ] && echo theme; done\n' +
      'for d in plugins/"$USER".*/; do [ -d "$d" ] && [ "$d" != "plugins/charbel.achievements/" ] && echo plugin; done\n' +
      'exit 0']
    stdout: StdioCollector {
      onStreamFinished: {
        if (!root.ready) return
        var lines = String(text).split("\n").filter(function(line) { return line === "theme" || line === "plugin" })
        var unlocked = Model.onCustomizations(root.state, lines.length, Date.now())
        if (unlocked.length) root.changed(unlocked)
      }
    }
  }

  Component.onDestruction: if (ready && saveTimer.running) stateFile.setText(Model.serialize(state))
}
