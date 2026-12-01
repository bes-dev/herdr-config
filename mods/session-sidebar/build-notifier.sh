#!/bin/sh
# Builds the notification helper app with what macOS ships: osacompile and codesign.
# $1: the app to make, $2: its AppleScript source.
set -e
rm -rf "$1"
mkdir -p "$(dirname "$1")"
osacompile -o "$1" "$2"
# Herdr's icon, no Dock icon, an id of its own for the notification settings.
cp /Applications/Herdr.app/Contents/Resources/Herdr.icns "$1/Contents/Resources/applet.icns" 2>/dev/null || true
plist="$1/Contents/Info.plist"
/usr/libexec/PlistBuddy -c "Add :LSUIElement bool true" "$plist"
/usr/libexec/PlistBuddy -c "Set :CFBundleIdentifier dev.herdr.chats-notifier" "$plist" 2>/dev/null \
  || /usr/libexec/PlistBuddy -c "Add :CFBundleIdentifier string dev.herdr.chats-notifier" "$plist"
codesign --force --sign - "$1"
cp "$2" "$(dirname "$1")/built.applescript"
