#!/usr/bin/env bash
# Opens the iPhone's Apple Watch page on a booted simulator: watch-simulator.sh <path to .app> <output directory>
set -euo pipefail
app=$1; out=$2; id=com.bferrell514.smartpocketbuddy
here=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$out"
print() {
  for file in "$out"/*.png; do
    [ -e "$file" ] || continue
    sips -Z 1000 -s format jpeg -s formatOptions 70 "$file" --out /tmp/screen.jpg >/dev/null
    echo "SCREEN $(basename "$file" .png) $(base64 -i /tmp/screen.jpg | tr -d '\n')"
  done
}
trap 'status=$?; [ $status = 0 ] || xcrun simctl io booted screenshot "$out/iphone-failure.png" || true; print' EXIT
xcrun simctl install booted "$app"
store="$(xcrun simctl get_app_container booted "$id" data)/Library/Application Support/$id/RCTAsyncLocalStorage_V1"
mkdir -p "$store"
echo '{"@smartpocketbuddy_onboarding_complete":"true"}' > "$store/manifest.json"
runs=$(mktemp -d)
walk() { (cd "$out" && maestro test --test-output-dir "$runs" "$here/watch-screen.yaml") 2>&1 | tee "$runs/log"; }
# Tries again only when Maestro's own driver never started, so the app was not tested at all.
walk || { grep -q "iOS driver not ready in time" "$runs/log" && walk; }
# The latest Maestro does not leave screenshots in the working directory, so look where it may put them.
find "$out" "$runs" "$HOME/.maestro/tests" -name 'iphone-*.png' -exec cp {} "$out/" \; 2>/dev/null || true
ls "$out"/iphone-*.png
