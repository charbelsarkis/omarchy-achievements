import QtQuick
import Quickshell
import qs.Commons
import qs.Commons as Commons
import qs.Ui

// The trophy in the bar and the card of badges it opens. All tracking lives in
// Service.qml; there is one widget per monitor, and each only reads.
BarWidget {
  id: root
  moduleName: "charbel.achievements"
  implicitWidth: button.implicitWidth
  implicitHeight: button.implicitHeight

  property var service: null
  readonly property bool live: !!service && service.ready
  readonly property int revision: live ? service.revision : 0
  readonly property int total: live ? service.total : 0
  readonly property int unlocked: live ? service.unlockedCount : 0
  readonly property int fresh: live ? service.unseenCount : 0
  readonly property var achievements: live ? service.achievements : []
  readonly property var levels: live ? service.levels : []
  readonly property int level: live ? service.level : 0
  readonly property var currentLevel: levels.length ? levels[level] : null
  readonly property var nextLevel: level + 1 < levels.length ? levels[level + 1] : null
  // The trophy grows with the collection.
  readonly property string levelGlyph: currentLevel ? currentLevel.glyph : "\u{F053A}"
  readonly property string levelName: currentLevel ? strings.t("level." + currentLevel.id) : ""

  property bool popupOpen: false
  // The badge the detail line describes: the one last clicked, else the
  // newest unlock. Only a click changes it, so the pointer can travel to Share.
  property string pinnedId: ""
  property string hoveredId: ""
  readonly property string focusId: pinnedId !== "" ? pinnedId : newestId()

  function close() { popupOpen = false }

  // The service registers as the shell loads plugins, which may be after
  // this widget; look until it is there.
  function findService() {
    var api = bar ? bar.shell : null
    service = api && typeof api.serviceFor === "function" ? api.serviceFor("charbel.achievements") : null
  }
  onBarChanged: findService()
  Component.onCompleted: findService()
  Timer {
    interval: 1000
    repeat: true
    running: !root.service && !!root.bar
    onTriggered: root.findService()
  }

  onPopupOpenChanged: if (!popupOpen) { hoveredId = ""; pinnedId = ""; if (live) { service.markSeen(); service.clearShare() } }

  // A little give in the trophy when something unlocks.
  Connections {
    target: root.service
    ignoreUnknownSignals: true
    function onCelebrated() { if (!root.bar || !root.bar.barHidden) pulse.restart() }
  }

  // Hiding the bar is Zen Mode. Every monitor's widget may report it; it
  // unlocks once.
  Connections {
    target: root.bar
    ignoreUnknownSignals: true
    function onBarHiddenChanged() { if (root.live && root.bar.barHidden) root.service.report("bar-hidden") }
  }

  function newestId() {
    revision
    var best = "", bestAt = 0
    for (var i = 0; i < achievements.length; i++) {
      var at = service.unlockedAt(achievements[i].id)
      if (at > bestAt) { bestAt = at; best = achievements[i].id }
    }
    return best
  }

  function find(id) {
    for (var i = 0; i < achievements.length; i++) if (achievements[i].id === id) return achievements[i]
    return null
  }

  function isOpen(id) { revision; return live && service.isUnlocked(id) }
  function isNew(id) { revision; return live && service.isUnseen(id) }
  function progressOf(id) { revision; return live ? service.progress(id) : null }

  function nameOf(a) {
    return a.secret && !isOpen(a.id) ? strings.t("card.secret") : strings.t("a." + a.id + ".name")
  }

  function detailOf(a) {
    // Won: what was done. Still to win: how to get it.
    return strings.t("a." + a.id + (isOpen(a.id) ? ".done" : ".hint"))
  }

  function statusOf(a) {
    if (isOpen(a.id)) {
      var when = new Date(service.unlockedAt(a.id))
      return strings.t("card.unlockedOn").arg(when.toLocaleDateString(Qt.locale(Commons.I18n.formatLocale), Locale.ShortFormat))
    }
    var p = progressOf(a.id)
    return p ? strings.t("card.progress").arg(Commons.I18n.formatNumber(p.value)).arg(Commons.I18n.formatNumber(p.goal)) : ""
  }

  readonly property var rarityKeys: ["common", "rare", "epic", "legendary"]

  // The share button's phase for the badge shown below the grid.
  function shareStateFor(item) {
    if (!live || !item || service.shareId !== item.id) return "idle"
    return service.shareState
  }

  function prettyPath(path) {
    var home = Quickshell.env("HOME")
    return home && path.indexOf(home + "/") === 0 ? "~" + path.substring(home.length) : path
  }
  function rarityColor(rarity, fg) {
    if (rarity === 3) return root.bar ? root.bar.urgent : Commons.Color.urgent
    if (rarity === 2) return Commons.Color.warning
    if (rarity === 1) return Commons.Color.accent
    return Qt.darker(fg, 1.6)
  }

  Commons.Translations { id: strings; directory: Qt.resolvedUrl("i18n") }

  WidgetButton {
    id: button
    anchors.fill: parent
    bar: root.bar
    // Side by side on a horizontal bar; stacked on a left or right one.
    text: root.levelGlyph + (root.vertical ? "\n" : " ") + Commons.I18n.formatNumber(root.unlocked)
    active: root.fresh > 0
    tooltipText: root.fresh > 0
      ? strings.t("tooltip.new").arg(root.levelName).arg(Commons.I18n.formatNumber(root.unlocked))
          .arg(Commons.I18n.formatNumber(root.total)).arg(Commons.I18n.formatNumber(root.fresh))
      : strings.t("tooltip").arg(root.levelName).arg(Commons.I18n.formatNumber(root.unlocked))
          .arg(Commons.I18n.formatNumber(root.total))
    onPressed: function(mouseButton) { if (root.live) root.popupOpen = !root.popupOpen }

    SequentialAnimation {
      id: pulse
      NumberAnimation { target: button; property: "scale"; to: 1.18; duration: Style.duration(140); easing.type: Easing.OutCubic }
      NumberAnimation { target: button; property: "scale"; to: 1; duration: Style.duration(120); easing.type: Easing.OutCubic }
    }
  }

  PopupCard {
    id: popup
    anchorItem: root
    bar: root.bar
    owner: root
    open: root.popupOpen
    contentWidth: popup.fittedContentWidth(Style.space(400))
    contentHeight: popup.fittedContentHeight(column.implicitHeight)

    readonly property color fg: root.bar ? root.bar.foreground : Commons.Color.popups.text
    readonly property color accent: Commons.Color.accent

    Column {
      id: column
      width: parent.width
      spacing: Style.space(10)

      // Level: the trophy, its name, and how far to the next one.
      Row {
        width: parent.width
        spacing: Style.space(10)

        Text {
          id: levelIcon
          textFormat: Text.PlainText
          text: root.levelGlyph
          color: popup.accent
          font.family: Style.font.family
          font.pixelSize: Style.font.displayLarge
          anchors.verticalCenter: parent.verticalCenter
        }

        Column {
          width: parent.width - levelIcon.width - parent.spacing
          spacing: Style.space(2)
          anchors.verticalCenter: parent.verticalCenter

          Row {
            width: parent.width
            spacing: Style.space(8)

            Text {
              id: levelLabel
              textFormat: Text.PlainText
              text: root.levelName
              color: popup.fg
              font.family: Style.font.family
              font.pixelSize: Style.font.subtitle
              font.bold: true
            }

            Text {
              textFormat: Text.PlainText
              text: strings.t("card.summary").arg(Commons.I18n.formatNumber(root.unlocked)).arg(Commons.I18n.formatNumber(root.total))
              color: Qt.darker(popup.fg, 1.4)
              font.family: Style.font.family
              font.pixelSize: Style.font.bodySmall
              horizontalAlignment: Text.AlignRight
              width: parent.width - levelLabel.width - parent.spacing
              anchors.baseline: levelLabel.baseline
            }
          }

          Text {
            textFormat: Text.PlainText
            text: root.nextLevel
              ? strings.t("card.nextLevel").arg(Commons.I18n.formatNumber(root.nextLevel.at - root.unlocked)).arg(strings.t("level." + root.nextLevel.id))
              : strings.t("card.maxLevel")
            color: Qt.darker(popup.fg, 1.6)
            font.family: Style.font.family
            font.pixelSize: Style.font.caption
          }
        }
      }

      // Progress to the next level.
      Rectangle {
        width: parent.width
        height: Style.space(4)
        radius: height / 2
        color: Util.alpha(popup.fg, 0.12)

        Rectangle {
          readonly property real share: !root.nextLevel ? 1
            : (root.unlocked - root.currentLevel.at) / Math.max(1, root.nextLevel.at - root.currentLevel.at)
          width: parent.width * Math.max(0, Math.min(1, share))
          height: parent.height
          radius: parent.radius
          color: popup.accent
          Behavior on width { NumberAnimation { duration: Style.duration(240); easing.type: Easing.OutCubic } }
        }
      }

      Grid {
        id: grid
        columns: 8
        spacing: Style.space(5)
        width: parent.width
        readonly property real tile: (width - spacing * (columns - 1)) / columns

        Repeater {
          model: root.achievements

          Rectangle {
            id: tile
            required property var modelData
            readonly property bool open: root.isOpen(modelData.id)
            readonly property bool isNew: root.isNew(modelData.id)
            readonly property bool focused: root.focusId === modelData.id || root.hoveredId === modelData.id
            readonly property bool pinned: root.focusId === modelData.id
            readonly property var progress: open ? null : root.progressOf(modelData.id)
            readonly property int rarity: modelData.rarity || 0

            width: grid.tile
            height: grid.tile
            radius: Style.spacing.labelGap
            color: open
              ? (focused ? Style.selectedFillFor(popup.fg, popup.accent) : Style.normalFillFor(popup.fg, popup.accent))
              : (focused ? Util.alpha(popup.fg, 0.08) : "transparent")
            // Harder badges wear a heavier frame once they are won.
            // A pinned badge wears a solid accent frame.
            border.width: Math.max(1, Style.space(pinned || (open && rarity >= 2) ? 2 : 1))
            border.color: pinned ? popup.accent
              : open
                ? (rarity >= 2 ? root.rarityColor(rarity, popup.fg) : Util.alpha(popup.accent, focused ? 0.9 : 0.45))
                : Util.alpha(popup.fg, focused ? 0.35 : 0.15)

            Text {
              anchors.centerIn: parent
              textFormat: Text.PlainText
              // A secret still locked shows only a question mark.
              text: tile.modelData.secret && !tile.open ? "\u{F0625}" : tile.modelData.glyph
              color: tile.open ? popup.accent : Util.alpha(popup.fg, 0.3)
              font.family: Style.font.family
              font.pixelSize: Style.font.iconLarge + Style.space(2)
            }

            // A badge working toward a count shows how far along it is.
            Rectangle {
              visible: !!tile.progress && tile.progress.value > 0
              anchors.left: parent.left
              anchors.bottom: parent.bottom
              anchors.margins: Style.space(4)
              height: Style.space(2)
              radius: height / 2
              width: tile.progress ? (parent.width - Style.space(8)) * tile.progress.value / tile.progress.goal : 0
              color: Util.alpha(popup.fg, 0.5)
            }

            // Unlocked since the card was last open.
            Rectangle {
              visible: tile.isNew
              width: Style.space(6)
              height: width
              radius: width / 2
              color: root.bar ? root.bar.urgent : Commons.Color.urgent
              anchors.top: parent.top
              anchors.right: parent.right
              anchors.margins: Style.space(3)
            }

            MouseArea {
              anchors.fill: parent
              hoverEnabled: true
              cursorShape: Qt.PointingHandCursor
              onEntered: root.hoveredId = tile.modelData.id
              onExited: if (root.hoveredId === tile.modelData.id) root.hoveredId = ""
              // Hover only highlights; a click shows the badge below.
              onClicked: root.pinnedId = tile.modelData.id
            }
          }
        }
      }

      PanelSeparator { foreground: popup.fg }

      // What the focused badge is, how to get it, and a way to show it off.
      Row {
        id: detail
        width: parent.width
        spacing: Style.space(10)
        readonly property var item: root.find(root.focusId)
        readonly property bool open: !!item && root.isOpen(item.id)
        visible: !!item

        Text {
          id: detailGlyph
          textFormat: Text.PlainText
          text: !detail.item ? "" : (detail.item.secret && !detail.open ? "\u{F0625}" : detail.item.glyph)
          color: detail.open ? popup.accent : Util.alpha(popup.fg, 0.35)
          font.family: Style.font.family
          font.pixelSize: Style.font.displayLarge
          width: Style.space(40)
          horizontalAlignment: Text.AlignHCenter
          anchors.verticalCenter: parent.verticalCenter
        }

        Column {
          width: parent.width - detailGlyph.width - shareButton.width - parent.spacing * 2
          spacing: Style.space(2)
          anchors.verticalCenter: parent.verticalCenter

          Row {
            width: parent.width
            spacing: Style.space(6)

            Text {
              id: detailName
              textFormat: Text.PlainText
              text: detail.item ? root.nameOf(detail.item) : ""
              color: popup.fg
              font.family: Style.font.family
              font.pixelSize: Style.font.body
              font.bold: true
              elide: Text.ElideRight
              width: Math.min(implicitWidth, parent.width - rarityLabel.implicitWidth - newLabel.implicitWidth - parent.spacing * 2)
            }

            Text {
              id: rarityLabel
              textFormat: Text.PlainText
              text: detail.item ? strings.t("rarity." + root.rarityKeys[detail.item.rarity || 0]) : ""
              color: detail.item ? root.rarityColor(detail.item.rarity || 0, popup.fg) : popup.fg
              font.family: Style.font.family
              font.pixelSize: Style.font.caption
              font.bold: true
              anchors.baseline: detailName.baseline
            }

            Text {
              id: newLabel
              visible: !!detail.item && root.isNew(detail.item.id)
              textFormat: Text.PlainText
              text: strings.t("card.new")
              color: root.bar ? root.bar.urgent : Commons.Color.urgent
              font.family: Style.font.family
              font.pixelSize: Style.font.caption
              font.bold: true
              anchors.baseline: detailName.baseline
            }
          }

          Text {
            textFormat: Text.PlainText
            text: detail.item ? root.detailOf(detail.item) : ""
            color: Qt.darker(popup.fg, 1.25)
            font.family: Style.font.family
            font.pixelSize: Style.font.bodySmall
            wrapMode: Text.Wrap
            width: parent.width
          }

          Text {
            textFormat: Text.PlainText
            text: detail.item ? root.statusOf(detail.item) : ""
            visible: text !== ""
            color: detail.open ? popup.accent : Qt.darker(popup.fg, 1.6)
            font.family: Style.font.family
            font.pixelSize: Style.font.caption
          }
        }

        // Renders the share card and copies it to the clipboard; it reports
        // back here, since notifications sit beneath this card.
        Button {
          id: shareButton
          readonly property string phase: root.shareStateFor(detail.item)
          visible: detail.open
          width: visible ? implicitWidth : 0
          // Copied only when the clipboard took it.
          readonly property bool copied: phase === "done" || phase === "copied"
          iconText: phase === "busy" ? "\u{F0772}" : (copied ? "\u{F0E1E}" : "\u{F0497}")
          iconSpinning: phase === "busy"
          text: phase === "busy" ? strings.t("card.copying") : (copied ? strings.t("card.copied") : strings.t("card.share"))
          foreground: copied ? popup.accent : popup.fg
          selected: copied
          fontSize: Style.font.bodySmall
          anchors.verticalCenter: parent.verticalCenter
          onClicked: if (root.live && detail.item && phase !== "busy") root.service.share(detail.item.id)
        }
      }

      // Where the card went, right under the button that made it.
      Row {
        id: shareStatus
        readonly property string phase: root.shareStateFor(detail.item)
        readonly property bool ok: phase === "done"
        readonly property bool hasFile: phase === "done" || phase === "saved"
        visible: phase !== "idle" && phase !== "busy"
        width: parent.width
        spacing: Style.space(8)

        Text {
          textFormat: Text.PlainText
          // Saving and copying are reported separately: either can fail alone.
          text: {
            var where = root.prettyPath(root.live ? root.service.sharePath : "")
            switch (shareStatus.phase) {
            case "done": return strings.t("card.savedTo").arg(where)
            case "copied": return strings.t("card.copiedNotSaved")
            case "saved": return strings.t("card.savedNotCopied").arg(where)
            case "lost": return strings.t("card.shareLost")
            default: return strings.t("card.shareFailed")
            }
          }
          color: shareStatus.ok ? Qt.darker(popup.fg, 1.2) : (root.bar ? root.bar.urgent : Commons.Color.urgent)
          font.family: Style.font.family
          font.pixelSize: Style.font.caption
          wrapMode: Text.Wrap
          width: parent.width - (openFolder.visible ? openFolder.width + parent.spacing : 0)
          anchors.verticalCenter: parent.verticalCenter
        }

        Button {
          id: openFolder
          visible: shareStatus.hasFile
          iconText: "\u{F024F}"
          text: strings.t("card.openFolder")
          foreground: popup.fg
          fontSize: Style.font.caption
          anchors.verticalCenter: parent.verticalCenter
          onClicked: { if (root.live) root.service.openShareFolder(); root.popupOpen = false }
        }
      }
    }
  }
}
