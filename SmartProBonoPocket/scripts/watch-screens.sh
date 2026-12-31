#!/usr/bin/env bash
# Renders every Watch screen with fictional data: watch-screens.sh <PocketBuddyWatch.app> <output folder>
set -euo pipefail
app=$1 out=$2
mkdir -p "$out"
bundle=$(/usr/libexec/PlistBuddy -c 'Print CFBundleIdentifier' "$app/Info.plist")
runtime=$(xcrun simctl list runtimes -j | python3 -c 'import json,sys; print([r["identifier"] for r in json.load(sys.stdin)["runtimes"] if r["isAvailable"] and "watchOS" in r["identifier"]][-1])')
type_for() { xcrun simctl list devicetypes -j | python3 -c 'import json,sys; print([d["identifier"] for d in json.load(sys.stdin)["devicetypes"] if sys.argv[1] in d["name"]][-1])' "$1"; }

render() { # label, device type name, content size, screens...
  local label=$1 device; device=$(xcrun simctl create "PB $1" "$(type_for "$2")" "$runtime"); local size=$3; shift 3
  xcrun simctl bootstatus "$device" -b >/dev/null
  xcrun simctl ui "$device" content_size "$size" || echo "::warning::content size $size not applied"
  xcrun simctl install "$device" "$app"
  for screen in "$@"; do
    xcrun simctl terminate "$device" "$bundle" 2>/dev/null || true
    xcrun simctl launch "$device" "$bundle" -demoScreen "$screen" >/dev/null
    sleep 4
    xcrun simctl io "$device" screenshot "$out/$label-$screen.png" >/dev/null
  done
  xcrun simctl delete "$device"
}

render large "46mm" large home empty capture sent history notice record recording checkin checkin-running checkin-due &
a=$!
render small "SE" extra-extra-extra-large home capture sent history notice recording checkin checkin-running checkin-due &
b=$!
wait $a; wait $b
ls "$out"
