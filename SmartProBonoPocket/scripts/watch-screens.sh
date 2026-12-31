#!/usr/bin/env bash
# Renders every Watch screen with fictional data: watch-screens.sh <PocketBuddyWatch.app> <output folder>
set -euo pipefail
app=$1 out=$2
mkdir -p "$out"
bundle=$(/usr/libexec/PlistBuddy -c 'Print CFBundleIdentifier' "$app/Info.plist")
runtime=$(xcrun simctl list runtimes -j | python3 -c 'import json,sys; print([r["identifier"] for r in json.load(sys.stdin)["runtimes"] if r["isAvailable"] and "watchOS" in r["identifier"]][-1])')
# Only device types this watchOS version supports, or creation fails.
type_for() { xcrun simctl list runtimes -j | python3 -c 'import json,sys; r=[r for r in json.load(sys.stdin)["runtimes"] if r["identifier"]==sys.argv[2]][0]; print([d["identifier"] for d in r["supportedDeviceTypes"] if sys.argv[1] in d["name"]][0])' "$1" "$runtime"; }

render() { # label, device type name, large text (YES/NO), screens...
  local label=$1 device; device=$(xcrun simctl create "PB $1" "$(type_for "$2")" "$runtime"); local text=$3; shift 3
  xcrun simctl bootstatus "$device" -b >/dev/null
  xcrun simctl install "$device" "$app"
  for screen in "$@"; do
    xcrun simctl terminate "$device" "$bundle" 2>/dev/null || true
    xcrun simctl launch "$device" "$bundle" -demoScreen "$screen" -demoLargeText "$text" >/dev/null
    sleep 4
    xcrun simctl io "$device" screenshot "$out/$label-$screen.png" >/dev/null
  done
  # With the app closed, the Watch shows its clock or app list, where the icon can be checked.
  xcrun simctl terminate "$device" "$bundle" 2>/dev/null || true
  sleep 3
  xcrun simctl io "$device" screenshot "$out/$label-system.png" >/dev/null
  xcrun simctl delete "$device"
}

render large "46mm" NO home empty capture sent history notice record recording checkin checkin-running checkin-due &
a=$!
render small "SE" YES home capture sent history notice recording checkin checkin-running checkin-due &
b=$!
wait $a; wait $b
ls "$out"

# Small copies in the log, for reviewers who cannot download artifacts. The data is fictional.
if [ "${PRINT_SCREENS:-}" = 1 ]; then
  for file in "$out"/*.png; do
    sips -s format jpeg -s formatOptions 70 "$file" --out /tmp/screen.jpg >/dev/null
    echo "SCREEN $(basename "$file" .png) $(base64 -i /tmp/screen.jpg | tr -d '\n')"
  done
fi
