#!/usr/bin/env bash
# Richtet den Worker auf dem Mac ein: alle 15 Minuten, also auch genau um 10:00 Uhr.
# Abschalten: launchctl bootout gui/$(id -u)/news-globus.worker
set -euo pipefail
cd "$(dirname "$0")/.."
label=news-globus.worker
plist="$HOME/Library/LaunchAgents/$label.plist"

command -v node >/dev/null || { echo "Node fehlt: brew install node" >&2; exit 1; }
[ -f .env ] || { echo "Zuerst .env.example nach .env kopieren und ausfüllen" >&2; exit 1; }
npm ci
launchctl bootout "gui/$(id -u)/$label" 2>/dev/null || true
mkdir -p "$HOME/Library/LaunchAgents" "$HOME/Library/Logs"
xml() { printf '%s' "$1" | sed -e 's/&/\&amp;/g' -e 's/</\&lt;/g' -e 's/>/\&gt;/g'; }
cat > "$plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$label</string>
  <key>ProgramArguments</key><array><string>/bin/bash</string><string>$(xml "$PWD/scripts/publish-data.sh")</string></array>
  <key>EnvironmentVariables</key><dict><key>PATH</key><string>$(xml "$(dirname "$(command -v node)"):/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin")</string></dict>
  <key>StartCalendarInterval</key><array>
    <dict><key>Minute</key><integer>0</integer></dict>
    <dict><key>Minute</key><integer>15</integer></dict>
    <dict><key>Minute</key><integer>30</integer></dict>
    <dict><key>Minute</key><integer>45</integer></dict>
  </array>
  <key>RunAtLoad</key><true/>
  <key>StandardOutPath</key><string>$(xml "$HOME/Library/Logs/news-globus.log")</string>
  <key>StandardErrorPath</key><string>$(xml "$HOME/Library/Logs/news-globus.log")</string>
</dict></plist>
PLIST
launchctl bootstrap "gui/$(id -u)" "$plist"
echo "Läuft. Protokoll: ~/Library/Logs/news-globus.log"
